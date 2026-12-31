import {
  GitHubBranchesResponse,
  GitHubDiffResult,
  GitHubPullResult,
  GitHubRepoItem,
  GitHubStatus,
  GitHubSyncResult,
} from '../types';

export class GitHubApiError extends Error {
  status: number;
  workflowBlocked?: boolean;
  constructor(message: string, status: number, workflowBlocked = false) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.workflowBlocked = workflowBlocked;
  }
}

async function fetchGitHubApi<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fallbackError: string,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      credentials: 'include',
      signal: controller.signal,
    });
    const rawText = await res.text();
    let parsed: Record<string, unknown> | null = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
    }
    if (!res.ok) {
      const serverMsg = typeof parsed?.error === 'string' ? parsed.error : '';
      const workflowBlocked = Boolean(parsed?.workflowBlocked);
      throw new GitHubApiError(
        serverMsg || `${fallbackError} (HTTP ${res.status})`,
        res.status,
        workflowBlocked,
      );
    }
    if (!parsed) {
      throw new Error(fallbackError);
    }
    return parsed as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out while communicating with GitHub. Please try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchGitHubStatus(): Promise<GitHubStatus> {
  return fetchGitHubApi<GitHubStatus>(
    '/api/github/status',
    {},
    20000,
    'Unable to check GitHub connection status.',
  );
}

export async function fetchGitHubAuthUrl(): Promise<{ url?: string; error?: string; callbackUrl?: string }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch('/api/github/auth-url', {
      credentials: 'include',
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      url?: string;
      error?: string;
      callbackUrl?: string;
    };
    if (!res.ok) {
      return { error: data.error || 'GitHub OAuth is not configured.', callbackUrl: data.callbackUrl };
    }
    return { url: data.url, callbackUrl: data.callbackUrl };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function completeGitHubOAuth(handoff: string): Promise<void> {
  await fetchGitHubApi(
    '/api/github/complete',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify({ handoff }),
    },
    20000,
    'Unable to complete GitHub session.',
  );
}

export async function connectGitHubWithToken(accessToken: string): Promise<{
  connected: boolean;
  user: GitHubStatus['user'];
}> {
  return fetchGitHubApi(
    '/api/github/token',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify({ accessToken }),
    },
    20000,
    'Unable to connect GitHub with that token.',
  );
}

export async function disconnectGitHub(): Promise<void> {
  await fetchGitHubApi(
    '/api/github/disconnect',
    {
      method: 'POST',
      headers: { 'X-Requested-With': 'Draftline' },
    },
    20000,
    'Unable to disconnect GitHub.',
  );
}

export async function fetchGitHubRepos(): Promise<GitHubRepoItem[]> {
  const data = await fetchGitHubApi<{ repos?: GitHubRepoItem[] }>(
    '/api/github/repos',
    {},
    20000,
    'Unable to load GitHub repositories.',
  );
  return data.repos || [];
}

export async function importFromGitHubRepo(repo: string): Promise<{
  repoName: string;
  description: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  detectedFiles: string[];
  files?: Array<{
    path: string;
    content: string;
    isBinary?: boolean;
    mimeType?: string;
    dataUrl?: string;
  }>;
}> {
  return fetchGitHubApi(
    '/api/github/import',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify({ repo }),
    },
    45000,
    'Unable to import repository.',
  );
}

export async function pushProjectToGitHub(payload: {
  repoName: string;
  isPrivate: boolean;
  title: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
}): Promise<{ repoUrl: string }> {
  return fetchGitHubApi(
    '/api/github/push',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify(payload),
    },
    90000,
    'Unable to push project to GitHub.',
  );
}

const HASH_NEGOTIATION_MIN_LEN = 8192;
const computedGitShaCache = new WeakMap<object, string>();
const stringGitShaCache = new Map<string, string>();
const KNOWN_SERVER_SHA_BY_TARGET = new Map<string, Set<string>>();

function recordServerCachedShas(targetKey: string, shas: string[]): void {
  if (!targetKey || shas.length === 0) return;
  let set = KNOWN_SERVER_SHA_BY_TARGET.get(targetKey);
  if (!set) {
    set = new Set();
    KNOWN_SERVER_SHA_BY_TARGET.set(targetKey, set);
  }
  for (const s of shas) {
    set.add(s);
  }
  if (set.size > 400) {
    const arr = Array.from(set).slice(-300);
    KNOWN_SERVER_SHA_BY_TARGET.set(targetKey, new Set(arr));
  }
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

async function computeGitBlobSha1(content: string, encoding: 'utf-8' | 'base64'): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const cacheSig = `${encoding}:${content.length}:${content.slice(0, 64)}:${content.slice(-64)}`;
  const memHit = stringGitShaCache.get(cacheSig);
  if (memHit) return memHit;
  try {
    const bodyBytes =
      encoding === 'base64' ? decodeBase64ToBytes(content) : new TextEncoder().encode(content);
    const headerBytes = new TextEncoder().encode(`blob ${bodyBytes.byteLength}\0`);
    const combined = new Uint8Array(headerBytes.byteLength + bodyBytes.byteLength);
    combined.set(headerBytes, 0);
    combined.set(bodyBytes, headerBytes.byteLength);
    const digest = await crypto.subtle.digest('SHA-1', combined);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    stringGitShaCache.set(cacheSig, hex);
    if (stringGitShaCache.size > 250) {
      const oldest = stringGitShaCache.keys().next().value;
      if (oldest) stringGitShaCache.delete(oldest);
    }
    return hex;
  } catch {
    return null;
  }
}

export async function syncProjectToGitHub(payload: {
  mode: 'existing' | 'new';
  repoFullName?: string;
  newRepoName?: string;
  isPrivate?: boolean;
  branch?: string;
  targetDir?: string;
  commitMessage?: string;
  includeHostingConfigs?: boolean;
  enableGitHubPages?: boolean;
  skipWorkflows?: boolean;
  title: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: Array<{ path: string; content: string; encoding?: 'utf-8' | 'base64' }>;
}): Promise<GitHubSyncResult> {
  const targetKey =
    payload.mode === 'existing' && payload.repoFullName
      ? `${payload.repoFullName}:${payload.branch || 'main'}`
      : '';
  const knownShas = targetKey ? KNOWN_SERVER_SHA_BY_TARGET.get(targetKey) : undefined;
  const inputFiles = payload.files || [];

  const fileShas: Array<string | null> =
    inputFiles.length > 0
      ? await Promise.all(
          inputFiles.map(async (f) => {
            if (f.content.length < HASH_NEGOTIATION_MIN_LEN) return null;
            const existingWeak = computedGitShaCache.get(f);
            if (existingWeak) return existingWeak;
            const sha = await computeGitBlobSha1(
              f.content,
              f.encoding === 'base64' ? 'base64' : 'utf-8',
            );
            if (sha) computedGitShaCache.set(f, sha);
            return sha;
          }),
        )
      : [];

  const preparedFiles = inputFiles.map((f, idx) => {
    const sha = fileShas[idx];
    const canHashOnly = Boolean(sha && knownShas?.has(sha));
    if (canHashOnly && sha) {
      return {
        path: f.path,
        encoding: f.encoding || 'utf-8',
        hashOnly: true,
        gitSha1: sha,
      };
    }
    return f;
  });

  const firstResponse = await fetchGitHubApi<
    GitHubSyncResult & { needsFiles?: string[] }
  >(
    '/api/github/sync',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify({
        ...payload,
        ...(inputFiles.length > 0 ? { files: preparedFiles } : {}),
      }),
    },
    90000,
    'Unable to sync modifications to GitHub.',
  );

  if (Array.isArray(firstResponse.needsFiles) && firstResponse.needsFiles.length > 0) {
    const neededSet = new Set(firstResponse.needsFiles);
    const retryFiles = inputFiles.map((f, idx) => {
      if (neededSet.has(f.path) || neededSet.has(`${(payload.targetDir || '').replace(/^\/+|\/+$/g, '')}/${f.path}`)) {
        return f;
      }
      const sha = fileShas[idx];
      if (sha && preparedFiles[idx] && 'hashOnly' in preparedFiles[idx]) {
        return preparedFiles[idx];
      }
      return f;
    });

    const retryResult = await fetchGitHubApi<GitHubSyncResult>(
      '/api/github/sync',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Draftline',
        },
        body: JSON.stringify({
          ...payload,
          ...(inputFiles.length > 0 ? { files: retryFiles } : {}),
        }),
      },
      90000,
      'Unable to sync modifications to GitHub.',
    );
    const validShas = fileShas.filter((s): s is string => Boolean(s));
    if (retryResult.repoFullName) {
      recordServerCachedShas(`${retryResult.repoFullName}:${retryResult.branch}`, validShas);
    }
    return retryResult;
  }

  const validShas = fileShas.filter((s): s is string => Boolean(s));
  if (firstResponse.repoFullName) {
    recordServerCachedShas(`${firstResponse.repoFullName}:${firstResponse.branch}`, validShas);
  }
  return firstResponse;
}

const GITHUB_PUSH_PREFS_KEY = 'lostatom_github_push_prefs_v1';

export interface GitHubRecentRepoEntry {
  fullName: string;
  branch: string;
  targetDir?: string;
}

export interface GitHubPushPrefs {
  lastRepoFullName: string;
  lastBranch: string;
  lastFolder: string;
  enableGitHubPages: boolean;
  recentRepos: GitHubRecentRepoEntry[];
}

const DEFAULT_PUSH_PREFS: GitHubPushPrefs = {
  lastRepoFullName: '',
  lastBranch: 'main',
  lastFolder: '',
  enableGitHubPages: true,
  recentRepos: [],
};

export function loadGitHubPushPrefs(): GitHubPushPrefs {
  try {
    const raw = localStorage.getItem(GITHUB_PUSH_PREFS_KEY);
    if (!raw) return DEFAULT_PUSH_PREFS;
    const parsed = JSON.parse(raw) as Partial<GitHubPushPrefs>;
    const recentRepos = Array.isArray(parsed.recentRepos)
      ? parsed.recentRepos
          .filter(
            (r): r is GitHubRecentRepoEntry =>
              Boolean(r) && typeof r.fullName === 'string' && r.fullName.includes('/'),
          )
          .slice(0, 6)
      : [];
    return {
      lastRepoFullName:
        typeof parsed.lastRepoFullName === 'string' ? parsed.lastRepoFullName : '',
      lastBranch:
        typeof parsed.lastBranch === 'string' && parsed.lastBranch.trim()
          ? parsed.lastBranch.trim()
          : 'main',
      lastFolder: typeof parsed.lastFolder === 'string' ? parsed.lastFolder : '',
      enableGitHubPages:
        typeof parsed.enableGitHubPages === 'boolean' ? parsed.enableGitHubPages : true,
      recentRepos,
    };
  } catch {
    return DEFAULT_PUSH_PREFS;
  }
}

export function recordGitHubPushTarget(params: {
  repoFullName: string;
  branch: string;
  targetDir?: string;
  enableGitHubPages?: boolean;
}): GitHubPushPrefs {
  const prev = loadGitHubPushPrefs();
  const cleanRepo = params.repoFullName.trim();
  const cleanBranch = params.branch.trim() || 'main';
  const cleanFolder = (params.targetDir || '').trim();
  const nextRecent: GitHubRecentRepoEntry[] = cleanRepo
    ? [
        { fullName: cleanRepo, branch: cleanBranch, ...(cleanFolder ? { targetDir: cleanFolder } : {}) },
        ...prev.recentRepos.filter((r) => r.fullName !== cleanRepo),
      ].slice(0, 6)
    : prev.recentRepos;

  const next: GitHubPushPrefs = {
    lastRepoFullName: cleanRepo || prev.lastRepoFullName,
    lastBranch: cleanBranch,
    lastFolder: cleanFolder,
    enableGitHubPages:
      typeof params.enableGitHubPages === 'boolean'
        ? params.enableGitHubPages
        : prev.enableGitHubPages,
    recentRepos: nextRecent,
  };

  try {
    localStorage.setItem(GITHUB_PUSH_PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export async function fetchGitHubBranches(repo: string): Promise<GitHubBranchesResponse> {
  return fetchGitHubApi<GitHubBranchesResponse>(
    `/api/github/branches?repo=${encodeURIComponent(repo.trim())}`,
    {},
    20000,
    'Unable to load branches for repository.',
  );
}

export async function createGitHubBranch(payload: {
  repoFullName: string;
  branchName: string;
  fromBranch?: string;
}): Promise<{
  repoFullName: string;
  branch: string;
  sha: string;
  shortSha: string;
  fromBranch: string;
}> {
  return fetchGitHubApi(
    '/api/github/branch',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify(payload),
    },
    20000,
    'Unable to create GitHub branch.',
  );
}

export async function pullFromGitHubRepo(payload: {
  repoFullName: string;
  branch?: string;
  targetDir?: string;
}): Promise<GitHubPullResult> {
  return fetchGitHubApi<GitHubPullResult>(
    '/api/github/pull',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify(payload),
    },
    45000,
    'Unable to pull remote commits from GitHub.',
  );
}

export async function fetchGitHubPrePushDiff(payload: {
  repoFullName: string;
  branch?: string;
  targetDir?: string;
  files: Array<{ path: string; content: string; encoding?: 'utf-8' | 'base64' }>;
}): Promise<GitHubDiffResult> {
  const preparedFiles = await Promise.all(
    payload.files.map(async (f) => {
      const encoding = f.encoding === 'base64' ? 'base64' : 'utf-8';
      const gitSha1 = await computeGitBlobSha1(f.content, encoding);
      return {
        path: f.path,
        encoding,
        content: encoding === 'base64' ? '' : f.content,
        ...(gitSha1 ? { gitSha1 } : {}),
      };
    }),
  );

  return fetchGitHubApi<GitHubDiffResult>(
    '/api/github/diff',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify({
        repoFullName: payload.repoFullName,
        branch: payload.branch,
        targetDir: payload.targetDir,
        files: preparedFiles,
      }),
    },
    35000,
    'Unable to compute pre-push repository diff.',
  );
}


