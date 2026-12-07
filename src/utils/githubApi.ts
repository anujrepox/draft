import { GitHubRepoItem, GitHubStatus, GitHubSyncResult } from '../types';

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
      throw new Error(serverMsg || `${fallbackError} (HTTP ${res.status})`);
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
  title: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: Array<{ path: string; content: string; encoding?: 'utf-8' | 'base64' }>;
}): Promise<GitHubSyncResult> {
  return fetchGitHubApi<GitHubSyncResult>(
    '/api/github/sync',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify(payload),
    },
    90000,
    'Unable to sync modifications to GitHub.',
  );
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


