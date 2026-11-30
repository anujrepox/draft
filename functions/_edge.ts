import { blake3 } from '@noble/hashes/blake3.js';
import { bytesToHex } from '@noble/hashes/utils.js';

export interface PagesEnv {
  APP_URL?: string;
  SESSION_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  NETLIFY_CLIENT_ID?: string;
  NETLIFY_CLIENT_SECRET?: string;
}

export interface PagesContext {
  request: Request;
  env: PagesEnv;
  params: Record<string, string | string[]>;
}

const COOKIE_NAME = 'draftline_gh_session';
const NETLIFY_COOKIE_NAME = 'draftline_nf_session';
const VERCEL_COOKIE_NAME = 'draftline_vc_session';
const CF_COOKIE_NAME = 'draftline_cf_session';
const FB_COOKIE_NAME = 'draftline_fb_session';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64Url: string): Uint8Array {
  const padded = b64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return base64ToBytes(padded + '='.repeat(padLen));
}

function hexFromBytes(bytes: Uint8Array): string {
  return bytesToHex(bytes);
}

async function sha1Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', bytes as unknown as BufferSource);
  return hexFromBytes(new Uint8Array(digest));
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return hexFromBytes(new Uint8Array(digest));
}

async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as unknown as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function getSecretBytes(env: PagesEnv): Promise<Uint8Array> {
  const seed =
    (env.SESSION_SECRET || '').trim() ||
    (env.GITHUB_CLIENT_SECRET || '').trim() ||
    (env.NETLIFY_CLIENT_SECRET || '').trim() ||
    'lostatom-cloudflare-pages-session-key';
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(seed));
  return new Uint8Array(digest);
}

async function encryptObject<T>(payload: T, env: PagesEnv): Promise<string> {
  const keyBytes = await getSecretBytes(env);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = textEncoder.encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plain,
  );
  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encrypted), iv.length);
  return bytesToBase64Url(combined);
}

async function decryptObject<T>(token: string, env: PagesEnv): Promise<T | null> {
  try {
    const combined = base64UrlToBytes(token);
    if (combined.length <= 13) return null;
    const iv = combined.subarray(0, 12);
    const cipher = combined.subarray(12);
    const keyBytes = await getSecretBytes(env);
    const key = await crypto.subtle.importKey(
      'raw',
      keyBytes as unknown as BufferSource,
      { name: 'AES-GCM' },
      false,
      ['decrypt'],
    );
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      cipher as unknown as BufferSource,
    );
    return JSON.parse(textDecoder.decode(plain)) as T;
  } catch {
    return null;
  }
}

async function createSignedState(env: PagesEnv): Promise<string> {
  const nonceBytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = hexFromBytes(nonceBytes);
  const ts = Date.now().toString(36);
  const payload = `${nonce}.${ts}`;
  const keyBytes = await getSecretBytes(env);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payload));
  return `${payload}.${bytesToBase64Url(new Uint8Array(sig))}`;
}

async function verifySignedState(state: string, env: PagesEnv): Promise<boolean> {
  const parts = state.split('.');
  if (parts.length !== 3) return false;
  const [nonce, ts, sig] = parts;
  const payload = `${nonce}.${ts}`;
  const issuedAt = parseInt(ts, 36);
  if (Number.isNaN(issuedAt) || Date.now() - issuedAt > 15 * 60 * 1000) return false;

  const keyBytes = await getSecretBytes(env);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expectedSig = bytesToBase64Url(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, textEncoder.encode(payload))),
  );
  if (expectedSig.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedSig.length; i++) {
    diff |= expectedSig.charCodeAt(i) ^ sig.charCodeAt(i);
  }
  return diff === 0;
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) {
      try {
        result[k] = decodeURIComponent(v);
      } catch {
        result[k] = v;
      }
    }
  }
  return result;
}

async function getNamedSession<T>(
  request: Request,
  cookieName: string,
  env: PagesEnv,
): Promise<T | null> {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[cookieName];
  if (!token) return null;
  return decryptObject<T>(token, env);
}

function buildSetCookie(name: string, value: string, maxAgeSeconds: number, requestUrl: string): string {
  const isHttps = requestUrl.startsWith('https://');
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
    isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax',
  ];
  return parts.join('; ');
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

function htmlResponse(html: string, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      ...extraHeaders,
    },
  });
}

function getAppBaseUrl(request: Request, env: PagesEnv): string {
  const raw = (env.APP_URL || '').trim();
  if (raw && raw !== 'MY_APP_URL' && /^https?:\/\//i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }
  return new URL(request.url).origin;
}

function validateMutationOrigin(request: Request): boolean {
  if (request.headers.get('x-requested-with') === 'Draftline') {
    return true;
  }
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

function sanitizeDeployRelativePath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

function isIgnoredDeployPath(cleanPath: string): boolean {
  const lower = cleanPath.toLowerCase();
  return (
    !lower ||
    lower.startsWith('node_modules/') ||
    lower.includes('/node_modules/') ||
    lower.startsWith('.git/') ||
    lower.includes('/.git/') ||
    lower.startsWith('__macosx/') ||
    lower === '.ds_store' ||
    lower.endsWith('/.ds_store')
  );
}

function getContentTypeForFile(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html; charset=utf-8';
  if (lower.endsWith('.css')) return 'text/css; charset=utf-8';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.endsWith('.woff2')) return 'font/woff2';
  if (lower.endsWith('.woff')) return 'font/woff';
  if (lower.endsWith('.ttf')) return 'font/ttf';
  if (lower.endsWith('.xml')) return 'application/xml; charset=utf-8';
  return 'text/plain; charset=utf-8';
}

function buildHostingConfigFiles(): Array<{ path: string; content: string }> {
  return [
    {
      path: 'netlify.toml',
      content: `[build]\n  publish = "."\n\n[[headers]]\n  for = "/*"\n  [headers.values]\n    X-Frame-Options = "SAMEORIGIN"\n    X-Content-Type-Options = "nosniff"\n`,
    },
    {
      path: 'vercel.json',
      content:
        JSON.stringify(
          {
            $schema: 'https://openapi.vercel.sh/vercel.json',
            cleanUrls: true,
            headers: [
              {
                source: '/(.*)',
                headers: [
                  { key: 'X-Content-Type-Options', value: 'nosniff' },
                  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                ],
              },
            ],
          },
          null,
          2,
        ) + '\n',
    },
    {
      path: 'firebase.json',
      content:
        JSON.stringify(
          {
            hosting: {
              public: '.',
              cleanUrls: true,
              ignore: ['firebase.json', '**/.*', '**/node_modules/**', 'README.md'],
            },
          },
          null,
          2,
        ) + '\n',
    },
    {
      path: '_headers',
      content: `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`,
    },
  ];
}

interface IncomingDeployFile {
  path: string;
  content: string;
  isBinary?: boolean;
  dataUrl?: string;
}

interface DeployReadyFile {
  path: string;
  bytes: Uint8Array;
  contentType: string;
}

function needsServerDeployBundle(files: IncomingDeployFile[]): boolean {
  const nonBinary = files.filter((f) => !f.isBinary);
  if (nonBinary.some((f) => /\.(tsx|ts|jsx)$/i.test(f.path) && !/\.d\.ts$/i.test(f.path))) {
    return true;
  }
  return nonBinary.some(
    (f) => /\.html?$/i.test(f.path) && /<script\b[^>]*type=["']module["'][^>]*src=/i.test(f.content),
  );
}

function normalizeCustomDomainForDeploy(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/[^a-z0-9.-]/g, '');
}

function buildStaticDeployFilesEdge(params: {
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  rawFiles?: unknown;
  customDomain?: unknown;
  includeHostingHeaders?: boolean;
  includeVercelConfig?: boolean;
}): DeployReadyFile[] {
  const incomingList: IncomingDeployFile[] = [];
  if (Array.isArray(params.rawFiles)) {
    for (const item of params.rawFiles.slice(0, 300)) {
      if (!item || typeof item !== 'object' || typeof (item as { path?: unknown }).path !== 'string') {
        continue;
      }
      const typed = item as { path: string; content?: unknown; isBinary?: unknown; dataUrl?: unknown };
      const cleanPath = sanitizeDeployRelativePath(typed.path);
      if (!cleanPath || isIgnoredDeployPath(cleanPath)) continue;
      incomingList.push({
        path: cleanPath,
        content: typeof typed.content === 'string' ? typed.content.slice(0, 1500000) : '',
        isBinary: Boolean(typed.isBinary),
        dataUrl: typeof typed.dataUrl === 'string' ? typed.dataUrl.slice(0, 3000000) : undefined,
      });
    }
  }

  if (incomingList.length > 0 && needsServerDeployBundle(incomingList)) {
    throw new Error('CLIENT_BUNDLE_REQUIRED');
  }

  let outputFiles: DeployReadyFile[] = [];
  if (incomingList.length > 0) {
    for (const f of incomingList) {
      if (f.isBinary && f.dataUrl && f.dataUrl.includes(',')) {
        const base64Part = f.dataUrl.split(',')[1] || '';
        outputFiles.push({
          path: f.path,
          bytes: base64ToBytes(base64Part),
          contentType: getContentTypeForFile(f.path),
        });
      } else if (!f.isBinary) {
        outputFiles.push({
          path: f.path,
          bytes: textEncoder.encode(f.content),
          contentType: getContentTypeForFile(f.path),
        });
      }
    }
    if (!outputFiles.some((f) => f.path.toLowerCase() === 'index.html')) {
      const firstHtml = outputFiles.find((f) => /\.html?$/i.test(f.path));
      if (firstHtml) {
        outputFiles.unshift({
          path: 'index.html',
          bytes: firstHtml.bytes,
          contentType: 'text/html; charset=utf-8',
        });
      } else if (params.htmlCode.trim()) {
        outputFiles.unshift({
          path: 'index.html',
          bytes: textEncoder.encode(params.htmlCode),
          contentType: 'text/html; charset=utf-8',
        });
      }
    }
  } else {
    let exportHtml = params.htmlCode;
    if (params.cssCode.trim() && !/styles\.css/i.test(exportHtml)) {
      exportHtml = /<\/head>/i.test(exportHtml)
        ? exportHtml.replace(/<\/head>/i, '  <link rel="stylesheet" href="./styles.css" />\n</head>')
        : `<link rel="stylesheet" href="./styles.css" />\n${exportHtml}`;
    }
    if (params.jsCode.trim() && !/script\.js/i.test(exportHtml)) {
      exportHtml = /<\/body>/i.test(exportHtml)
        ? exportHtml.replace(/<\/body>/i, '  <script src="./script.js"></script>\n</body>')
        : `${exportHtml}\n<script src="./script.js"></script>`;
    }

    outputFiles = [
      { path: 'index.html', bytes: textEncoder.encode(exportHtml), contentType: 'text/html; charset=utf-8' },
    ];
    if (params.cssCode.trim()) {
      outputFiles.push({
        path: 'styles.css',
        bytes: textEncoder.encode(params.cssCode),
        contentType: 'text/css; charset=utf-8',
      });
    }
    if (params.jsCode.trim()) {
      outputFiles.push({
        path: 'script.js',
        bytes: textEncoder.encode(params.jsCode),
        contentType: 'application/javascript; charset=utf-8',
      });
    }
  }

  const domain = normalizeCustomDomainForDeploy(params.customDomain);
  if (domain && domain.includes('.')) {
    const htmlUrls = outputFiles
      .filter((f) => /\.html?$/i.test(f.path))
      .map((f) => (f.path.toLowerCase() === 'index.html' ? '' : f.path));
    const uniquePages = Array.from(new Set(htmlUrls.length ? htmlUrls : ['']));
    const today = new Date().toISOString().slice(0, 10);
    const sitemapEntries = uniquePages
      .map((p) => `  <url>\n    <loc>https://${domain}/${p}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`)
      .join('\n');

    if (!outputFiles.some((f) => f.path === 'CNAME')) {
      outputFiles.push({ path: 'CNAME', bytes: textEncoder.encode(`${domain}\n`), contentType: 'text/plain; charset=utf-8' });
    }
    if (!outputFiles.some((f) => f.path.toLowerCase() === 'robots.txt')) {
      outputFiles.push({
        path: 'robots.txt',
        bytes: textEncoder.encode(`User-agent: *\nAllow: /\nSitemap: https://${domain}/sitemap.xml\n`),
        contentType: 'text/plain; charset=utf-8',
      });
    }
    if (!outputFiles.some((f) => f.path.toLowerCase() === 'sitemap.xml')) {
      outputFiles.push({
        path: 'sitemap.xml',
        bytes: textEncoder.encode(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries}\n</urlset>\n`,
        ),
        contentType: 'application/xml; charset=utf-8',
      });
    }
  }

  if (params.includeHostingHeaders && !outputFiles.some((f) => f.path === '_headers')) {
    outputFiles.push({
      path: '_headers',
      bytes: textEncoder.encode(`/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`),
      contentType: 'text/plain; charset=utf-8',
    });
  }

  if (params.includeVercelConfig && !outputFiles.some((f) => f.path.toLowerCase() === 'vercel.json')) {
    const vercelCfg = buildHostingConfigFiles().find((f) => f.path === 'vercel.json');
    if (vercelCfg) {
      outputFiles.push({
        path: vercelCfg.path,
        bytes: textEncoder.encode(vercelCfg.content),
        contentType: 'application/json; charset=utf-8',
      });
    }
  }

  return outputFiles;
}

interface GitHubSessionPayload {
  accessToken: string;
  login: string;
  name: string;
  avatarUrl: string;
  profileUrl: string;
  issuedAt: number;
}
interface NetlifySessionPayload {
  accessToken: string;
  name: string;
  email: string;
  avatarUrl: string;
  issuedAt: number;
}
interface CloudflareSessionPayload {
  accountId: string;
  apiToken: string;
  accountLabel: string;
  issuedAt: number;
}
interface FirebaseSessionPayload {
  accessToken: string;
  email: string;
  issuedAt: number;
}
interface VercelSessionPayload {
  accessToken: string;
  username: string;
  email: string;
  issuedAt: number;
}

const VALID_GH_SEGMENT = /^[a-zA-Z0-9_.-]{1,100}$/;
function parseRepoReference(input: string): { owner: string; repo: string } | null {
  const trimmed = input.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  let pathPart = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') return null;
      pathPart = parsed.pathname.replace(/^\/+/, '');
    } catch {
      return null;
    }
  }
  const segments = pathPart.split('/').filter(Boolean);
  if (segments.length < 2) return null;
  const [owner, repo] = segments;
  if (
    !VALID_GH_SEGMENT.test(owner) ||
    !VALID_GH_SEGMENT.test(repo) ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..'
  ) {
    return null;
  }
  return { owner, repo };
}

async function githubFetch(
  apiPath: string,
  accessToken?: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Lostatom-Studio-App',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return fetch(`https://api.github.com${apiPath}`, { ...init, headers });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await request.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function handleApiEdgeRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  // Client-bundled preview indicator on Cloudflare Pages
  if (pathname === '/api/preview/bundle' && method === 'POST') {
    return jsonResponse({ ok: false, useClientBundler: true }, 501);
  }

  if (pathname.startsWith('/api/local-run/')) {
    return jsonResponse(
      { error: 'Local Node.js execution requires running the Node server (npm start).' },
      501,
    );
  }

  // --- GitHub Routes ---
  const ghConfigured = Boolean(
    (env.GITHUB_CLIENT_ID || '').trim() && (env.GITHUB_CLIENT_SECRET || '').trim(),
  );
  const ghRedirectUri = `${getAppBaseUrl(request, env)}/auth/github/callback`;

  if (pathname === '/api/github/status' && method === 'GET') {
    const session = await getNamedSession<GitHubSessionPayload>(request, COOKIE_NAME, env);
    return jsonResponse({
      configured: ghConfigured,
      connected: Boolean(session),
      callbackUrl: ghRedirectUri,
      user: session
        ? {
            login: session.login,
            name: session.name,
            avatarUrl: session.avatarUrl,
            profileUrl: session.profileUrl,
          }
        : null,
    });
  }

  if (pathname === '/api/github/auth-url' && method === 'GET') {
    if (!ghConfigured) {
      return jsonResponse(
        {
          error:
            'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Cloudflare Pages Environment Variables.',
          callbackUrl: ghRedirectUri,
        },
        503,
      );
    }
    const state = await createSignedState(env);
    const params = new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID!.trim(),
      redirect_uri: ghRedirectUri,
      scope: 'read:user repo',
      state,
    });
    return jsonResponse({
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    });
  }

  if (pathname === '/api/github/disconnect' && method === 'POST') {
    if (!validateMutationOrigin(request)) {
      return jsonResponse({ error: 'Invalid request origin.' }, 403);
    }
    return jsonResponse(
      { disconnected: true },
      200,
      { 'Set-Cookie': buildSetCookie(COOKIE_NAME, '', 0, request.url) },
    );
  }

  if (pathname === '/api/github/repos' && method === 'GET') {
    const session = await getNamedSession<GitHubSessionPayload>(request, COOKIE_NAME, env);
    if (!session) return jsonResponse({ error: 'GitHub account not connected.' }, 401);
    try {
      const ghRes = await githubFetch(
        '/user/repos?sort=updated&per_page=30&affiliation=owner,collaborator',
        session.accessToken,
      );
      if (!ghRes.ok) return jsonResponse({ error: 'Unable to load GitHub repositories.' }, ghRes.status);
      const repos = (await ghRes.json()) as Array<{
        id: number;
        name: string;
        full_name: string;
        description: string | null;
        private: boolean;
        html_url: string;
        default_branch?: string;
        updated_at: string;
      }>;
      return jsonResponse({
        repos: repos.map((r) => ({
          id: r.id,
          name: r.name,
          fullName: r.full_name,
          description: r.description || '',
          isPrivate: r.private,
          htmlUrl: r.html_url,
          defaultBranch: r.default_branch || 'main',
          updatedAt: r.updated_at,
        })),
      });
    } catch {
      return jsonResponse({ error: 'Failed to query GitHub repositories.' }, 500);
    }
  }

  if (pathname === '/api/github/import' && method === 'POST') {
    const body = await readJsonBody(request);
    const repoInput = typeof body.repo === 'string' ? body.repo : '';
    const parsed = parseRepoReference(repoInput);
    if (!parsed) {
      return jsonResponse(
        { error: 'Enter a valid GitHub repository (e.g. owner/repo or https://github.com/owner/repo).' },
        400,
      );
    }
    const session = await getNamedSession<GitHubSessionPayload>(request, COOKIE_NAME, env);
    try {
      const repoRes = await githubFetch(`/repos/${parsed.owner}/${parsed.repo}`, session?.accessToken);
      if (!repoRes.ok) {
        return jsonResponse(
          { error: repoRes.status === 404 ? 'Repository not found or private.' : 'Unable to read GitHub repository.' },
          400,
        );
      }
      const repoMeta = (await repoRes.json()) as {
        name: string;
        description: string | null;
        default_branch: string;
      };
      const branch = encodeURIComponent(repoMeta.default_branch || 'main');
      const treeRes = await githubFetch(
        `/repos/${parsed.owner}/${parsed.repo}/git/trees/${branch}?recursive=1`,
        session?.accessToken,
      );
      if (!treeRes.ok) {
        return jsonResponse({ error: 'Could not inspect repository file tree.' }, 400);
      }
      const treeJson = (await treeRes.json()) as {
        tree?: Array<{ path: string; type: string; size?: number }>;
      };
      const blobs = (treeJson.tree || []).filter(
        (item) =>
          item.type === 'blob' &&
          typeof item.size === 'number' &&
          item.size <= 1000000 &&
          !item.path.includes('node_modules/') &&
          !item.path.startsWith('.'),
      );
      const htmlFile =
        blobs.find((b) => b.path.toLowerCase() === 'index.html') ||
        blobs.find((b) => b.path.toLowerCase().endsWith('/index.html')) ||
        blobs.find((b) => /\.html?$/i.test(b.path));
      const cssFile =
        blobs.find((b) => /(^|\/)styles?\.css$/i.test(b.path)) ||
        blobs.find((b) => /\.css$/i.test(b.path));
      const jsFile =
        blobs.find((b) => /(^|\/)(script|app|main|index)\.(m?js|tsx?|jsx)$/i.test(b.path)) ||
        blobs.find((b) => /\.(m?js|tsx?|jsx)$/i.test(b.path));

      if (!htmlFile && !cssFile && !jsFile) {
        return jsonResponse(
          { error: 'No .html, .css, .js, or .tsx/.jsx website files found in that repository.' },
          400,
        );
      }

      const textExtRegex = /\.(html?|css|scss|sass|less|m?js|cjs|jsx|tsx?|json|svg|md|txt|xml|toml|ya?ml)$/i;
      const candidateBlobs = blobs
        .filter((b) => textExtRegex.test(b.path) || b.path.endsWith('.htaccess') || b.path.endsWith('_headers'))
        .slice(0, 120);

      const readBlobText = async (filePath: string): Promise<string> => {
        const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
        const contentRes = await githubFetch(
          `/repos/${parsed.owner}/${parsed.repo}/contents/${encodedPath}?ref=${branch}`,
          session?.accessToken,
        );
        if (!contentRes.ok) return '';
        const data = (await contentRes.json()) as { content?: string; encoding?: string };
        if (data.content && data.encoding === 'base64') {
          return textDecoder.decode(base64ToBytes(data.content.replace(/\n/g, '')));
        }
        return '';
      };

      const fetchedFiles = await Promise.all(
        candidateBlobs.map(async (item) => ({
          path: item.path,
          content: (await readBlobText(item.path)).slice(0, 1000000),
        })),
      );

      const htmlRaw = (htmlFile ? fetchedFiles.find((f) => f.path === htmlFile.path)?.content : '') || '';
      const cssRaw = (cssFile ? fetchedFiles.find((f) => f.path === cssFile.path)?.content : '') || '';
      const jsRaw = (jsFile ? fetchedFiles.find((f) => f.path === jsFile.path)?.content : '') || '';

      return jsonResponse({
        repoName: repoMeta.name,
        description: repoMeta.description || `Website project imported from ${parsed.owner}/${parsed.repo}.`,
        htmlCode: (htmlRaw || `<!doctype html><html><head><title>${repoMeta.name}</title></head><body><h1>${repoMeta.name}</h1></body></html>`).slice(0, 200000),
        cssCode: cssRaw.slice(0, 100000),
        jsCode: jsRaw.slice(0, 100000),
        detectedFiles: fetchedFiles.map((f) => f.path),
        files: fetchedFiles,
      });
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Unable to import repository.' },
        400,
      );
    }
  }

  if (pathname === '/api/github/push' && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const session = await getNamedSession<GitHubSessionPayload>(request, COOKIE_NAME, env);
    if (!session) return jsonResponse({ error: 'Connect your GitHub account first to push code.' }, 401);
    const body = await readJsonBody(request);
    const rawName = typeof body.repoName === 'string' ? body.repoName.trim() : '';
    const isPrivate = Boolean(body.isPrivate);
    const title = typeof body.title === 'string' ? body.title.trim() : rawName;
    const htmlCode = typeof body.htmlCode === 'string' ? body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof body.cssCode === 'string' ? body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof body.jsCode === 'string' ? body.jsCode.slice(0, 100000) : '';

    if (!rawName || !/^[a-zA-Z0-9_.-]{1,80}$/.test(rawName) || rawName === '.' || rawName === '..') {
      return jsonResponse({ error: 'Repository name must use letters, numbers, hyphens, or underscores.' }, 400);
    }
    if (!htmlCode.trim()) return jsonResponse({ error: 'HTML code is required.' }, 400);

    try {
      let targetRepoUrl = `https://github.com/${session.login}/${rawName}`;
      const checkRes = await githubFetch(`/repos/${session.login}/${rawName}`, session.accessToken);
      if (checkRes.status === 404) {
        const createRes = await githubFetch('/user/repos', session.accessToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: rawName,
            description: `${title} — Published from Lostatom`,
            private: isPrivate,
            auto_init: true,
          }),
        });
        if (!createRes.ok) {
          const errBody = (await createRes.json().catch(() => ({}))) as { message?: string };
          throw new Error(errBody.message || 'Could not create GitHub repository.');
        }
        const created = (await createRes.json()) as { html_url: string };
        targetRepoUrl = created.html_url;
      } else if (!checkRes.ok) {
        throw new Error('Unable to access target GitHub repository.');
      }

      const filesToCommit = [
        { path: 'index.html', content: htmlCode },
        { path: 'README.md', content: `# ${title}\n\nExported from Lostatom.\n` },
      ];
      if (cssCode.trim()) filesToCommit.push({ path: 'styles.css', content: cssCode });
      if (jsCode.trim()) filesToCommit.push({ path: 'script.js', content: jsCode });

      for (const file of filesToCommit) {
        const existingRes = await githubFetch(`/repos/${session.login}/${rawName}/contents/${file.path}`, session.accessToken);
        const existingJson = existingRes.ok ? ((await existingRes.json()) as { sha?: string }) : {};
        const putRes = await githubFetch(`/repos/${session.login}/${rawName}/contents/${file.path}`, session.accessToken, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: `Update ${file.path} from Lostatom`,
            content: bytesToBase64(textEncoder.encode(file.content)),
            ...(existingJson.sha ? { sha: existingJson.sha } : {}),
          }),
        });
        if (!putRes.ok) {
          const errBody = (await putRes.json().catch(() => ({}))) as { message?: string };
          throw new Error(errBody.message || `Failed to commit ${file.path}.`);
        }
      }
      return jsonResponse({ repoUrl: targetRepoUrl });
    } catch (err) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'Unable to push project to GitHub.' }, 400);
    }
  }

  if (pathname === '/api/github/sync' && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const session = await getNamedSession<GitHubSessionPayload>(request, COOKIE_NAME, env);
    if (!session) return jsonResponse({ error: 'Connect your GitHub account first to sync modifications.' }, 401);
    const body = await readJsonBody(request);

    const mode = body.mode === 'new' ? 'new' : 'existing';
    const rawRepoFullName = typeof body.repoFullName === 'string' ? body.repoFullName.trim() : '';
    const rawNewRepoName = typeof body.newRepoName === 'string' ? body.newRepoName.trim() : '';
    const isPrivate = Boolean(body.isPrivate);
    const rawBranch = typeof body.branch === 'string' ? body.branch.trim() : '';
    const rawTargetDir = typeof body.targetDir === 'string' ? body.targetDir.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : 'Website Build';
    const rawCommitMessage = typeof body.commitMessage === 'string' ? body.commitMessage.trim() : '';
    const includeHostingConfigs = Boolean(body.includeHostingConfigs);
    const htmlCode = typeof body.htmlCode === 'string' ? body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof body.cssCode === 'string' ? body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof body.jsCode === 'string' ? body.jsCode.slice(0, 100000) : '';
    const rawFiles = Array.isArray(body.files)
      ? (body.files as Array<{ path?: unknown; content?: unknown }>)
          .filter((f): f is { path: string; content: string } => typeof f?.path === 'string' && typeof f?.content === 'string')
          .map((f) => ({ path: sanitizeDeployRelativePath(f.path), content: f.content.slice(0, 1500000) }))
          .filter((f) => f.path && !f.path.startsWith('.git/'))
          .slice(0, 200)
      : [];

    if (!htmlCode.trim() && rawFiles.length === 0) {
      return jsonResponse({ error: 'Source code or files are required to sync.' }, 400);
    }

    try {
      let owner = session.login;
      let repo = '';
      let repoUrl = '';
      let defaultBranch = 'main';
      if (mode === 'new') {
        if (!rawNewRepoName || !/^[a-zA-Z0-9_.-]{1,80}$/.test(rawNewRepoName)) {
          return jsonResponse({ error: 'Invalid repository name.' }, 400);
        }
        const createRes = await githubFetch('/user/repos', session.accessToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: rawNewRepoName,
            description: `${title} — Synced from Lostatom`,
            private: isPrivate,
            auto_init: true,
          }),
        });
        if (!createRes.ok) {
          const errBody = (await createRes.json().catch(() => ({}))) as { message?: string };
          throw new Error(errBody.message || 'Could not create GitHub repository.');
        }
        const created = (await createRes.json()) as { name: string; html_url: string; default_branch?: string };
        repo = created.name;
        repoUrl = created.html_url;
        defaultBranch = created.default_branch || 'main';
      } else {
        const parsed = parseRepoReference(rawRepoFullName);
        if (!parsed) return jsonResponse({ error: 'Select a valid GitHub repository (owner/repo).' }, 400);
        owner = parsed.owner;
        repo = parsed.repo;
        const repoRes = await githubFetch(`/repos/${owner}/${repo}`, session.accessToken);
        if (!repoRes.ok) throw new Error('Unable to access the selected GitHub repository.');
        const repoMeta = (await repoRes.json()) as { html_url: string; default_branch?: string };
        repoUrl = repoMeta.html_url;
        defaultBranch = repoMeta.default_branch || 'main';
      }

      const targetBranch = rawBranch || defaultBranch;
      const prefix = rawTargetDir ? `${sanitizeDeployRelativePath(rawTargetDir)}/` : '';
      const filesToSync =
        rawFiles.length > 0
          ? rawFiles.map((f) => ({ path: `${prefix}${f.path}`, content: f.content }))
          : [
              { path: `${prefix}index.html`, content: htmlCode },
              ...(cssCode.trim() ? [{ path: `${prefix}styles.css`, content: cssCode }] : []),
              ...(jsCode.trim() ? [{ path: `${prefix}script.js`, content: jsCode }] : []),
            ];

      if (includeHostingConfigs) {
        for (const cfg of buildHostingConfigFiles()) {
          const targetPath = `${prefix}${cfg.path}`;
          if (!filesToSync.some((f) => f.path.toLowerCase() === targetPath.toLowerCase())) {
            filesToSync.push({ path: targetPath, content: cfg.content });
          }
        }
      }

      const refRes = await githubFetch(`/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(targetBranch)}`, session.accessToken);
      const refData = refRes.ok ? ((await refRes.json()) as { object?: { sha?: string } }) : {};
      const baseCommitSha = refData.object?.sha;
      if (!baseCommitSha) throw new Error(`Branch "${targetBranch}" not found.`);

      const baseCommitRes = await githubFetch(`/repos/${owner}/${repo}/git/commits/${baseCommitSha}`, session.accessToken);
      const baseCommitJson = (await baseCommitRes.json()) as { tree?: { sha?: string } };
      const treeRes = await githubFetch(`/repos/${owner}/${repo}/git/trees`, session.accessToken, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base_tree: baseCommitJson.tree?.sha,
          tree: filesToSync.map((file) => ({ path: file.path, mode: '100644', type: 'blob', content: file.content })),
        }),
      });
      if (!treeRes.ok) throw new Error('Failed to create GitHub file tree.');
      const treeData = (await treeRes.json()) as { sha: string };

      const commitRes = await githubFetch(`/repos/${owner}/${repo}/git/commits`, session.accessToken, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: rawCommitMessage || `Sync ${title} updates from Lostatom`,
          tree: treeData.sha,
          parents: [baseCommitSha],
        }),
      });
      if (!commitRes.ok) throw new Error('Failed to create Git commit.');
      const commitData = (await commitRes.json()) as { sha: string };

      const updateRefRes = await githubFetch(
        `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(targetBranch)}`,
        session.accessToken,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sha: commitData.sha, force: false }),
        },
      );
      if (!updateRefRes.ok) throw new Error(`Failed updating branch ${targetBranch}.`);

      return jsonResponse({
        repoUrl,
        commitUrl: `${repoUrl}/commit/${commitData.sha}`,
        commitSha: commitData.sha,
        shortSha: commitData.sha.slice(0, 7),
        branch: targetBranch,
        repoFullName: `${owner}/${repo}`,
        filesUpdated: filesToSync.map((f) => f.path),
      });
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Unable to sync modifications to GitHub.' },
        400,
      );
    }
  }

  // --- Deploy Status & Disconnect ---
  const netlifyOAuthConfigured = Boolean(
    (env.NETLIFY_CLIENT_ID || '').trim() && (env.NETLIFY_CLIENT_SECRET || '').trim(),
  );
  const netlifyRedirectUri = `${getAppBaseUrl(request, env)}/auth/netlify/callback`;

  if (pathname === '/api/deploy/status' && method === 'GET') {
    const [nf, vc, cf, fb] = await Promise.all([
      getNamedSession<NetlifySessionPayload>(request, NETLIFY_COOKIE_NAME, env),
      getNamedSession<VercelSessionPayload>(request, VERCEL_COOKIE_NAME, env),
      getNamedSession<CloudflareSessionPayload>(request, CF_COOKIE_NAME, env),
      getNamedSession<FirebaseSessionPayload>(request, FB_COOKIE_NAME, env),
    ]);
    return jsonResponse({
      netlify: {
        connected: Boolean(nf?.accessToken),
        oauthConfigured: netlifyOAuthConfigured,
        callbackUrl: netlifyRedirectUri,
        user: nf?.accessToken ? { name: nf.name, email: nf.email, avatarUrl: nf.avatarUrl } : null,
      },
      vercel: {
        connected: Boolean(vc?.accessToken),
        user: vc?.accessToken ? { username: vc.username, email: vc.email } : null,
      },
      cloudflare: {
        connected: Boolean(cf?.accountId && cf?.apiToken),
        accountId: cf?.accountId || null,
        accountLabel: cf?.accountLabel || null,
      },
      firebase: {
        connected: Boolean(fb?.accessToken),
        email: fb?.email || null,
      },
      hostinger: {
        connected: false,
        host: null,
        username: null,
        remoteDir: null,
        siteUrl: null,
      },
    });
  }

  const disconnectMatch = pathname.match(/^\/api\/deploy\/([^/]+)\/disconnect$/);
  if (disconnectMatch && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const provider = disconnectMatch[1];
    const cookieMap: Record<string, string> = {
      netlify: NETLIFY_COOKIE_NAME,
      vercel: VERCEL_COOKIE_NAME,
      cloudflare: CF_COOKIE_NAME,
      firebase: FB_COOKIE_NAME,
    };
    const targetCookie = cookieMap[provider];
    if (!targetCookie) {
      return jsonResponse({ disconnected: true });
    }
    return jsonResponse(
      { disconnected: true },
      200,
      { 'Set-Cookie': buildSetCookie(targetCookie, '', 0, request.url) },
    );
  }

  // --- Netlify ---
  if (pathname === '/api/deploy/netlify/auth-url' && method === 'GET') {
    if (!netlifyOAuthConfigured) {
      return jsonResponse(
        {
          error: 'Netlify OAuth app credentials are not configured. Connect using a Netlify Personal Access Token instead.',
          callbackUrl: netlifyRedirectUri,
        },
        503,
      );
    }
    const state = await createSignedState(env);
    const params = new URLSearchParams({
      client_id: env.NETLIFY_CLIENT_ID!.trim(),
      response_type: 'code',
      redirect_uri: netlifyRedirectUri,
      state,
    });
    return jsonResponse({ url: `https://app.netlify.com/authorize?${params.toString()}` });
  }

  if (pathname === '/api/deploy/netlify/token' && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const body = await readJsonBody(request);
    const token = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
    if (!token || token.length < 16 || token.length > 512) {
      return jsonResponse({ error: 'Enter a valid Netlify Personal Access Token.' }, 400);
    }
    const userRes = await fetch('https://api.netlify.com/api/v1/user', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!userRes.ok) return jsonResponse({ error: 'Netlify rejected that Personal Access Token.' }, 401);
    const nfUser = (await userRes.json()) as { full_name?: string; email?: string; avatar_url?: string };
    const encrypted = await encryptObject<NetlifySessionPayload>(
      {
        accessToken: token,
        name: nfUser.full_name || nfUser.email || 'Netlify User',
        email: nfUser.email || '',
        avatarUrl: nfUser.avatar_url || '',
        issuedAt: Date.now(),
      },
      env,
    );
    return jsonResponse(
      { connected: true },
      200,
      { 'Set-Cookie': buildSetCookie(NETLIFY_COOKIE_NAME, encrypted, 60 * 60 * 24 * 7, request.url) },
    );
  }

  if (pathname === '/api/deploy/netlify/sites' && method === 'GET') {
    const nf = await getNamedSession<NetlifySessionPayload>(request, NETLIFY_COOKIE_NAME, env);
    if (!nf?.accessToken) return jsonResponse({ error: 'Connect Netlify first.' }, 401);
    const sitesRes = await fetch('https://api.netlify.com/api/v1/sites?per_page=30', {
      headers: { Authorization: `Bearer ${nf.accessToken}` },
    });
    if (!sitesRes.ok) return jsonResponse({ error: 'Unable to load Netlify sites.' }, sitesRes.status);
    const sites = (await sitesRes.json()) as Array<{ id: string; name: string; ssl_url?: string; url?: string; admin_url?: string }>;
    return jsonResponse({
      sites: sites.map((s) => ({
        id: s.id,
        name: s.name,
        url: s.ssl_url || s.url || `https://${s.name}.netlify.app`,
        adminUrl: s.admin_url || `https://app.netlify.com/sites/${s.name}`,
      })),
    });
  }

  if (pathname === '/api/deploy/netlify/deploy' && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const nf = await getNamedSession<NetlifySessionPayload>(request, NETLIFY_COOKIE_NAME, env);
    if (!nf?.accessToken) return jsonResponse({ error: 'Connect your Netlify account first.' }, 401);
    const body = await readJsonBody(request);
    const mode = body.mode === 'new' ? 'new' : 'existing';
    const rawSiteId = typeof body.siteId === 'string' ? body.siteId.trim() : '';
    const rawSiteName = typeof body.siteName === 'string' ? body.siteName.trim().toLowerCase() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : 'Website Build';
    const htmlCode = typeof body.htmlCode === 'string' ? body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof body.cssCode === 'string' ? body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof body.jsCode === 'string' ? body.jsCode.slice(0, 100000) : '';

    try {
      const files = buildStaticDeployFilesEdge({
        htmlCode,
        cssCode,
        jsCode,
        rawFiles: body.files,
        customDomain: body.customDomain,
        includeHostingHeaders: true,
      });

      let targetSiteId = rawSiteId;
      let targetSiteName = rawSiteName;
      let siteUrl = '';
      let adminUrl = '';
      if (mode === 'new') {
        const createSiteRes = await fetch('https://api.netlify.com/api/v1/sites', {
          method: 'POST',
          headers: { Authorization: `Bearer ${nf.accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(rawSiteName ? { name: rawSiteName } : {}),
        });
        if (!createSiteRes.ok) {
          const errJson = (await createSiteRes.json().catch(() => ({}))) as { message?: string };
          throw new Error(errJson.message || 'Could not create Netlify site.');
        }
        const created = (await createSiteRes.json()) as { id: string; name: string; ssl_url?: string; url?: string; admin_url?: string };
        targetSiteId = created.id;
        targetSiteName = created.name;
        siteUrl = created.ssl_url || created.url || `https://${created.name}.netlify.app`;
        adminUrl = created.admin_url || `https://app.netlify.com/sites/${created.name}`;
      } else if (!targetSiteId) {
        return jsonResponse({ error: 'Select a valid Netlify site.' }, 400);
      }

      const fileMap: Record<string, { path: string; bytes: Uint8Array }> = {};
      const manifest: Record<string, string> = {};
      for (const f of files) {
        const sha1 = await sha1Hex(f.bytes);
        const deployPath = `/${f.path}`;
        manifest[deployPath] = sha1;
        fileMap[sha1] = { path: deployPath, bytes: f.bytes };
      }

      const deployCreateRes = await fetch(
        `https://api.netlify.com/api/v1/sites/${encodeURIComponent(targetSiteId)}/deploys`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${nf.accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: `Lostatom: ${title}`.slice(0, 120), files: manifest }),
        },
      );
      if (!deployCreateRes.ok) throw new Error('Netlify rejected the deploy manifest.');
      const deployData = (await deployCreateRes.json()) as {
        id: string;
        name?: string;
        required?: string[];
        ssl_url?: string;
        url?: string;
        deploy_ssl_url?: string;
        deploy_url?: string;
        admin_url?: string;
      };
      for (const hash of Array.isArray(deployData.required) ? deployData.required : []) {
        const entry = fileMap[hash];
        if (!entry) continue;
        const encodedSegments = entry.path.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
        const uploadRes = await fetch(
          `https://api.netlify.com/api/v1/deploys/${encodeURIComponent(deployData.id)}/files/${encodedSegments}`,
          {
            method: 'PUT',
            headers: { Authorization: `Bearer ${nf.accessToken}`, 'Content-Type': 'application/octet-stream' },
            body: entry.bytes as unknown as BodyInit,
          },
        );
        if (!uploadRes.ok) throw new Error(`Failed uploading ${entry.path} to Netlify.`);
      }

      const finalLiveUrl =
        deployData.ssl_url ||
        deployData.url ||
        siteUrl ||
        `https://${targetSiteName || deployData.name || targetSiteId}.netlify.app`;

      return jsonResponse({
        provider: 'netlify',
        liveUrl: finalLiveUrl,
        deployUrl: deployData.deploy_ssl_url || deployData.deploy_url || finalLiveUrl,
        dashboardUrl:
          deployData.admin_url ||
          adminUrl ||
          `https://app.netlify.com/sites/${deployData.name || targetSiteName}/deploys/${deployData.id}`,
        targetName: deployData.name || targetSiteName || targetSiteId,
        deployedFiles: files.map((f) => f.path),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Netlify deployment failed.';
      return jsonResponse({ error: msg }, msg === 'CLIENT_BUNDLE_REQUIRED' ? 422 : 400);
    }
  }

  // --- Cloudflare Pages ---
  if (pathname === '/api/deploy/cloudflare/connect' && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const body = await readJsonBody(request);
    const accountId = typeof body.accountId === 'string' ? body.accountId.trim().toLowerCase() : '';
    const apiToken = typeof body.apiToken === 'string' ? body.apiToken.trim() : '';
    if (!/^[a-f0-9]{32}$/.test(accountId)) {
      return jsonResponse({ error: 'Cloudflare Account ID must be a 32-character hexadecimal ID.' }, 400);
    }
    if (!apiToken || apiToken.length < 16 || apiToken.length > 512) {
      return jsonResponse({ error: 'Enter a valid Cloudflare API Token with Pages Edit permissions.' }, 400);
    }
    const checkRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects?per_page=1`,
      { headers: { Authorization: `Bearer ${apiToken}` } },
    );
    if (!checkRes.ok) {
      return jsonResponse({ error: 'Cloudflare rejected that Account ID or API Token.' }, 401);
    }
    let accountLabel = `Account ${accountId.slice(0, 8)}...`;
    const accRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}`, {
      headers: { Authorization: `Bearer ${apiToken}` },
    }).catch(() => null);
    if (accRes && accRes.ok) {
      const accJson = (await accRes.json().catch(() => ({}))) as { result?: { name?: string } };
      if (accJson.result?.name) accountLabel = accJson.result.name;
    }
    const encrypted = await encryptObject<CloudflareSessionPayload>(
      { accountId, apiToken, accountLabel, issuedAt: Date.now() },
      env,
    );
    return jsonResponse(
      { connected: true, accountLabel },
      200,
      { 'Set-Cookie': buildSetCookie(CF_COOKIE_NAME, encrypted, 60 * 60 * 24 * 7, request.url) },
    );
  }

  if (pathname === '/api/deploy/cloudflare/projects' && method === 'GET') {
    const cf = await getNamedSession<CloudflareSessionPayload>(request, CF_COOKIE_NAME, env);
    if (!cf?.accountId || !cf?.apiToken) return jsonResponse({ error: 'Connect Cloudflare Pages first.' }, 401);
    const listRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/pages/projects?per_page=25`,
      { headers: { Authorization: `Bearer ${cf.apiToken}` } },
    );
    if (!listRes.ok) return jsonResponse({ error: 'Unable to load Cloudflare Pages projects.' }, listRes.status);
    const listJson = (await listRes.json()) as { result?: Array<{ name: string; subdomain?: string }> };
    return jsonResponse({
      projects: (listJson.result || []).map((p) => {
        const sub = p.subdomain || `${p.name}.pages.dev`;
        return { name: p.name, subdomain: sub, url: sub.startsWith('http') ? sub : `https://${sub}` };
      }),
    });
  }

  if (pathname === '/api/deploy/cloudflare/deploy' && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const cf = await getNamedSession<CloudflareSessionPayload>(request, CF_COOKIE_NAME, env);
    if (!cf?.accountId || !cf?.apiToken) return jsonResponse({ error: 'Connect your Cloudflare Pages account first.' }, 401);
    const body = await readJsonBody(request);
    const projectName = typeof body.projectName === 'string' ? body.projectName.trim().toLowerCase() : '';
    const htmlCode = typeof body.htmlCode === 'string' ? body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof body.cssCode === 'string' ? body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof body.jsCode === 'string' ? body.jsCode.slice(0, 100000) : '';

    if (!/^[a-z0-9][a-z0-9-]{0,56}[a-z0-9]?$/.test(projectName)) {
      return jsonResponse({ error: 'Cloudflare Pages project name must use lowercase letters, numbers, and hyphens.' }, 400);
    }

    try {
      const files = buildStaticDeployFilesEdge({
        htmlCode,
        cssCode,
        jsCode,
        rawFiles: body.files,
        customDomain: body.customDomain,
        includeHostingHeaders: true,
      });

      const projRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/pages/projects/${encodeURIComponent(projectName)}`,
        { headers: { Authorization: `Bearer ${cf.apiToken}` } },
      );
      let projectSubdomain = `${projectName}.pages.dev`;
      if (projRes.status === 404) {
        const createProjRes = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/pages/projects`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${cf.apiToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: projectName, production_branch: 'main' }),
          },
        );
        const createJson = (await createProjRes.json().catch(() => ({}))) as {
          success?: boolean;
          errors?: Array<{ message?: string }>;
          result?: { subdomain?: string };
        };
        if (!createProjRes.ok || createJson.success === false) {
          throw new Error(createJson.errors?.[0]?.message || 'Could not create Cloudflare Pages project.');
        }
        if (createJson.result?.subdomain) projectSubdomain = createJson.result.subdomain;
      } else if (projRes.ok) {
        const projJson = (await projRes.json().catch(() => ({}))) as { result?: { subdomain?: string } };
        if (projJson.result?.subdomain) projectSubdomain = projJson.result.subdomain;
      } else {
        throw new Error('Unable to access Cloudflare Pages project.');
      }

      const preparedAssets = files.map((file) => {
        const base64Value = bytesToBase64(file.bytes);
        const lastDot = file.path.lastIndexOf('.');
        const lastSlash = file.path.lastIndexOf('/');
        const ext = lastDot > lastSlash ? file.path.slice(lastDot + 1) : '';
        const hashInput = textEncoder.encode(base64Value + ext);
        const key = bytesToHex(blake3(hashInput)).slice(0, 32);
        return {
          deployPath: `/${file.path}`,
          key,
          base64Value,
          contentType: file.contentType || getContentTypeForFile(file.path),
        };
      });

      const allHashes = preparedAssets.map((a) => a.key);
      const manifest: Record<string, string> = {};
      for (const a of preparedAssets) manifest[a.deployPath] = a.key;

      const jwtRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/pages/projects/${encodeURIComponent(projectName)}/upload-token`,
        { headers: { Authorization: `Bearer ${cf.apiToken}` } },
      );
      const jwtJson = (await jwtRes.json().catch(() => ({}))) as { result?: { jwt?: string }; errors?: Array<{ message?: string }> };
      const uploadJwt = jwtJson.result?.jwt;
      if (!jwtRes.ok || !uploadJwt) {
        throw new Error(jwtJson.errors?.[0]?.message || 'Could not obtain Cloudflare upload token.');
      }

      const checkRes = await fetch('https://api.cloudflare.com/client/v4/pages/assets/check-missing', {
        method: 'POST',
        headers: { Authorization: `Bearer ${uploadJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ hashes: allHashes }),
      });
      const checkJson = (await checkRes.json().catch(() => ({}))) as { result?: string[] };
      const missingHashes = new Set(Array.isArray(checkJson.result) ? checkJson.result : allHashes);

      const assetsToUpload = preparedAssets.filter((a) => missingHashes.has(a.key));
      if (assetsToUpload.length > 0) {
        const upRes = await fetch('https://api.cloudflare.com/client/v4/pages/assets/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${uploadJwt}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(
            assetsToUpload.map((a) => ({
              key: a.key,
              value: a.base64Value,
              metadata: { contentType: a.contentType },
              base64: true,
            })),
          ),
        });
        if (!upRes.ok) throw new Error('Failed uploading assets to Cloudflare Pages.');
      }

      await fetch('https://api.cloudflare.com/client/v4/pages/assets/upsert-hashes', {
        method: 'POST',
        headers: { Authorization: `Bearer ${uploadJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ hashes: allHashes }),
      });

      const formData = new FormData();
      formData.append('manifest', JSON.stringify(manifest));
      formData.append('branch', 'main');

      const deployRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/pages/projects/${encodeURIComponent(projectName)}/deployments`,
        { method: 'POST', headers: { Authorization: `Bearer ${cf.apiToken}` }, body: formData },
      );
      const deployJson = (await deployRes.json().catch(() => ({}))) as {
        success?: boolean;
        errors?: Array<{ message?: string }>;
        result?: { url?: string };
      };
      if (!deployRes.ok || deployJson.success === false || !deployJson.result) {
        throw new Error(deployJson.errors?.[0]?.message || 'Failed to publish Cloudflare Pages deployment.');
      }

      const liveUrl = projectSubdomain.startsWith('http') ? projectSubdomain : `https://${projectSubdomain}`;
      return jsonResponse({
        provider: 'cloudflare',
        liveUrl,
        deployUrl: deployJson.result.url || liveUrl,
        dashboardUrl: `https://dash.cloudflare.com/${cf.accountId}/pages/view/${encodeURIComponent(projectName)}`,
        targetName: projectName,
        deployedFiles: files.map((f) => f.path),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloudflare Pages deployment failed.';
      return jsonResponse({ error: msg }, msg === 'CLIENT_BUNDLE_REQUIRED' ? 422 : 400);
    }
  }

  // --- Vercel ---
  if (pathname === '/api/deploy/vercel/token' && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const body = await readJsonBody(request);
    const token = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
    if (!token || token.length < 16 || token.length > 512) {
      return jsonResponse({ error: 'Enter a valid Vercel Access Token.' }, 400);
    }
    const userRes = await fetch('https://api.vercel.com/v2/user', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!userRes.ok) return jsonResponse({ error: 'Vercel rejected that Access Token.' }, 401);
    const vcJson = (await userRes.json()) as { user?: { username?: string; name?: string; email?: string } };
    const username = vcJson.user?.username || vcJson.user?.name || 'Vercel User';
    const encrypted = await encryptObject<VercelSessionPayload>(
      { accessToken: token, username, email: vcJson.user?.email || '', issuedAt: Date.now() },
      env,
    );
    return jsonResponse(
      { connected: true, username },
      200,
      { 'Set-Cookie': buildSetCookie(VERCEL_COOKIE_NAME, encrypted, 60 * 60 * 24 * 7, request.url) },
    );
  }

  if (pathname === '/api/deploy/vercel/projects' && method === 'GET') {
    const vc = await getNamedSession<VercelSessionPayload>(request, VERCEL_COOKIE_NAME, env);
    if (!vc?.accessToken) return jsonResponse({ error: 'Connect Vercel first.' }, 401);
    const listRes = await fetch('https://api.vercel.com/v9/projects?limit=25', {
      headers: { Authorization: `Bearer ${vc.accessToken}` },
    });
    if (!listRes.ok) return jsonResponse({ error: 'Unable to load Vercel projects.' }, listRes.status);
    const listJson = (await listRes.json()) as {
      projects?: Array<{ id: string; name: string; targets?: { production?: { url?: string } } }>;
    };
    return jsonResponse({
      projects: (listJson.projects || []).map((p) => {
        const rawUrl = p.targets?.production?.url;
        const url = rawUrl
          ? rawUrl.startsWith('http')
            ? rawUrl
            : `https://${rawUrl}`
          : `https://${p.name}.vercel.app`;
        return { id: p.id, name: p.name, url };
      }),
    });
  }

  if (pathname === '/api/deploy/vercel/deploy' && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const vc = await getNamedSession<VercelSessionPayload>(request, VERCEL_COOKIE_NAME, env);
    if (!vc?.accessToken) return jsonResponse({ error: 'Connect your Vercel account first.' }, 401);
    const body = await readJsonBody(request);
    const projectName = typeof body.projectName === 'string' ? body.projectName.trim().toLowerCase() : '';
    const htmlCode = typeof body.htmlCode === 'string' ? body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof body.cssCode === 'string' ? body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof body.jsCode === 'string' ? body.jsCode.slice(0, 100000) : '';

    try {
      const allFiles = buildStaticDeployFilesEdge({
        htmlCode,
        cssCode,
        jsCode,
        rawFiles: body.files,
        customDomain: body.customDomain,
        includeVercelConfig: true,
      });

      const deployRes = await fetch('https://api.vercel.com/v13/deployments', {
        method: 'POST',
        headers: { Authorization: `Bearer ${vc.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: projectName,
          target: 'production',
          projectSettings: { framework: null, outputDirectory: '.' },
          files: allFiles.map((f) => ({
            file: f.path,
            data: bytesToBase64(f.bytes),
            encoding: 'base64',
          })),
        }),
      });
      const deployJson = (await deployRes.json().catch(() => ({}))) as {
        url?: string;
        alias?: string[];
        inspectorUrl?: string;
        error?: { message?: string };
      };
      if (!deployRes.ok || !deployJson.url) {
        throw new Error(deployJson.error?.message || 'Vercel rejected the deployment.');
      }
      const primaryDomain = deployJson.alias?.[0] || deployJson.url;
      const liveUrl = primaryDomain.startsWith('http') ? primaryDomain : `https://${primaryDomain}`;
      return jsonResponse({
        provider: 'vercel',
        liveUrl,
        deployUrl: deployJson.url.startsWith('http') ? deployJson.url : `https://${deployJson.url}`,
        dashboardUrl:
          deployJson.inspectorUrl || `https://vercel.com/${encodeURIComponent(vc.username)}/${encodeURIComponent(projectName)}`,
        targetName: projectName,
        deployedFiles: allFiles.map((f) => f.path),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Vercel deployment failed.';
      return jsonResponse({ error: msg }, msg === 'CLIENT_BUNDLE_REQUIRED' ? 422 : 400);
    }
  }

  // --- Firebase Hosting ---
  if (pathname === '/api/deploy/firebase/connect' && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const body = await readJsonBody(request);
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
    const hintEmail = typeof body.email === 'string' ? body.email.trim().slice(0, 120) : '';
    if (!accessToken || accessToken.length < 20) {
      return jsonResponse({ error: 'Valid Google OAuth access token for Firebase Hosting is required.' }, 400);
    }
    const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    let verifiedEmail = hintEmail;
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { email?: string };
      if (info.email) verifiedEmail = info.email;
    } else {
      const fbCheck = await fetch('https://firebase.googleapis.com/v1beta1/projects?pageSize=1', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!fbCheck.ok) {
        return jsonResponse({ error: 'Google rejected that Firebase Hosting access token.' }, 401);
      }
    }
    const encrypted = await encryptObject<FirebaseSessionPayload>(
      { accessToken, email: verifiedEmail || 'Connected Google Account', issuedAt: Date.now() },
      env,
    );
    return jsonResponse(
      { connected: true, email: verifiedEmail || 'Connected Google Account' },
      200,
      { 'Set-Cookie': buildSetCookie(FB_COOKIE_NAME, encrypted, 60 * 55, request.url) },
    );
  }

  if (pathname === '/api/deploy/firebase/sites' && method === 'GET') {
    const fb = await getNamedSession<FirebaseSessionPayload>(request, FB_COOKIE_NAME, env);
    if (!fb?.accessToken) return jsonResponse({ error: 'Connect Firebase Hosting first.' }, 401);
    const projRes = await fetch('https://firebase.googleapis.com/v1beta1/projects?pageSize=12', {
      headers: { Authorization: `Bearer ${fb.accessToken}` },
    });
    if (!projRes.ok) return jsonResponse({ sites: [] });
    const projJson = (await projRes.json()) as { results?: Array<{ projectId?: string }> };
    const projectIds = (projJson.results || []).map((p) => p.projectId).filter((x): x is string => Boolean(x)).slice(0, 8);
    const sites: Array<{ siteId: string; projectId: string; defaultUrl: string; type?: string }> = [];
    await Promise.all(
      projectIds.map(async (projectId) => {
        const siteRes = await fetch(
          `https://firebasehosting.googleapis.com/v1beta1/projects/${encodeURIComponent(projectId)}/sites`,
          { headers: { Authorization: `Bearer ${fb.accessToken}` } },
        ).catch(() => null);
        if (!siteRes || !siteRes.ok) return;
        const siteJson = (await siteRes.json().catch(() => ({}))) as {
          sites?: Array<{ name?: string; defaultUrl?: string; type?: string }>;
        };
        for (const s of siteJson.sites || []) {
          const siteId = s.name?.split('/').pop();
          if (siteId) {
            sites.push({
              siteId,
              projectId,
              defaultUrl: s.defaultUrl || `https://${siteId}.web.app`,
              type: s.type,
            });
          }
        }
      }),
    );
    return jsonResponse({ sites });
  }

  if (pathname === '/api/deploy/firebase/deploy' && method === 'POST') {
    if (!validateMutationOrigin(request)) return jsonResponse({ error: 'Invalid request origin.' }, 403);
    const fb = await getNamedSession<FirebaseSessionPayload>(request, FB_COOKIE_NAME, env);
    if (!fb?.accessToken) return jsonResponse({ error: 'Connect Firebase Hosting first.' }, 401);
    const body = await readJsonBody(request);
    const siteId = typeof body.siteId === 'string' ? body.siteId.trim().toLowerCase() : '';
    const htmlCode = typeof body.htmlCode === 'string' ? body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof body.cssCode === 'string' ? body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof body.jsCode === 'string' ? body.jsCode.slice(0, 100000) : '';

    try {
      const files = buildStaticDeployFilesEdge({
        htmlCode,
        cssCode,
        jsCode,
        rawFiles: body.files,
        customDomain: body.customDomain,
      });

      const fbHeaders = { Authorization: `Bearer ${fb.accessToken}`, 'Content-Type': 'application/json' };
      const createVerRes = await fetch(
        `https://firebasehosting.googleapis.com/v1beta1/sites/${encodeURIComponent(siteId)}/versions`,
        {
          method: 'POST',
          headers: fbHeaders,
          body: JSON.stringify({ config: { cleanUrls: true } }),
        },
      );
      const verJson = (await createVerRes.json().catch(() => ({}))) as { name?: string; error?: { message?: string } };
      if (!createVerRes.ok || !verJson.name) {
        throw new Error(verJson.error?.message || `Could not create Firebase Hosting version on "${siteId}".`);
      }

      const populateMap: Record<string, string> = {};
      const hashToGzip: Record<string, Uint8Array> = {};
      for (const file of files) {
        const gz = await gzipBytes(file.bytes);
        const hash = await sha256Hex(gz);
        populateMap[`/${file.path}`] = hash;
        hashToGzip[hash] = gz;
      }

      const popRes = await fetch(`https://firebasehosting.googleapis.com/v1beta1/${verJson.name}:populateFiles`, {
        method: 'POST',
        headers: fbHeaders,
        body: JSON.stringify({ files: populateMap }),
      });
      const popJson = (await popRes.json().catch(() => ({}))) as { uploadRequiredHashes?: string[]; uploadUrl?: string };
      if (!popRes.ok) throw new Error('Failed registering files with Firebase Hosting.');

      if (Array.isArray(popJson.uploadRequiredHashes) && popJson.uploadUrl) {
        const baseUploadUrl = popJson.uploadUrl.replace(/\/+$/, '');
        for (const hash of popJson.uploadRequiredHashes) {
          const gzBody = hashToGzip[hash];
          if (!gzBody) continue;
          const upRes = await fetch(`${baseUploadUrl}/${encodeURIComponent(hash)}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${fb.accessToken}`, 'Content-Type': 'application/octet-stream' },
            body: gzBody as unknown as BodyInit,
          });
          if (!upRes.ok) throw new Error('Failed uploading static asset to Firebase Hosting.');
        }
      }

      await fetch(`https://firebasehosting.googleapis.com/v1beta1/${verJson.name}?updateMask=status`, {
        method: 'PATCH',
        headers: fbHeaders,
        body: JSON.stringify({ status: 'FINALIZED' }),
      });

      const releaseRes = await fetch(
        `https://firebasehosting.googleapis.com/v1beta1/sites/${encodeURIComponent(siteId)}/channels/live/releases?versionName=${encodeURIComponent(verJson.name)}`,
        { method: 'POST', headers: fbHeaders, body: JSON.stringify({ message: 'Deployed from Lostatom' }) },
      );
      if (!releaseRes.ok) throw new Error('Failed releasing version to Firebase Hosting.');

      const liveUrl = `https://${siteId}.web.app`;
      return jsonResponse({
        provider: 'firebase',
        liveUrl,
        deployUrl: liveUrl,
        dashboardUrl: `https://console.firebase.google.com/project/${encodeURIComponent(siteId)}/hosting/sites/${encodeURIComponent(siteId)}`,
        targetName: siteId,
        deployedFiles: files.map((f) => f.path),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Firebase Hosting deployment failed.';
      return jsonResponse({ error: msg }, msg === 'CLIENT_BUNDLE_REQUIRED' ? 422 : 400);
    }
  }

  if (pathname.startsWith('/api/deploy/hostinger/')) {
    return jsonResponse(
      { error: 'Direct FTP upload requires the Node.js server runtime. Download the Hostinger ZIP instead.' },
      501,
    );
  }

  return jsonResponse({ error: `API route not found: ${pathname}` }, 404);
}

export async function handleAuthEdgeRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';

  if (pathname === '/auth/github/callback') {
    if (!code || !state || !(await verifySignedState(state, env))) {
      return htmlResponse('<p style="font-family:sans-serif;padding:24px">GitHub sign-in expired. Please close and try again.</p>', 400);
    }
    const clientId = (env.GITHUB_CLIENT_ID || '').trim();
    const clientSecret = (env.GITHUB_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return htmlResponse('GitHub OAuth credentials missing.', 500);
    }
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: `${getAppBaseUrl(request, env)}/auth/github/callback`,
      }),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return htmlResponse('<p style="font-family:sans-serif;padding:24px">GitHub authorization failed.</p>', 400);
    }
    const userRes = await githubFetch('/user', tokenJson.access_token);
    if (!userRes.ok) return htmlResponse('Failed to fetch GitHub profile.', 502);
    const ghUser = (await userRes.json()) as { login: string; name: string | null; avatar_url: string; html_url: string };
    const encrypted = await encryptObject<GitHubSessionPayload>(
      {
        accessToken: tokenJson.access_token,
        login: ghUser.login,
        name: ghUser.name || ghUser.login,
        avatarUrl: ghUser.avatar_url,
        profileUrl: ghUser.html_url,
        issuedAt: Date.now(),
      },
      env,
    );
    return htmlResponse(
      `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:32px;text-align:center;"><p>GitHub connected. Returning to Lostatom...</p><script>if(window.opener){window.opener.postMessage({type:'GITHUB_OAUTH_SUCCESS'},'*');window.close();}else{window.location.href='/';}</script></body></html>`,
      200,
      { 'Set-Cookie': buildSetCookie(COOKIE_NAME, encrypted, 60 * 60 * 24 * 7, request.url) },
    );
  }

  if (pathname === '/auth/netlify/callback') {
    if (!code || !state || !(await verifySignedState(state, env))) {
      return htmlResponse('<p style="font-family:sans-serif;padding:24px">Netlify sign-in expired. Please close and try again.</p>', 400);
    }
    const clientId = (env.NETLIFY_CLIENT_ID || '').trim();
    const clientSecret = (env.NETLIFY_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) return htmlResponse('Netlify OAuth credentials missing.', 500);
    const tokenRes = await fetch('https://api.netlify.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${getAppBaseUrl(request, env)}/auth/netlify/callback`,
      }).toString(),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenRes.ok || !tokenJson.access_token) return htmlResponse('Unable to complete Netlify authorization.', 400);
    const userRes = await fetch('https://api.netlify.com/api/v1/user', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!userRes.ok) return htmlResponse('Failed to verify Netlify profile.', 502);
    const nfUser = (await userRes.json()) as { full_name?: string; email?: string; avatar_url?: string };
    const encrypted = await encryptObject<NetlifySessionPayload>(
      {
        accessToken: tokenJson.access_token,
        name: nfUser.full_name || nfUser.email || 'Netlify User',
        email: nfUser.email || '',
        avatarUrl: nfUser.avatar_url || '',
        issuedAt: Date.now(),
      },
      env,
    );
    return htmlResponse(
      `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:32px;text-align:center;"><p>Netlify connected. Returning to Lostatom...</p><script>if(window.opener){window.opener.postMessage({type:'NETLIFY_OAUTH_SUCCESS'},'*');window.close();}else{window.location.href='/';}</script></body></html>`,
      200,
      { 'Set-Cookie': buildSetCookie(NETLIFY_COOKIE_NAME, encrypted, 60 * 60 * 24 * 7, request.url) },
    );
  }

  return htmlResponse('Unknown authentication route.', 404);
}
