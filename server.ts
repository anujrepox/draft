import 'dotenv/config';
import express from 'express';
import http from 'http';
import crypto from 'crypto';
import dns from 'dns';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { Readable } from 'stream';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { Client as FtpClient } from 'basic-ftp';
import { blake3 } from '@noble/hashes/blake3.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { build as esbuildBuild } from 'esbuild';
import JSZip from 'jszip';
import {
  buildTailwindCdnTag,
  bundleWorkspaceForPreview,
  detectTailwindDarkMode,
  renderSafeMarkdownToHtml,
  warmUpServerBundler,
  type TailwindDarkModeStrategy,
} from './serverPreviewBundler.ts';
import {
  collectWorkspaceSyncChanges,
  executeTerminalCommandStep,
  formatVirtualCwd,
  getOrCreateTerminalWorkspace,
  listWorkspaceFolders,
  parseCommandLine,
  resetTerminalWorkspace,
  snapshotTextFiles,
  syncIncomingFilesToWorkspace,
  type WorkspaceSyncFileInput,
} from './serverTerminal.ts';
import { AuditHttpError, runWorkspaceAiAudit, runWorkspacePreScan } from './serverAudit.ts';
import { registerOtpRoutes } from './serverOtp.ts';
import {
  getRealPreviewStatus,
  getRealPreviewWorkspaceInfo,
  proxyToRealDevServer,
  resolveRealStaticFile,
  startRealPreviewBuild,
  stopRealPreview,
  type RealPreviewFileInput,
  type RealPreviewMode,
} from './serverRealPreview.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const COOKIE_NAME = 'draftline_gh_session';
const NETLIFY_COOKIE_NAME = 'draftline_nf_session';
const VERCEL_COOKIE_NAME = 'draftline_vc_session';
const CF_COOKIE_NAME = 'draftline_cf_session';
const FB_COOKIE_NAME = 'draftline_fb_session';
const HOSTINGER_COOKIE_NAME = 'draftline_hg_session';

// Server-side symmetric key for encrypting GitHub access tokens inside HttpOnly cookies
// and signing OAuth CSRF state tokens.
const HAS_PERSISTENT_SESSION_SECRET = Boolean(
  process.env.SESSION_SECRET ||
    process.env.GITHUB_CLIENT_SECRET ||
    process.env.CLIENT_SECRET,
);
if (!HAS_PERSISTENT_SESSION_SECRET) {
  console.warn(
    '[security] SESSION_SECRET is not set — saved GitHub and deploy sessions will reset when the server restarts. Set SESSION_SECRET in Secrets to persist sessions.',
  );
}
const SESSION_KEY = crypto
  .createHash('sha256')
  .update(
    process.env.SESSION_SECRET ||
      process.env.GITHUB_CLIENT_SECRET ||
      process.env.CLIENT_SECRET ||
      crypto.randomBytes(32).toString('hex'),
  )
  .digest();

const oauthHandoffs = new Map<string, { encryptedSession: string; user: { login: string; name: string; avatarUrl: string; profileUrl: string }; expiresAt: number }>();

// Bounded server-side LRU cache for repeat GitHub syncs of unchanged assets across sessions
const MAX_GITHUB_ASSET_CACHE_ENTRIES = 160;
const MAX_GITHUB_ASSET_CACHE_BYTES = 60 * 1024 * 1024;
const githubAssetCache = new Map<
  string,
  { content: string; encoding: 'utf-8' | 'base64'; byteSize: number }
>();
let githubAssetCacheTotalBytes = 0;

function setGitHubAssetCacheEntry(
  key: string,
  content: string,
  encoding: 'utf-8' | 'base64',
): void {
  const byteSize = Buffer.byteLength(content, 'utf8');
  if (byteSize < 2048 || byteSize > 8 * 1024 * 1024) return;
  const prev = githubAssetCache.get(key);
  if (prev) {
    githubAssetCacheTotalBytes -= prev.byteSize;
    githubAssetCache.delete(key);
  }
  githubAssetCache.set(key, { content, encoding, byteSize });
  githubAssetCacheTotalBytes += byteSize;
  while (
    githubAssetCache.size > MAX_GITHUB_ASSET_CACHE_ENTRIES ||
    githubAssetCacheTotalBytes > MAX_GITHUB_ASSET_CACHE_BYTES
  ) {
    const oldestKey = githubAssetCache.keys().next().value;
    if (!oldestKey) break;
    const evicted = githubAssetCache.get(oldestKey);
    if (evicted) githubAssetCacheTotalBytes -= evicted.byteSize;
    githubAssetCache.delete(oldestKey);
  }
}

function getGitHubAssetCacheEntry(
  key: string,
): { content: string; encoding: 'utf-8' | 'base64' } | undefined {
  const hit = githubAssetCache.get(key);
  if (!hit) return undefined;
  githubAssetCache.delete(key);
  githubAssetCache.set(key, hit);
  return { content: hit.content, encoding: hit.encoding };
}

interface GitHubSessionPayload {
  accessToken: string;
  login: string;
  name: string;
  avatarUrl: string;
  profileUrl: string;
  issuedAt: number;
  tokenType?: 'classic' | 'fine_grained' | 'oauth';
  scopes?: string[];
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

interface HostingerSessionPayload {
  host: string;
  port: number;
  username: string;
  password: string;
  remoteDir: string;
  siteUrl: string;
  issuedAt: number;
}

function getAppBaseUrl(): string {
  const raw = (process.env.APP_URL || '').trim();
  if (raw && raw !== 'MY_APP_URL' && /^https?:\/\//i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }
  return `http://localhost:${PORT}`;
}

function getRedirectUri(): string {
  return `${getAppBaseUrl()}/auth/github/callback`;
}

function getNetlifyRedirectUri(): string {
  return `${getAppBaseUrl()}/auth/netlify/callback`;
}

function getGitHubClientId(): string {
  return (process.env.GITHUB_CLIENT_ID || process.env.CLIENT_ID || '').trim();
}

function getGitHubClientSecret(): string {
  return (process.env.GITHUB_CLIENT_SECRET || process.env.CLIENT_SECRET || '').trim();
}

function isOAuthConfigured(): boolean {
  return Boolean(getGitHubClientId() && getGitHubClientSecret());
}

function isNetlifyOAuthConfigured(): boolean {
  const id = (process.env.NETLIFY_CLIENT_ID || '').trim();
  const secret = (process.env.NETLIFY_CLIENT_SECRET || '').trim();
  return Boolean(id && secret);
}

function createSignedState(): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  const ts = Date.now().toString(36);
  const payload = `${nonce}.${ts}`;
  const sig = crypto
    .createHmac('sha256', SESSION_KEY)
    .update(payload)
    .digest('hex');
  return `${payload}.${sig}`;
}

function verifySignedState(state: string): boolean {
  const parts = state.split('.');
  if (parts.length !== 3) return false;
  const [nonce, ts, sig] = parts;
  if (!nonce || !ts || !sig) return false;
  const payload = `${nonce}.${ts}`;
  const expected = crypto
    .createHmac('sha256', SESSION_KEY)
    .update(payload)
    .digest('hex');
  if (sig.length !== expected.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return false;
  }
  const issuedMs = parseInt(ts, 36);
  if (Number.isNaN(issuedMs) || Date.now() - issuedMs > 15 * 60 * 1000) {
    return false;
  }
  return true;
}

function encryptObject<T extends object>(data: T): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', SESSION_KEY, iv);
  const json = JSON.stringify(data);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptObject<T>(cookieValue: string): T | null {
  try {
    const parts = cookieValue.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, encB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const encrypted = Buffer.from(encB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', SESSION_KEY, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

function encryptSession(data: GitHubSessionPayload): string {
  return encryptObject(data);
}

function decryptSession(cookieValue: string): GitHubSessionPayload | null {
  const parsed = decryptObject<GitHubSessionPayload>(cookieValue);
  if (!parsed || typeof parsed.accessToken !== 'string' || !parsed.login) {
    return null;
  }
  return parsed;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function getNamedSession<T>(req: express.Request, cookieName: string): T | null {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[cookieName];
  if (!raw) return null;
  return decryptObject<T>(raw);
}

function getSessionFromReq(req: express.Request): GitHubSessionPayload | null {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[COOKIE_NAME];
  if (!raw) return null;
  return decryptSession(raw);
}

function setNamedCookie(
  res: express.Response,
  cookieName: string,
  tokenValue: string,
  maxAgeSeconds: number,
): void {
  const encoded = encodeURIComponent(tokenValue);
  res.setHeader(
    'Set-Cookie',
    `${cookieName}=${encoded}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

function setSessionCookie(res: express.Response, tokenValue: string, maxAgeSeconds: number): void {
  setNamedCookie(res, COOKIE_NAME, tokenValue, maxAgeSeconds);
}

function getContentTypeForFile(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html; charset=utf-8';
  if (lower.endsWith('.css')) return 'text/css; charset=utf-8';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (lower.endsWith('.json') || lower.endsWith('.webmanifest')) return 'application/json; charset=utf-8';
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
  if (lower.endsWith('.otf')) return 'font/otf';
  if (lower.endsWith('.eot')) return 'application/vnd.ms-fontobject';
  if (lower.endsWith('.glb')) return 'model/gltf-binary';
  if (lower.endsWith('.gltf')) return 'model/gltf+json; charset=utf-8';
  if (lower.endsWith('.bin') || lower.endsWith('.fbx') || lower.endsWith('.hdr') || lower.endsWith('.exr') || lower.endsWith('.basis')) {
    return 'application/octet-stream';
  }
  if (lower.endsWith('.stl')) return 'model/stl';
  if (lower.endsWith('.usdz')) return 'model/vnd.usdz+zip';
  if (lower.endsWith('.ktx2')) return 'image/ktx2';
  if (lower.endsWith('.wasm')) return 'application/wasm';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.xml')) return 'application/xml; charset=utf-8';
  return 'text/plain; charset=utf-8';
}

function isPrivateIpAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function assertSafePublicFtpHost(rawHost: string): Promise<string> {
  const host = rawHost.trim().toLowerCase();
  if (
    !host ||
    host.length > 253 ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    !/^[a-z0-9.-]+$/.test(host)
  ) {
    throw new Error('Enter a valid public Hostinger FTP hostname or public IP address.');
  }

  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) {
      throw new Error('Private or internal IP addresses are not permitted.');
    }
    return host;
  }

  const resolved = await dns.promises.lookup(host, { all: true }).catch(() => []);
  if (resolved.length === 0) {
    throw new Error('Could not resolve that FTP hostname.');
  }
  for (const record of resolved) {
    if (isPrivateIpAddress(record.address)) {
      throw new Error('FTP hostname resolves to a restricted network address.');
    }
  }
  return host;
}

function sanitizeFtpRemoteDir(rawDir: string): string {
  const trimmed = rawDir.trim().replace(/\\/g, '/');
  if (trimmed.includes('..')) {
    throw new Error('Remote folder cannot contain "..".');
  }
  const clean = trimmed
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter((s) => Boolean(s) && s !== '.')
    .join('/');
  return clean || 'public_html';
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
    {
      path: '.htaccess',
      content: `<IfModule mod_rewrite.c>\n  RewriteEngine On\n  RewriteCond %{HTTPS} !=on\n  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]\n</IfModule>\n<IfModule mod_headers.c>\n  Header always set X-Content-Type-Options "nosniff"\n  Header always set Referrer-Policy "strict-origin-when-cross-origin"\n</IfModule>\n`,
    },
  ];
}

interface IncomingDeployFile {
  path: string;
  content: string;
  isBinary?: boolean;
  dataUrl?: string;
  deferredBinary?: boolean;
  deferredText?: boolean;
  stagedBinary?: boolean;
  assetSignature?: string;
}

interface DeployReadyFile {
  path: string;
  buffer: Buffer;
  contentType: string;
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

function needsServerDeployBundle(files: IncomingDeployFile[]): boolean {
  const nonBinary = files.filter((f) => !f.isBinary);
  if (
    nonBinary.some(
      (f) =>
        (/\.(tsx|jsx|vue|svelte|astro|mdx|mts|cts|scss|sass|less)$/i.test(f.path) ||
          (/\.ts$/i.test(f.path) &&
            !/\.d\.ts$/i.test(f.path) &&
            !/(^|\/)(?:vite|tailwind|postcss|vitest|playwright|next|astro|svelte|nuxt|remix|eslint|drizzle|jest|webpack|rollup|babel|tsup)\.config\.ts$/i.test(
              f.path,
            ))),
    )
  ) {
    return true;
  }
  const hasPkgFramework = nonBinary.some(
    (f) =>
      /(^|\/)package\.json$/i.test(f.path) &&
      /"(?:react|react-dom|vue|vite|next|nuxt|astro|gatsby|@remix-run\/react|remix|@sveltejs\/kit|@vitejs\/plugin-react|@vitejs\/plugin-vue|preact|solid-js|svelte|tailwindcss)"\s*:/i.test(
        f.content,
      ),
  );
  if (hasPkgFramework && nonBinary.some((f) => /\.(m?js|jsx?|tsx?|vue|svelte|astro|mdx)$/i.test(f.path))) {
    return true;
  }
  const jsNeedsBundling = nonBinary.some((f) => {
    if (!/\.(m?js|cjs)$/i.test(f.path)) return false;
    return (
      /\b(?:import|export)\b[^;]*\bfrom\s*['"](?!\.\.?\/|\/|https?:)[^'"]+['"]/.test(
        f.content,
      ) ||
      /\bimport\s+(?:[^;]*\bfrom\s*)?['"][^'"]+\.(?:css|scss|less|json|svg|png|jpe?g|webp|avif|gif|glb|gltf|txt|md)['"]/.test(
        f.content,
      ) ||
      /\bimport\s+[^;]*['"]@(?:\/|[^'"]+['"])/.test(f.content) ||
      /\bimport\s*\(\s*['"](?!https?:)[^'"]+(?<!\.m?js)['"]\s*\)/.test(f.content) ||
      /\brequire\s*\(\s*['"]/.test(f.content) ||
      /\b(?:import|export)\b[^;]*\bfrom\s*['"]\.\.?\/[^'"?.]+['"]/.test(f.content) ||
      (/\b(?:return|=>)\s*\(?\s*<[A-Za-z][A-Za-z0-9.]*/.test(f.content) &&
        /(?:export\s+default|function\s+[A-Z]|react)/i.test(f.content))
    );
  });
  if (jsNeedsBundling) return true;

  return nonBinary.some((f) => {
    if (!/\.html?$/i.test(f.path)) return false;
    const matches = f.content.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi);
    for (const m of matches) {
      const attrs = m[1] || '';
      const body = m[2] || '';
      if (/\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs)) {
        if (/\bimport\s+[\s\S]*?\bfrom\s+['"](?!\.\.?\/|\/|https?:)[^'"]+['"]|\bimport\s*\(['"](?!\.\.?\/|\/|https?:)[^'"]+['"]\)/.test(body)) {
          return true;
        }
      }
    }
    return false;
  });
}

function buildProductionHtmlFromBundle(
  rawHtml: string,
  bundle: {
    importMap: Record<string, string>;
    usesTailwind: boolean;
    tailwindDarkMode?: TailwindDarkModeStrategy;
    inlinedEntrySrcs: string[];
    cssCode: string;
  },
  cssAssetPath: string | null,
  jsAssetPath: string | null,
): string {
  let doc =
    rawHtml ||
    '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>Deployed Site</title>\n</head>\n<body>\n  <div id="root"></div>\n</body>\n</html>';

  doc = doc.replace(/<base\b[^>]*>/gi, '');

  if (!/<head\b/i.test(doc)) {
    if (/<html\b[^>]*>/i.test(doc)) {
      doc = doc.replace(/<html\b[^>]*>/i, (m) => `${m}\n<head></head>`);
    } else if (/<body\b[^>]*>/i.test(doc)) {
      doc = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n</head>\n${doc}\n</html>`;
    } else {
      doc = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n</head>\n<body>\n${doc}\n</body>\n</html>`;
    }
  }
  if (!/<body\b/i.test(doc)) {
    doc = doc.replace(/<\/head>/i, '</head>\n<body><div id="root"></div></body>');
  }

  const normalizeScriptRef = (val: string) =>
    val.trim().split('#')[0].split('?')[0].replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();
  const inlinedSrcSet = new Set(bundle.inlinedEntrySrcs.map(normalizeScriptRef));

  doc = doc.replace(/<script\b[^>]*type\s*=\s*["']importmap["'][^>]*>[\s\S]*?<\/script>/gi, '');

  doc = doc.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (full, attrs: string, body: string) => {
    if (/\bsrc\s*=/i.test(attrs)) return full;
    if (/\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs) && /\bimport(?:\s+|\s*\()/.test(body)) {
      return '';
    }
    return full;
  });

  doc = doc.replace(
    /<script\b([^>]*)src\s*=\s*(?:["']([^"']+)["']|([^\s>]+))([^>]*)>[\s\S]*?<\/script>/gi,
    (full, pre: string, qSrc: string | undefined, uSrc: string | undefined, post: string) => {
      const src = (qSrc || uSrc || '').trim();
      if (/^(https?:)?\/\//i.test(src)) return full;
      const attrs = `${pre} ${post}`;
      if (
        /\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs) ||
        /\.(tsx?|jsx|mjs)$/i.test(src) ||
        inlinedSrcSet.has(normalizeScriptRef(src))
      ) {
        return '';
      }
      return full;
    },
  );

  if (cssAssetPath || bundle.usesTailwind) {
    doc = doc.replace(
      /<link\b([^>]*)>/gi,
      (full, attrs: string) => {
        if (!/\brel\s*=\s*(?:["'][^"']*\bstylesheet\b[^"']*["']|stylesheet\b)/i.test(attrs)) {
          return full;
        }
        const hrefMatch =
          attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i) ||
          attrs.match(/\bhref\s*=\s*([^\s/>]+)/i);
        const href = (hrefMatch?.[1] || '').trim();
        if (!href || /^(https?:)?\/\//i.test(href)) return full;
        return '';
      },
    );
  }

  const importMapTag = jsAssetPath
    ? `<script type="importmap">\n${JSON.stringify({ imports: bundle.importMap }, null, 2)}\n</script>`
    : '';
  const tailwindTag =
    bundle.usesTailwind && !/cdn\.tailwindcss\.com/i.test(doc)
      ? buildTailwindCdnTag(bundle.tailwindDarkMode)
      : '';
  const cssTag = cssAssetPath ? `<link rel="stylesheet" href="${cssAssetPath}" />` : '';

  const headInject = [importMapTag, tailwindTag, cssTag].filter(Boolean).join('\n  ');
  if (headInject) {
    const charsetRe = /<meta\b[^>]*\bcharset\s*=\s*[^>]*>/i;
    if (charsetRe.test(doc)) {
      doc = doc.replace(charsetRe, (m) => `${m}\n  ${headInject}`);
    } else {
      doc = doc.replace(/<head\b[^>]*>/i, (m) => `${m}\n  ${headInject}`);
    }
  }

  if (jsAssetPath) {
    const jsTag = `<script type="module" src="${jsAssetPath}"></script>`;
    doc = /<\/body>/i.test(doc)
      ? doc.replace(/<\/body>/i, `  ${jsTag}\n</body>`)
      : `${doc}\n${jsTag}`;
  }

  return doc;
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

async function buildStaticDeployFiles(params: {
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  rawFiles?: unknown;
  stagedAssets?: Map<string, Buffer>;
  customDomain?: unknown;
  includeHostingHeaders?: boolean;
  includeVercelConfig?: boolean;
  includeHtaccess?: boolean;
}): Promise<DeployReadyFile[]> {
  const incomingList: IncomingDeployFile[] = [];
  if (Array.isArray(params.rawFiles)) {
    for (const item of params.rawFiles.slice(0, 300)) {
      if (!item || typeof item.path !== 'string') continue;
      const cleanPath = sanitizeDeployRelativePath(item.path);
      if (!cleanPath || isIgnoredDeployPath(cleanPath)) continue;
      incomingList.push({
        path: cleanPath,
        content: typeof item.content === 'string' ? item.content.slice(0, 1500000) : '',
        isBinary: Boolean(item.isBinary),
        stagedBinary: Boolean(item.stagedBinary),
        dataUrl: typeof item.dataUrl === 'string' ? item.dataUrl.slice(0, 210000000) : undefined,
      });
    }
  }

  let outputFiles: DeployReadyFile[] = [];

  if (incomingList.length > 0 && needsServerDeployBundle(incomingList)) {
    const bundleRes = await bundleWorkspaceForPreview(incomingList);
    if (!bundleRes.ok) {
      const firstErr = bundleRes.errors[0];
      throw new Error(
        firstErr
          ? `Build failed in ${firstErr.file} (line ${firstErr.line}): ${firstErr.text}`
          : 'Unable to compile TypeScript/React workspace for deployment.',
      );
    }

    const htmlSource =
      incomingList.find((f) => !f.isBinary && f.path.toLowerCase() === bundleRes.bundledFromHtml.toLowerCase()) ||
      incomingList.find((f) => !f.isBinary && f.path.toLowerCase() === 'index.html');

    const hasCss = Boolean(bundleRes.cssCode.trim());
    const hasJs = Boolean(bundleRes.jsCode.trim());
    const cssPath = hasCss ? 'assets/app.bundle.css' : null;
    const jsPath = hasJs ? 'assets/app.bundle.js' : null;
    const prodHtml = buildProductionHtmlFromBundle(
      htmlSource?.content || params.htmlCode,
      bundleRes,
      cssPath ? `/${cssPath}` : null,
      jsPath ? `/${jsPath}` : null,
    );

    outputFiles.push({
      path: 'index.html',
      buffer: Buffer.from(prodHtml, 'utf8'),
      contentType: 'text/html; charset=utf-8',
    });
    if (hasJs && jsPath) {
      outputFiles.push({
        path: jsPath,
        buffer: Buffer.from(bundleRes.jsCode, 'utf8'),
        contentType: 'application/javascript; charset=utf-8',
      });
    }
    if (hasCss && cssPath) {
      outputFiles.push({
        path: cssPath,
        buffer: Buffer.from(bundleRes.cssCode, 'utf8'),
        contentType: 'text/css; charset=utf-8',
      });
    }

    // Preserve static assets (images, favicons, robots, fonts, extra html) excluding raw TS/JSX/Vue sources
    for (const f of incomingList) {
      if (f.path.toLowerCase() === 'index.html') continue;
      if (
        /\.(tsx?|jsx|mts|cts|vue|scss|sass|less)$/i.test(f.path) ||
        f.path.toLowerCase() === 'package.json'
      ) {
        continue;
      }
      const stagedBuf = f.isBinary ? params.stagedAssets?.get(f.path.toLowerCase()) : undefined;
      if (stagedBuf) {
        outputFiles.push({
          path: f.path,
          buffer: stagedBuf,
          contentType: getContentTypeForFile(f.path),
        });
      } else if (f.isBinary && f.dataUrl && f.dataUrl.includes(',')) {
        const base64Part = f.dataUrl.split(',')[1] || '';
        outputFiles.push({
          path: f.path,
          buffer: Buffer.from(base64Part, 'base64'),
          contentType: getContentTypeForFile(f.path),
        });
      } else if (!f.isBinary) {
        outputFiles.push({
          path: f.path,
          buffer: Buffer.from(f.content, 'utf8'),
          contentType: getContentTypeForFile(f.path),
        });
      }
    }
  } else if (incomingList.length > 0) {
    for (const f of incomingList) {
      const stagedBuf = f.isBinary ? params.stagedAssets?.get(f.path.toLowerCase()) : undefined;
      if (stagedBuf) {
        outputFiles.push({
          path: f.path,
          buffer: stagedBuf,
          contentType: getContentTypeForFile(f.path),
        });
      } else if (f.isBinary && f.dataUrl && f.dataUrl.includes(',')) {
        const base64Part = f.dataUrl.split(',')[1] || '';
        outputFiles.push({
          path: f.path,
          buffer: Buffer.from(base64Part, 'base64'),
          contentType: getContentTypeForFile(f.path),
        });
      } else if (!f.isBinary) {
        outputFiles.push({
          path: f.path,
          buffer: Buffer.from(f.content, 'utf8'),
          contentType: getContentTypeForFile(f.path),
        });
      }
    }
    if (!outputFiles.some((f) => f.path.toLowerCase() === 'index.html')) {
      const firstHtml = outputFiles.find((f) => /\.html?$/i.test(f.path));
      if (firstHtml) {
        outputFiles.unshift({
          path: 'index.html',
          buffer: firstHtml.buffer,
          contentType: 'text/html; charset=utf-8',
        });
      } else if (params.htmlCode.trim()) {
        outputFiles.unshift({
          path: 'index.html',
          buffer: Buffer.from(params.htmlCode, 'utf8'),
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
      { path: 'index.html', buffer: Buffer.from(exportHtml, 'utf8'), contentType: 'text/html; charset=utf-8' },
    ];
    if (params.cssCode.trim()) {
      outputFiles.push({
        path: 'styles.css',
        buffer: Buffer.from(params.cssCode, 'utf8'),
        contentType: 'text/css; charset=utf-8',
      });
    }
    if (params.jsCode.trim()) {
      outputFiles.push({
        path: 'script.js',
        buffer: Buffer.from(params.jsCode, 'utf8'),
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
      outputFiles.push({ path: 'CNAME', buffer: Buffer.from(`${domain}\n`, 'utf8'), contentType: 'text/plain; charset=utf-8' });
    }
    if (!outputFiles.some((f) => f.path.toLowerCase() === 'robots.txt')) {
      outputFiles.push({
        path: 'robots.txt',
        buffer: Buffer.from(`User-agent: *\nAllow: /\nSitemap: https://${domain}/sitemap.xml\n`, 'utf8'),
        contentType: 'text/plain; charset=utf-8',
      });
    }
    if (!outputFiles.some((f) => f.path.toLowerCase() === 'sitemap.xml')) {
      outputFiles.push({
        path: 'sitemap.xml',
        buffer: Buffer.from(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries}\n</urlset>\n`,
          'utf8',
        ),
        contentType: 'application/xml; charset=utf-8',
      });
    }
  }

  if (params.includeHostingHeaders && !outputFiles.some((f) => f.path === '_headers')) {
    outputFiles.push({
      path: '_headers',
      buffer: Buffer.from(`/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`, 'utf8'),
      contentType: 'text/plain; charset=utf-8',
    });
  }

  if (params.includeVercelConfig && !outputFiles.some((f) => f.path.toLowerCase() === 'vercel.json')) {
    const vercelCfg = buildHostingConfigFiles().find((f) => f.path === 'vercel.json');
    if (vercelCfg) {
      outputFiles.push({
        path: vercelCfg.path,
        buffer: Buffer.from(vercelCfg.content, 'utf8'),
        contentType: 'application/json; charset=utf-8',
      });
    }
  }

  if (params.includeHtaccess && !outputFiles.some((f) => f.path.toLowerCase() === '.htaccess')) {
    const htaccess = buildHostingConfigFiles().find((f) => f.path === '.htaccess');
    if (htaccess) {
      outputFiles.push({
        path: htaccess.path,
        buffer: Buffer.from(htaccess.content, 'utf8'),
        contentType: 'text/plain; charset=utf-8',
      });
    }
  }

  return outputFiles;
}

function validateMutationOrigin(req: express.Request): boolean {
  if (req.headers['x-requested-with'] === 'Draftline') {
    return true;
  }
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

const VALID_GH_SEGMENT = /^[a-zA-Z0-9_.-]{1,100}$/;

function parseRepoReference(
  input: string,
): { owner: string; repo: string; branch?: string; targetDir?: string } | null {
  const withoutHashQuery = input.trim().split('#')[0].split('?')[0];
  const trimmed = withoutHashQuery.replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!trimmed) return null;

  let pathPart = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
        return null;
      }
      pathPart = parsed.pathname.replace(/^\/+/, '').replace(/\.git$/i, '');
    } catch {
      return null;
    }
  } else if (/^(?:www\.)?github\.com\//i.test(trimmed)) {
    pathPart = trimmed.replace(/^(?:www\.)?github\.com\//i, '').replace(/\.git$/i, '');
  }

  const segments = pathPart.split('/').filter(Boolean);
  if (segments.length < 2) return null;
  const [owner, rawRepo, kind, branchSeg, ...rest] = segments;
  const repo = rawRepo.replace(/\.git$/i, '');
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
  const branch = kind === 'tree' && branchSeg && !branchSeg.includes('..') ? decodeURIComponent(branchSeg) : undefined;
  const targetDir =
    kind === 'tree' && rest.length > 0
      ? rest.map((s) => decodeURIComponent(s)).filter((s) => s && s !== '.' && s !== '..').join('/')
      : undefined;
  return {
    owner,
    repo,
    ...(branch ? { branch } : {}),
    ...(targetDir ? { targetDir } : {}),
  };
}

interface GitRemoteRefSummary {
  defaultBranch: string;
  headSha: string;
  branches: Array<{ name: string; sha: string; shortSha: string; protected: boolean }>;
}

async function fetchGitRemoteRefs(
  owner: string,
  repo: string,
  accessToken?: string,
  timeoutMs = 15000,
): Promise<GitRemoteRefSummary | null> {
  const endpoint = `https://github.com/${owner}/${repo}.git/info/refs?service=git-upload-pack`;
  const runRequest = async (tok?: string): Promise<Response> => {
    const headers: Record<string, string> = {
      'User-Agent': 'git/2.40.0',
    };
    if (tok) {
      headers.Authorization = `Basic ${Buffer.from(`x-access-token:${tok}`).toString('base64')}`;
    }
    return fetch(endpoint, { headers, signal: AbortSignal.timeout(timeoutMs) });
  };

  let res = await runRequest(accessToken).catch(() => null);
  if ((!res || res.status === 401 || res.status === 403) && accessToken) {
    res = await runRequest(undefined).catch(() => null);
  }
  if (!res || !res.ok) {
    return null;
  }

  const raw = await res.text().catch(() => '');
  if (!raw) return null;

  // Parse git smart-HTTP pkt-line stream
  const lines: string[] = [];
  let offset = 0;
  while (offset + 4 <= raw.length) {
    const hexLen = raw.slice(offset, offset + 4);
    if (!/^[0-9a-f]{4}$/i.test(hexLen)) break;
    const pktLen = parseInt(hexLen, 16);
    offset += 4;
    if (pktLen === 0) continue;
    if (pktLen < 4 || offset + pktLen - 4 > raw.length) break;
    lines.push(raw.slice(offset, offset + pktLen - 4));
    offset += pktLen - 4;
  }

  let defaultBranch = '';
  let headSha = '';
  const branches: GitRemoteRefSummary['branches'] = [];

  for (const line of lines) {
    if (line.startsWith('#')) continue;
    const nulIdx = line.indexOf('\0');
    const refPart = (nulIdx >= 0 ? line.slice(0, nulIdx) : line).trim();
    const capsPart = nulIdx >= 0 ? line.slice(nulIdx + 1) : '';
    const symMatch = capsPart.match(/\bsymref=HEAD:refs\/heads\/([^\s\0]+)/);
    if (symMatch?.[1]) {
      defaultBranch = symMatch[1];
    }
    const spaceIdx = refPart.indexOf(' ');
    if (spaceIdx <= 0) continue;
    const sha = refPart.slice(0, spaceIdx).trim();
    const refName = refPart.slice(spaceIdx + 1).trim();
    if (refName === 'HEAD') {
      headSha = sha;
    } else if (refName.startsWith('refs/heads/')) {
      const name = refName.slice('refs/heads/'.length);
      branches.push({
        name,
        sha,
        shortSha: sha.slice(0, 7),
        protected: false,
      });
    }
  }

  if (!defaultBranch) {
    const matchedBySha = headSha ? branches.find((b) => b.sha === headSha)?.name : undefined;
    defaultBranch =
      matchedBySha ||
      branches.find((b) => b.name === 'main')?.name ||
      branches.find((b) => b.name === 'master')?.name ||
      branches[0]?.name ||
      'main';
  }
  if (!headSha) {
    headSha = branches.find((b) => b.name === defaultBranch)?.sha || '';
  }

  return { defaultBranch, headSha, branches };
}

async function githubFetch(
  apiPath: string,
  accessToken?: string,
  init: RequestInit = {},
  timeoutMs = 25000,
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
  const signal = init.signal ?? AbortSignal.timeout(timeoutMs);
  return fetch(`https://api.github.com${apiPath}`, { ...init, headers, signal });
}

interface GitTreeItem {
  path: string;
  type: string;
  size?: number;
  sha?: string;
}

const GH_IMPORT_BINARY_RE =
  /\.(png|jpe?g|gif|webp|ico|avif|woff2?|ttf|otf|eot|glb|bin|stl|fbx|usdz|ktx2|hdr|exr|wasm|mp3|wav|ogg|m4a|mp4|webm|mov)$/i;
const GH_IMPORT_TEXT_RE =
  /\.(html?|css|scss|sass|less|m?js|cjs|jsx|tsx?|json|jsonc|gltf|obj|mtl|dae|svg|md|txt|xml|toml|ya?ml|env|lock|pyw?|c|cpp|cc|cxx|h|hpp|java|go|rs|php|rb|sh|sql)$/i;

function scoreImportedRepoPath(p: string): number {
  const lower = p.toLowerCase();
  if (lower === 'index.html' || lower === 'package.json') return 0;
  if (lower.endsWith('/index.html') || lower.endsWith('/package.json')) return 1;
  if (/(^|\/)(main|index|app)\.(tsx?|jsx?|m?js)$/i.test(lower)) return 2;
  if (lower.endsWith('.html') || lower.endsWith('.css') || lower.endsWith('.scss')) return 3;
  if (/\.(tsx?|jsx?|m?js|vue)$/i.test(lower)) return 4;
  return 5 + p.split('/').length;
}

async function extractWebsiteFilesFromRepo(
  owner: string,
  repo: string,
  accessToken?: string,
  options?: { branch?: string; targetDir?: string; allowAnyRepoFiles?: boolean },
): Promise<{
  repoName: string;
  branch: string;
  commitSha: string;
  shortSha: string;
  commitMessage: string;
  commitDate: string;
  description: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  detectedFiles: string[];
  files: Array<{
    path: string;
    content: string;
    isBinary?: boolean;
    mimeType?: string;
    dataUrl?: string;
  }>;
}> {
  const cleanDir = (options?.targetDir || '')
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter((seg) => Boolean(seg) && seg !== '.' && seg !== '..')
    .join('/');
  const dirPrefix = cleanDir ? `${cleanDir}/` : '';
  const requestedBranch = (options?.branch || '').trim();

  // Discover refs without burning GitHub REST API rate-limit quota
  const remoteRefs = await fetchGitRemoteRefs(owner, repo, accessToken).catch(() => null);
  const resolvedBranchFromRefs = requestedBranch || remoteRefs?.defaultBranch || '';
  let resolvedBranchName = resolvedBranchFromRefs || 'main';
  let commitSha =
    (resolvedBranchFromRefs
      ? remoteRefs?.branches.find((b) => b.name === resolvedBranchFromRefs)?.sha
      : remoteRefs?.headSha) || '';
  let commitMessage = '';
  let commitDate = '';
  let repoName = repo;
  let repoDescription = '';

  // Try single-request archive ZIP download first (0 REST API calls for public repos)
  const downloadZipArchive = async (): Promise<Buffer | null> => {
    const refForUrl = requestedBranch ? `refs/heads/${encodeURIComponent(requestedBranch)}` : 'HEAD';
    const candidateRequests: Array<{ url: string; headers: Record<string, string> }> = [];

    if (accessToken) {
      const apiRef = requestedBranch ? encodeURIComponent(requestedBranch) : '';
      candidateRequests.push({
        url: `https://api.github.com/repos/${owner}/${repo}/zipball/${apiRef}`,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${accessToken}`,
          'User-Agent': 'Lostatom-Studio-App',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });
    }

    if (requestedBranch) {
      candidateRequests.push({
        url: `https://codeload.github.com/${owner}/${repo}/zip/refs/heads/${encodeURIComponent(requestedBranch)}`,
        headers: { 'User-Agent': 'Lostatom-Studio-App' },
      });
    } else {
      candidateRequests.push({
        url: `https://github.com/${owner}/${repo}/archive/HEAD.zip`,
        headers: { 'User-Agent': 'Lostatom-Studio-App' },
      });
      if (remoteRefs?.defaultBranch) {
        candidateRequests.push({
          url: `https://codeload.github.com/${owner}/${repo}/zip/${encodeURIComponent(remoteRefs.defaultBranch)}`,
          headers: { 'User-Agent': 'Lostatom-Studio-App' },
        });
      }
    }
    if (!accessToken) {
      void refForUrl;
    }

    for (const reqSpec of candidateRequests) {
      const r = await fetch(reqSpec.url, {
        headers: reqSpec.headers,
        redirect: 'follow',
        signal: AbortSignal.timeout(30000),
      }).catch(() => null);
      if (!r) continue;
      if (r.ok) {
        const finalUrlMatch = r.url.match(/\/zip\/([a-f0-9]{40})(?:[/?#]|$)/i);
        if (!commitSha && finalUrlMatch?.[1]) {
          commitSha = finalUrlMatch[1];
        }
        const contentLen = Number(r.headers.get('content-length') || '0');
        if (contentLen > 45_000_000) {
          return null;
        }
        const arrBuf = await r.arrayBuffer();
        if (arrBuf.byteLength > 0 && arrBuf.byteLength <= 45_000_000) {
          return Buffer.from(arrBuf);
        }
      }
    }
    return null;
  };

  let fetchedFiles: Array<{
    path: string;
    content: string;
    isBinary?: boolean;
    mimeType?: string;
    dataUrl?: string;
  }> = [];

  const zipBuf = await downloadZipArchive();
  if (zipBuf) {
    try {
      const zip = await JSZip.loadAsync(zipBuf);
      const rawEntries = Object.values(zip.files).filter((entry) => !entry.dir);
      const normalizedEntries: Array<{ relPath: string; entry: JSZip.JSZipObject }> = [];

      for (const entry of rawEntries) {
        const slashIdx = entry.name.indexOf('/');
        const repoRel = slashIdx >= 0 ? entry.name.slice(slashIdx + 1) : entry.name;
        if (!repoRel) continue;
        if (dirPrefix && !repoRel.startsWith(dirPrefix)) continue;
        const relPath = dirPrefix ? repoRel.slice(dirPrefix.length) : repoRel;
        if (
          !relPath ||
          relPath.startsWith('.git/') ||
          relPath.includes('/.git/') ||
          relPath.startsWith('node_modules/') ||
          relPath.includes('/node_modules/') ||
          relPath.startsWith('__pycache__/') ||
          relPath.includes('/__pycache__/') ||
          relPath.startsWith('.venv/') ||
          relPath.includes('/.venv/') ||
          relPath.startsWith('venv/') ||
          relPath.includes('/venv/')
        ) {
          continue;
        }
        const isAllowedDotFile =
          relPath.endsWith('.htaccess') ||
          relPath.endsWith('_headers') ||
          relPath === '.gitignore' ||
          relPath.endsWith('.env.example') ||
          relPath.endsWith('/.env.example');
        if (!options?.allowAnyRepoFiles && relPath.startsWith('.') && !isAllowedDotFile) continue;

        if (
          GH_IMPORT_TEXT_RE.test(relPath) ||
          GH_IMPORT_BINARY_RE.test(relPath) ||
          isAllowedDotFile ||
          options?.allowAnyRepoFiles
        ) {
          normalizedEntries.push({ relPath, entry });
        }
      }

      normalizedEntries.sort((a, b) => scoreImportedRepoPath(a.relPath) - scoreImportedRepoPath(b.relPath));
      const selectedEntries = normalizedEntries.slice(0, 220);

      for (const item of selectedEntries) {
        const buf = await item.entry.async('nodebuffer');
        if (GH_IMPORT_BINARY_RE.test(item.relPath)) {
          if (buf.byteLength === 0 || buf.byteLength > 8_000_000) continue;
          const mimeType =
            getContentTypeForFile(item.relPath).split(';')[0] || 'application/octet-stream';
          fetchedFiles.push({
            path: item.relPath,
            content: '',
            isBinary: true,
            mimeType,
            dataUrl: `data:${mimeType};base64,${buf.toString('base64')}`,
          });
        } else {
          if (buf.byteLength > 1_500_000) continue;
          // Skip unknown binary blobs that lack a binary extension when allowAnyRepoFiles is true
          if (!GH_IMPORT_TEXT_RE.test(item.relPath) && buf.subarray(0, 512).includes(0)) {
            continue;
          }
          fetchedFiles.push({
            path: item.relPath,
            content: buf.toString('utf8').slice(0, 1_000_000),
            isBinary: false,
          });
        }
      }
    } catch {
      fetchedFiles = [];
    }
  }

  // Optional lightweight metadata enrichment when authenticated (never fail if rate-limited)
  if (accessToken && fetchedFiles.length > 0) {
    const metaRes = await githubFetch(`/repos/${owner}/${repo}`, accessToken, {}, 8000).catch(() => null);
    if (metaRes?.ok) {
      const meta = (await metaRes.json().catch(() => null)) as {
        name?: string;
        description?: string | null;
        default_branch?: string;
      } | null;
      if (meta?.name) repoName = meta.name;
      if (meta?.description) repoDescription = meta.description;
      if (!requestedBranch && meta?.default_branch) resolvedBranchName = meta.default_branch;
    }
  }

  // Fallback to GitHub REST API Git Trees + Blobs if archive download wasn't available
  if (fetchedFiles.length === 0) {
    let activeToken = accessToken;
    let repoRes = await githubFetch(`/repos/${owner}/${repo}`, activeToken);
    if (repoRes.status === 401 && activeToken) {
      activeToken = undefined;
      repoRes = await githubFetch(`/repos/${owner}/${repo}`, undefined);
    }
    if (!repoRes.ok) {
      const rateRemaining = repoRes.headers.get('x-ratelimit-remaining');
      if (repoRes.status === 404) {
        throw new Error(
          'Repository not found or private. Connect your GitHub account if it is a private repository.',
        );
      }
      if ((repoRes.status === 403 || repoRes.status === 429) && rateRemaining === '0') {
        throw new Error(
          'GitHub API rate limit exceeded. Connect your GitHub account or try again in a few minutes.',
        );
      }
      throw new Error(`Unable to read GitHub repository (HTTP ${repoRes.status}).`);
    }
    const repoMeta = (await repoRes.json()) as {
      name: string;
      description: string | null;
      default_branch: string;
    };
    repoName = repoMeta.name;
    repoDescription = repoMeta.description || '';
    resolvedBranchName = requestedBranch || repoMeta.default_branch || 'main';
    const branchEncoded = encodeURIComponent(resolvedBranchName);

    const [treeRes, headCommitRes] = await Promise.all([
      githubFetch(`/repos/${owner}/${repo}/git/trees/${branchEncoded}?recursive=1`, activeToken),
      githubFetch(`/repos/${owner}/${repo}/commits/${branchEncoded}`, activeToken).catch(() => null),
    ]);
    if (!treeRes.ok) {
      throw new Error(
        treeRes.status === 404
          ? `Branch "${resolvedBranchName}" not found in ${owner}/${repo}.`
          : `Could not inspect repository file tree (HTTP ${treeRes.status}).`,
      );
    }

    if (headCommitRes && headCommitRes.ok) {
      const commitJson = (await headCommitRes.json().catch(() => null)) as {
        sha?: string;
        commit?: { message?: string; author?: { date?: string } };
      } | null;
      commitSha = commitJson?.sha || commitSha;
      commitMessage = (commitJson?.commit?.message || '').split('\n')[0] || '';
      commitDate = commitJson?.commit?.author?.date || '';
    }

    const treeJson = (await treeRes.json()) as { tree?: GitTreeItem[] };
    const blobs = (treeJson.tree || [])
      .filter((item) => {
        if (item.type !== 'blob' || typeof item.size !== 'number') return false;
        if (dirPrefix && !item.path.startsWith(dirPrefix)) return false;
        const relPath = dirPrefix ? item.path.slice(dirPrefix.length) : item.path;
        if (!relPath || relPath.includes('node_modules/') || relPath.startsWith('.git/')) return false;
        if (!options?.allowAnyRepoFiles && relPath.startsWith('.')) return false;
        if (GH_IMPORT_BINARY_RE.test(relPath)) {
          return item.size <= 8_000_000;
        }
        return item.size <= 1_500_000;
      })
      .map((item) => ({
        ...item,
        relPath: dirPrefix ? item.path.slice(dirPrefix.length) : item.path,
      }));

    const readBlobBase64 = async (item: GitTreeItem): Promise<string> => {
      if (item.sha) {
        const blobRes = await githubFetch(`/repos/${owner}/${repo}/git/blobs/${item.sha}`, activeToken);
        if (blobRes.ok) {
          const blobData = (await blobRes.json()) as { content?: string; encoding?: string };
          if (blobData.content && blobData.encoding === 'base64') {
            return blobData.content.replace(/\s+/g, '');
          }
        }
      }
      const encodedPath = item.path.split('/').map(encodeURIComponent).join('/');
      const contentRes = await githubFetch(
        `/repos/${owner}/${repo}/contents/${encodedPath}?ref=${branchEncoded}`,
        activeToken,
      );
      if (!contentRes.ok) return '';
      const data = (await contentRes.json()) as { content?: string; encoding?: string };
      if (data.content && data.encoding === 'base64') {
        return data.content.replace(/\s+/g, '');
      }
      return '';
    };

    const itemsToFetch = blobs
      .filter(
        (b) =>
          GH_IMPORT_TEXT_RE.test(b.relPath) ||
          GH_IMPORT_BINARY_RE.test(b.relPath) ||
          b.relPath.endsWith('.htaccess') ||
          b.relPath.endsWith('_headers') ||
          b.relPath === '.gitignore' ||
          options?.allowAnyRepoFiles,
      )
      .sort((a, b) => scoreImportedRepoPath(a.relPath) - scoreImportedRepoPath(b.relPath))
      .slice(0, 150);

    const fetchedFilesRaw: Array<{
      path: string;
      content: string;
      isBinary?: boolean;
      mimeType?: string;
      dataUrl?: string;
    } | null> = new Array(itemsToFetch.length).fill(null);

    const IMPORT_CONCURRENCY = 10;
    let nextBlobIdx = 0;
    const runImportWorker = async () => {
      while (true) {
        const idx = nextBlobIdx++;
        if (idx >= itemsToFetch.length) break;
        const item = itemsToFetch[idx];
        let base64Raw = '';
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            base64Raw = await readBlobBase64(item);
            break;
          } catch {
            if (attempt === 0) {
              await new Promise((resolve) => setTimeout(resolve, 450));
            }
          }
        }
        if (GH_IMPORT_BINARY_RE.test(item.relPath)) {
          if (!base64Raw) continue;
          const mimeType =
            getContentTypeForFile(item.relPath).split(';')[0] || 'application/octet-stream';
          fetchedFilesRaw[idx] = {
            path: item.relPath,
            content: '',
            isBinary: true,
            mimeType,
            dataUrl: `data:${mimeType};base64,${base64Raw}`,
          };
        } else {
          fetchedFilesRaw[idx] = {
            path: item.relPath,
            content: base64Raw ? Buffer.from(base64Raw, 'base64').toString('utf8').slice(0, 1000000) : '',
            isBinary: false,
          };
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(IMPORT_CONCURRENCY, Math.max(1, itemsToFetch.length)) }, () =>
        runImportWorker(),
      ),
    );

    fetchedFiles = fetchedFilesRaw.filter(
      (entry): entry is NonNullable<typeof entry> => entry !== null,
    );
  }

  if (fetchedFiles.length === 0) {
    throw new Error('Repository is empty or no importable files were found.');
  }

  const htmlFile =
    fetchedFiles.find((f) => !f.isBinary && f.path.toLowerCase() === 'index.html') ||
    fetchedFiles.find((f) => !f.isBinary && f.path.toLowerCase().endsWith('/index.html')) ||
    fetchedFiles.find((f) => !f.isBinary && /\.html?$/i.test(f.path));

  const cssFile =
    fetchedFiles.find((f) => !f.isBinary && /(^|\/)styles?\.css$/i.test(f.path)) ||
    fetchedFiles.find((f) => !f.isBinary && /\.css$/i.test(f.path));

  const jsFile =
    fetchedFiles.find(
      (f) => !f.isBinary && /(^|\/)(script|app|main|index)\.(m?js|tsx?|jsx)$/i.test(f.path),
    ) || fetchedFiles.find((f) => !f.isBinary && /\.(m?js|tsx?|jsx)$/i.test(f.path));

  if (!options?.allowAnyRepoFiles && !htmlFile && !cssFile && !jsFile) {
    throw new Error('No .html, .css, .js, or .tsx/.jsx website files found in that repository.');
  }

  const htmlRaw = htmlFile?.content || '';
  const cssRaw = cssFile?.content || '';
  const jsRaw = jsFile?.content || '';
  const detectedFiles = fetchedFiles.map((f) => f.path);

  const fallbackHtml =
    htmlRaw ||
    `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <title>${repoName}</title>\n</head>\n<body>\n  <main style="padding:40px;font-family:system-ui,sans-serif">\n    <h1>${repoName}</h1>\n    <p>Imported from GitHub (${owner}/${repo}).</p>\n  </main>\n</body>\n</html>`;

  return {
    repoName,
    branch: resolvedBranchName,
    commitSha,
    shortSha: commitSha ? commitSha.slice(0, 7) : '',
    commitMessage,
    commitDate,
    description: repoDescription || `Website project imported from ${owner}/${repo}.`,
    htmlCode: fallbackHtml.slice(0, 200000),
    cssCode: cssRaw.slice(0, 100000),
    jsCode: jsRaw.slice(0, 100000),
    detectedFiles,
    files: fetchedFiles,
  };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);

  // Lightweight HTTP gzip compression for JSON & static text payloads
  app.use((req, res, next) => {
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    if (
      req.method === 'HEAD' ||
      !/\bgzip\b/i.test(acceptEnc) ||
      req.path.startsWith('/api/local-run/session/') ||
      req.path === '/api/local-run/terminal/exec' ||
      req.path === '/api/ai/audit'
    ) {
      next();
      return;
    }

    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    const chunks: Buffer[] = [];
    let streamingBypass = false;

    const shouldCompressType = (): boolean => {
      const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
      if (!ct) return true;
      if (
        ct.includes('text/event-stream') ||
        ct.includes('application/x-ndjson') ||
        ct.startsWith('image/') ||
        ct.startsWith('video/') ||
        ct.startsWith('audio/') ||
        ct.includes('application/zip') ||
        ct.includes('application/wasm')
      ) {
        return false;
      }
      return (
        ct.includes('json') ||
        ct.includes('text/') ||
        ct.includes('javascript') ||
        ct.includes('svg') ||
        ct.includes('xml')
      );
    };

    const flushRawBuffer = (combined: Buffer) => {
      if (combined.length > 0) {
        origWrite(combined);
      }
      origEnd();
    };

    res.write = ((chunk: unknown, encoding?: unknown, cb?: unknown): boolean => {
      if (streamingBypass || res.headersSent) {
        return origWrite(
          chunk as Parameters<typeof origWrite>[0],
          encoding as Parameters<typeof origWrite>[1],
          cb as Parameters<typeof origWrite>[2],
        );
      }
      if (!shouldCompressType() || res.getHeader('Content-Encoding')) {
        streamingBypass = true;
        if (chunks.length > 0) {
          origWrite(Buffer.concat(chunks));
          chunks.length = 0;
        }
        return origWrite(
          chunk as Parameters<typeof origWrite>[0],
          encoding as Parameters<typeof origWrite>[1],
          cb as Parameters<typeof origWrite>[2],
        );
      }
      if (chunk !== undefined && chunk !== null) {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(
                String(chunk),
                typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8',
              ),
        );
      }
      if (typeof encoding === 'function') (encoding as () => void)();
      else if (typeof cb === 'function') (cb as () => void)();
      return true;
    }) as typeof res.write;

    res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown): typeof res => {
      if (streamingBypass || res.headersSent) {
        return origEnd(
          chunk as Parameters<typeof origEnd>[0],
          encoding as Parameters<typeof origEnd>[1],
          cb as Parameters<typeof origEnd>[2],
        );
      }
      if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(
                String(chunk),
                typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8',
              ),
        );
      }
      const total = Buffer.concat(chunks);
      chunks.length = 0;

      if (
        total.length < 1024 ||
        !shouldCompressType() ||
        res.getHeader('Content-Encoding')
      ) {
        if (total.length > 0 && !res.getHeader('Content-Length')) {
          res.setHeader('Content-Length', total.length);
        }
        flushRawBuffer(total);
        if (typeof chunk === 'function') (chunk as () => void)();
        else if (typeof encoding === 'function') (encoding as () => void)();
        else if (typeof cb === 'function') (cb as () => void)();
        return res;
      }

      zlib.gzip(total, { level: 1 }, (err, compressed) => {
        if (err || compressed.length >= total.length) {
          if (!res.headersSent) {
            res.setHeader('Content-Length', total.length);
          }
          flushRawBuffer(total);
        } else {
          res.removeHeader('Content-Length');
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Length', compressed.length);
          origWrite(compressed);
          origEnd();
        }
        if (typeof chunk === 'function') (chunk as () => void)();
        else if (typeof encoding === 'function') (encoding as () => void)();
        else if (typeof cb === 'function') (cb as () => void)();
      });
      return res;
    }) as typeof res.end;

    next();
  });

  app.use('/api/preview/bundle', express.json({ limit: '50mb' }));
  app.use('/api/local-run', express.json({ limit: '50mb' }));
  app.use('/api/github', express.json({ limit: '50mb' }));
  app.use('/api/deploy', express.json({ limit: '50mb' }));
  app.use('/api/workspace', express.json({ limit: '50mb' }));
  app.use(express.json({ limit: '5mb' }));

  // 0. Server-side in-memory TSX/TS/JSX/CSS preview bundler
  app.post('/api/preview/bundle', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : null;
    const entryPath =
      typeof req.body?.entryPath === 'string' ? req.body.entryPath.slice(0, 300) : null;

    if (!rawFiles || rawFiles.length === 0) {
      res.status(400).json({ error: 'Workspace files are required for bundling.' });
      return;
    }
    if (rawFiles.length > 300) {
      res.status(400).json({ error: 'Too many files to bundle (max 300 files).' });
      return;
    }

    try {
      const result = await bundleWorkspaceForPreview(rawFiles, entryPath);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        ok: false,
        errors: [
          {
            file: 'bundler',
            line: 1,
            column: 1,
            text: err instanceof Error ? err.message : 'Preview bundling failed.',
          },
        ],
      });
    }
  });

  // 0b. Local Node.js HTTP File Server & Script Runner
  interface LocalPreviewFileEntry {
    buffer: Buffer;
    contentType: string;
    etag: string;
  }
  interface LocalPreviewSession {
    files: Map<string, LocalPreviewFileEntry>;
    assetSignatures: Map<string, string>;
    textContents: Map<string, string>;
    textSignatures: Map<string, string>;
    pendingChunks: Map<string, Buffer[]>;
    lazyHtmlPages: Map<string, string>;
    rawBundleFiles?: IncomingDeployFile[];
    secondaryBundleCounter: number;
    entryHtmlPath: string;
    updatedAt: number;
  }
  const makeLocalAssetEtag = (buffer: Buffer, signature?: string): string => {
    if (signature) {
      return `"${buffer.byteLength.toString(36)}-${signature.replace(/[^a-zA-Z0-9:_-]/g, '')}"`;
    }
    return `"${buffer.byteLength.toString(36)}-${crypto.createHash('md5').update(buffer).digest('hex').slice(0, 12)}"`;
  };
  const localPreviewSessions = new Map<string, LocalPreviewSession>();
  const LOCAL_PREVIEW_TTL_MS = 2 * 60 * 60 * 1000;
  const MAX_LOCAL_PREVIEW_SESSIONS = 24;

  function pruneLocalPreviewSessions(): void {
    const now = Date.now();
    for (const [key, sess] of localPreviewSessions.entries()) {
      if (now - sess.updatedAt > LOCAL_PREVIEW_TTL_MS) {
        localPreviewSessions.delete(key);
      }
    }
    while (localPreviewSessions.size > MAX_LOCAL_PREVIEW_SESSIONS) {
      const oldestKey = localPreviewSessions.keys().next().value;
      if (!oldestKey) break;
      localPreviewSessions.delete(oldestKey);
    }
  }

  app.post('/api/local-run/serve', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : null;
    if (!rawFiles || rawFiles.length === 0) {
      res.status(400).json({ error: 'Workspace files are required to start local preview server.' });
      return;
    }
    if (rawFiles.length > 300) {
      res.status(400).json({ error: 'Too many files (max 300).' });
      return;
    }

    const requestedToken =
      typeof req.body?.token === 'string' && /^[a-f0-9]{24}$/.test(req.body.token)
        ? req.body.token
        : null;
    const requestedEntry =
      typeof req.body?.entryPath === 'string' ? sanitizeDeployRelativePath(req.body.entryPath) : '';
    const existingSession = requestedToken ? localPreviewSessions.get(requestedToken) : undefined;

    const incomingList: IncomingDeployFile[] = [];
    const nextTextContents = new Map<string, string>();
    const nextTextSignatures = new Map<string, string>();
    const missingTextPaths: string[] = [];

    for (const item of rawFiles) {
      if (!item || typeof item.path !== 'string') continue;
      const cleanPath = sanitizeDeployRelativePath(item.path);
      if (!cleanPath || isIgnoredDeployPath(cleanPath)) continue;
      const key = cleanPath.toLowerCase();
      const isBinary = Boolean(item.isBinary);
      const sig =
        typeof item.assetSignature === 'string' ? item.assetSignature.slice(0, 200) : undefined;
      let content = typeof item.content === 'string' ? item.content.slice(0, 1500000) : '';

      if (!isBinary && item.deferredText) {
        const cachedText = existingSession?.textContents.get(key);
        const cachedSig = existingSession?.textSignatures.get(key);
        if (cachedText !== undefined && sig && cachedSig === sig) {
          content = cachedText;
        } else {
          missingTextPaths.push(cleanPath);
        }
      }

      if (!isBinary) {
        nextTextContents.set(key, content);
        if (sig) nextTextSignatures.set(key, sig);
      }

      incomingList.push({
        path: cleanPath,
        content,
        isBinary,
        dataUrl: typeof item.dataUrl === 'string' ? item.dataUrl.slice(0, 210000000) : undefined,
        deferredBinary: Boolean(item.deferredBinary),
        deferredText: Boolean(item.deferredText),
        assetSignature: sig,
      });
    }

    if (missingTextPaths.length > 0) {
      res.json({
        token: requestedToken || crypto.randomBytes(12).toString('hex'),
        previewUrl: `/local-preview/${requestedToken || ''}/`,
        fileCount: incomingList.length,
        entryHtmlPath: requestedEntry || 'index.html',
        missingBinaryPaths: [],
        missingTextPaths,
      });
      return;
    }

    if (incomingList.length === 0) {
      res.status(400).json({ error: 'No servable files found in workspace.' });
      return;
    }

    try {
      const fileMap = new Map<string, LocalPreviewFileEntry>();
      const nextSignatures = new Map<string, string>();
      const missingBinaryPaths: string[] = [];
      const lazyHtmlPages = new Map<string, string>();
      let hasSecondaryLazyBundles = false;
      let entryHtmlPath = 'index.html';

      let buildError: string | undefined;

      const makeTextEntry = (f: IncomingDeployFile): LocalPreviewFileEntry => {
        const key = f.path.toLowerCase();
        if (f.deferredText) {
          const cachedFile = existingSession?.files.get(key);
          const cachedSig = existingSession?.textSignatures.get(key);
          if (cachedFile && f.assetSignature && cachedSig === f.assetSignature) {
            return cachedFile;
          }
        }
        const buffer = Buffer.from(f.content, 'utf8');
        return {
          buffer,
          contentType: getContentTypeForFile(f.path),
          etag: makeLocalAssetEtag(buffer, f.assetSignature),
        };
      };

      const handleBinaryEntry = (f: IncomingDeployFile) => {
        const key = f.path.toLowerCase();
        if (f.deferredBinary) {
          const cachedAsset = existingSession?.files.get(key);
          const cachedSig = existingSession?.assetSignatures.get(key);
          if (cachedAsset && f.assetSignature && cachedSig === f.assetSignature) {
            fileMap.set(key, cachedAsset);
            nextSignatures.set(key, cachedSig);
          } else {
            missingBinaryPaths.push(f.path);
          }
          return;
        }
        if (f.dataUrl && f.dataUrl.includes(',')) {
          const base64Part = f.dataUrl.split(',')[1] || '';
          const buffer = Buffer.from(base64Part, 'base64');
          fileMap.set(key, {
            buffer,
            contentType: getContentTypeForFile(f.path),
            etag: makeLocalAssetEtag(buffer, f.assetSignature),
          });
          if (f.assetSignature) {
            nextSignatures.set(key, f.assetSignature);
          }
        }
      };

      if (needsServerDeployBundle(incomingList)) {
        const bundleRes = await bundleWorkspaceForPreview(incomingList, requestedEntry || null);
        if (!bundleRes.ok) {
          const firstErr = bundleRes.errors[0];
          buildError = firstErr
            ? `${firstErr.file}:${firstErr.line}:${firstErr.column} — ${firstErr.text}`
            : 'Unable to compile workspace files.';

          const errCards = bundleRes.errors
            .slice(0, 6)
            .map((er) => {
              const esc = (s: string) =>
                s
                  .replace(/&/g, '&amp;')
                  .replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;');
              return `<div style="border:1px solid #fecaca;background:#fff;border-radius:10px;padding:12px 14px;margin-bottom:10px"><div style="font:600 12px/1.4 ui-monospace,monospace;color:#b91c1c;margin-bottom:6px">${esc(er.file)}:${er.line}:${er.column}</div><pre style="margin:0;white-space:pre-wrap;font:12px/1.5 ui-monospace,monospace;color:#18181b">${esc(er.text)}</pre></div>`;
            })
            .join('');

          const fallbackHtmlTarget =
            (requestedEntry && /\.html?$/i.test(requestedEntry) && requestedEntry.toLowerCase()) ||
            incomingList.find((f) => !f.isBinary && /\.html?$/i.test(f.path))?.path.toLowerCase() ||
            'index.html';
          entryHtmlPath = fallbackHtmlTarget;

          const errBuffer = Buffer.from(
            `<!doctype html><html><head><meta charset="utf-8"><title>Build Error</title></head><body style="margin:0;padding:24px;background:#fef2f2;font-family:system-ui,sans-serif;color:#18181b"><div style="max-width:760px;margin:0 auto"><h2 style="margin:0 0 12px;font-size:15px;color:#991b1b">Preview Build Error</h2>${errCards}</div></body></html>`,
            'utf8',
          );
          fileMap.set(entryHtmlPath, {
            buffer: errBuffer,
            contentType: 'text/html; charset=utf-8',
            etag: makeLocalAssetEtag(errBuffer),
          });
        } else {
          const targetHtmlKey = (bundleRes.bundledFromHtml || 'index.html').toLowerCase();
          entryHtmlPath = targetHtmlKey;
          const htmlSource =
            incomingList.find(
              (f) => !f.isBinary && f.path.toLowerCase() === targetHtmlKey,
            ) || incomingList.find((f) => !f.isBinary && f.path.toLowerCase() === 'index.html');

          const hasCss = Boolean(bundleRes.cssCode.trim());
          const hasJs = Boolean(bundleRes.jsCode.trim());
          const cssPath = hasCss ? 'assets/app.bundle.css' : null;
          const jsPath = hasJs ? 'assets/app.bundle.js' : null;
          const prodHtml = buildProductionHtmlFromBundle(
            htmlSource?.content || '',
            bundleRes,
            cssPath ? `/${cssPath}` : null,
            jsPath ? `/${jsPath}` : null,
          );

          const htmlBuf = Buffer.from(prodHtml, 'utf8');
          fileMap.set(targetHtmlKey, {
            buffer: htmlBuf,
            contentType: 'text/html; charset=utf-8',
            etag: makeLocalAssetEtag(htmlBuf),
          });
          if (hasJs && jsPath) {
            const jsBuf = Buffer.from(bundleRes.jsCode, 'utf8');
            fileMap.set(jsPath, {
              buffer: jsBuf,
              contentType: 'application/javascript; charset=utf-8',
              etag: makeLocalAssetEtag(jsBuf),
            });
          }
          if (hasCss && cssPath) {
            const cssBuf = Buffer.from(bundleRes.cssCode, 'utf8');
            fileMap.set(cssPath, {
              buffer: cssBuf,
              contentType: 'text/css; charset=utf-8',
              etag: makeLocalAssetEtag(cssBuf),
            });
          }

          const extraCssFiles = incomingList.filter((f) => !f.isBinary && /\.css$/i.test(f.path));

          for (const f of incomingList) {
            if (f.path.toLowerCase() === targetHtmlKey) continue;
            if (
              /\.(tsx?|jsx|mts|cts|vue|svelte|astro|mdx|scss|sass|less)$/i.test(f.path) ||
              f.path.toLowerCase() === 'package.json'
            ) {
              continue;
            }
            if (f.isBinary) {
              handleBinaryEntry(f);
            } else if (/\.html?$/i.test(f.path)) {
              const pageHtml = f.content;
              const pageNeedsOwnBundle = (() => {
                const scriptMatches = pageHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi);
                for (const m of scriptMatches) {
                  const attrs = m[1] || '';
                  const body = m[2] || '';
                  const srcM = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']|\bsrc\s*=\s*([^\s>]+)/i);
                  const src = (srcM?.[1] || srcM?.[2] || '').trim();
                  if (src && /\.(?:tsx?|jsx|mts|vue|svelte|astro|mdx)$/i.test(src)) return true;
                  if (
                    /\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs) &&
                    ((src && !/^(?:https?:)?\/\//i.test(src)) ||
                      /\bimport(?:\s+|\s*\()/.test(body))
                  ) {
                    return true;
                  }
                }
                const linkMatches = pageHtml.matchAll(/<link\b([^>]*)>/gi);
                for (const m of linkMatches) {
                  const attrs = m[1] || '';
                  const hrefM = attrs.match(/\bhref\s*=\s*["']([^"']+)["']|\bhref\s*=\s*([^\s>]+)/i);
                  const href = (hrefM?.[1] || hrefM?.[2] || '').trim();
                  if (href && /\.(?:scss|sass|less)$/i.test(href)) return true;
                }
                return false;
              })();

              // Defer secondary HTML page bundling until the user actually navigates to that page
              // so large multi-page repos start in under a second instead of timing out.
              if (pageNeedsOwnBundle) {
                lazyHtmlPages.set(f.path.toLowerCase(), f.path);
                hasSecondaryLazyBundles = true;
              }

              {
                let updatedPage = pageHtml;
                if (hasCss && cssPath) {
                  updatedPage = updatedPage.replace(
                    /(<link\b[^>]*\bhref\s*=\s*["'])([^"']+\.(?:scss|sass|less)(?:\?[^"']*)?)(["'][^>]*>)/gi,
                    `$1/${cssPath}$3`,
                  );
                }
                const hasLinkedCss = /<link\b[^>]*\brel\s*=\s*(?:["'][^"']*\bstylesheet\b[^"']*["']|stylesheet\b)/i.test(
                  updatedPage,
                );
                if (!hasLinkedCss) {
                  const autoCssTag =
                    hasCss && cssPath
                      ? `<link rel="stylesheet" href="/${cssPath}" />`
                      : extraCssFiles.map((cf) => `<link rel="stylesheet" href="/${cf.path}" />`).join('\n  ');
                  if (autoCssTag) {
                    updatedPage = /<\/head>/i.test(updatedPage)
                      ? updatedPage.replace(/<\/head>/i, `  ${autoCssTag}\n</head>`)
                      : `<head>${autoCssTag}</head>\n${updatedPage}`;
                  }
                }
                if (bundleRes.usesTailwind && !/cdn\.tailwindcss\.com/i.test(updatedPage)) {
                  const twTag = buildTailwindCdnTag(bundleRes.tailwindDarkMode);
                  updatedPage = /<\/head>/i.test(updatedPage)
                    ? updatedPage.replace(/<\/head>/i, `  ${twTag}\n</head>`)
                    : updatedPage;
                }
                if (updatedPage !== pageHtml) {
                  const buf = Buffer.from(updatedPage, 'utf8');
                  fileMap.set(f.path.toLowerCase(), {
                    buffer: buf,
                    contentType: 'text/html; charset=utf-8',
                    etag: makeLocalAssetEtag(buf),
                  });
                } else {
                  fileMap.set(f.path.toLowerCase(), makeTextEntry(f));
                }
              }
            } else {
              fileMap.set(f.path.toLowerCase(), makeTextEntry(f));
            }
          }

          if (requestedEntry && fileMap.has(requestedEntry.toLowerCase()) && /\.html?$/i.test(requestedEntry)) {
            entryHtmlPath = requestedEntry.toLowerCase();
          } else {
            entryHtmlPath = targetHtmlKey;
          }
        }
      } else {
        for (const f of incomingList) {
          if (f.isBinary) {
            handleBinaryEntry(f);
          } else {
            fileMap.set(f.path.toLowerCase(), makeTextEntry(f));
          }
        }

        const cssFiles = incomingList.filter((f) => !f.isBinary && /\.css$/i.test(f.path));
        const jsFiles = incomingList.filter(
          (f) =>
            !f.isBinary &&
            /\.(m?js)$/i.test(f.path) &&
            !/(^|\/)(vite|tailwind|postcss|vitest|playwright|next|eslint)\.config\./i.test(f.path),
        );
        const primaryJsFile =
          jsFiles.find((f) => /(^|\/)(script|app|main|index)\.m?js$/i.test(f.path)) || jsFiles[0];

        const ensureHtmlAutoLinks = (rawDoc: string): string => {
          let doc = rawDoc;
          if (!/<head\b/i.test(doc)) {
            if (/<html\b[^>]*>/i.test(doc)) {
              doc = doc.replace(/<html\b[^>]*>/i, (m) => `${m}\n<head></head>`);
            } else if (/<body\b[^>]*>/i.test(doc)) {
              doc = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n</head>\n${doc}\n</html>`;
            } else {
              doc = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n</head>\n<body>\n${doc}\n</body>\n</html>`;
            }
          }
          if (!/<body\b/i.test(doc)) {
            doc = doc.replace(/<\/head>/i, '</head>\n<body></body>');
          }

          const hasLinkedLocalCss = (() => {
            const links = doc.matchAll(/<link\b([^>]*)>/gi);
            for (const m of links) {
              const attrs = m[1] || '';
              if (!/\brel\s*=\s*(?:["'][^"']*\bstylesheet\b[^"']*["']|stylesheet\b)/i.test(attrs)) continue;
              const hrefM = attrs.match(/\bhref\s*=\s*["']([^"']+)["']|\bhref\s*=\s*([^\s/>]+)/i);
              const href = (hrefM?.[1] || hrefM?.[2] || '').trim();
              if (href && !/^(https?:)?\/\//i.test(href)) return true;
            }
            return false;
          })();

          if (!hasLinkedLocalCss && cssFiles.length > 0) {
            const linkTags = cssFiles
              .map((cf) => `<link rel="stylesheet" href="/${cf.path}" />`)
              .join('\n  ');
            doc = /<\/head>/i.test(doc)
              ? doc.replace(/<\/head>/i, `  ${linkTags}\n</head>`)
              : `<head>${linkTags}</head>\n${doc}`;
          }

          const hasLinkedLocalJs = (() => {
            const scripts = doc.matchAll(/<script\b([^>]*)>/gi);
            for (const m of scripts) {
              const attrs = m[1] || '';
              const srcM = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']|\bsrc\s*=\s*([^\s>]+)/i);
              const src = (srcM?.[1] || srcM?.[2] || '').trim();
              if (src && !/^(https?:)?\/\//i.test(src)) return true;
            }
            return false;
          })();

          if (!hasLinkedLocalJs && primaryJsFile) {
            const isMod = /\b(?:import|export)\s+(?:[\w*{]|\(|['"])/.test(primaryJsFile.content);
            const scriptTag = isMod
              ? `<script type="module" src="/${primaryJsFile.path}"></script>`
              : `<script src="/${primaryJsFile.path}"></script>`;
            doc = /<\/body>/i.test(doc)
              ? doc.replace(/<\/body>/i, `  ${scriptTag}\n</body>`)
              : `${doc}\n${scriptTag}`;
          }

          const cssHasTailwind = cssFiles.some((f) =>
            /@import\s+['"]tailwindcss|@tailwind\s+|@theme\b/i.test(f.content),
          );
          if (cssHasTailwind && !/cdn\.tailwindcss\.com/i.test(doc)) {
            const twTag = buildTailwindCdnTag(detectTailwindDarkMode(incomingList));
            doc = doc.replace(/<\/head>/i, `  ${twTag}\n</head>`);
          }
          return doc;
        };

        if (requestedEntry && fileMap.has(requestedEntry.toLowerCase()) && /\.html?$/i.test(requestedEntry)) {
          entryHtmlPath = requestedEntry.toLowerCase();
        } else if (fileMap.has('index.html')) {
          entryHtmlPath = 'index.html';
        } else {
          const firstHtml = incomingList.find((f) => !f.isBinary && /\.html?$/i.test(f.path));
          if (firstHtml) {
            entryHtmlPath = firstHtml.path.toLowerCase();
          } else if (cssFiles.length > 0 || jsFiles.length > 0) {
            const indexDoc = ensureHtmlAutoLinks(
              '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>Workspace Preview</title>\n</head>\n<body>\n  <div id="root"></div>\n  <div id="app"></div>\n</body>\n</html>',
            );
            const idxBuf = Buffer.from(indexDoc, 'utf8');
            fileMap.set('index.html', {
              buffer: idxBuf,
              contentType: 'text/html; charset=utf-8',
              etag: makeLocalAssetEtag(idxBuf),
            });
            entryHtmlPath = 'index.html';
          } else {
            const escHtml = (s: string) =>
              String(s || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
            const readmeFile =
              incomingList.find((f) => !f.isBinary && /^readme\.mdx?$/i.test(f.path)) ||
              incomingList.find((f) => !f.isBinary && /\/readme\.mdx?$/i.test(f.path)) ||
              incomingList.find((f) => !f.isBinary && /\.mdx?$/i.test(f.path));
            const readmeSection = readmeFile
              ? `<section class="card doc">${renderSafeMarkdownToHtml(readmeFile.content)}</section>`
              : '';
            const imageFiles = incomingList.filter((f) =>
              /\.(?:png|jpe?g|gif|webp|svg|avif)$/i.test(f.path),
            );
            const gallerySection =
              imageFiles.length > 0
                ? `<section class="card"><h3>Media Assets (${imageFiles.length})</h3><div class="grid">${imageFiles
                    .slice(0, 12)
                    .map(
                      (f) =>
                        `<a class="thumb" href="./${encodeURI(f.path)}"><img src="./${encodeURI(f.path)}" alt="${escHtml(f.path)}" loading="lazy" /><span>${escHtml(f.path.split('/').pop() || f.path)}</span></a>`,
                    )
                    .join('')}</div></section>`
                : '';
            const summaryItems = incomingList
              .slice(0, 80)
              .map(
                (f) =>
                  `<li><a href="./${encodeURI(f.path)}">${escHtml(f.path)}</a></li>`,
              )
              .join('');
            const indexDoc = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${readmeFile ? escHtml(readmeFile.path) : 'Workspace Files'}</title><style>:root{color-scheme:light dark;--bg:#f8fafc;--card:#ffffff;--fg:#0f172a;--muted:#475569;--border:#e2e8f0;--link:#2563eb;--code:#f1f5f9}@media(prefers-color-scheme:dark){:root{--bg:#09090b;--card:#18181b;--fg:#f4f4f5;--muted:#a1a1aa;--border:#27272a;--link:#60a5fa;--code:#27272a}}*{box-sizing:border-box}body{margin:0;padding:28px 18px;background:var(--bg);color:var(--fg);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6}.wrap{max-width:860px;margin:0 auto;display:grid;gap:18px}.card{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:22px 24px}.card h3{margin:0 0 12px;font-size:14px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}a{color:var(--link);text-decoration:none}a:hover{text-decoration:underline}.doc h1,.doc h2,.doc h3{margin-top:1.2em;line-height:1.3}.doc h1:first-child{margin-top:0}.doc pre{background:var(--code);padding:12px 14px;border-radius:8px;overflow:auto;font-size:13px}.doc code{background:var(--code);padding:2px 5px;border-radius:5px;font-size:.9em}.doc pre code{background:none;padding:0}.doc blockquote{margin:12px 0;padding:6px 14px;border-left:3px solid var(--border);color:var(--muted)}.doc table{width:100%;border-collapse:collapse;margin:12px 0;font-size:14px}.doc th,.doc td{border:1px solid var(--border);padding:7px 10px;text-align:left}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px}.thumb{display:flex;flex-direction:column;gap:6px;border:1px solid var(--border);border-radius:8px;padding:8px;background:var(--bg);font-size:12px;color:var(--muted)}.thumb img{width:100%;height:90px;object-fit:cover;border-radius:6px}.thumb span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}ul.files{margin:0;padding-left:18px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:4px 16px;font-size:13px}</style></head><body><main class="wrap">${readmeSection}${gallerySection}<section class="card"><h3>Workspace Files (${incomingList.length})</h3><ul class="files">${summaryItems}</ul></section></main></body></html>`;
            const idxBuf = Buffer.from(indexDoc, 'utf8');
            fileMap.set('index.html', {
              buffer: idxBuf,
              contentType: 'text/html; charset=utf-8',
              etag: makeLocalAssetEtag(idxBuf),
            });
            entryHtmlPath = 'index.html';
          }
        }

        for (const f of incomingList) {
          if (f.isBinary || !/\.html?$/i.test(f.path)) continue;
          const key = f.path.toLowerCase();
          const enhanced = ensureHtmlAutoLinks(f.content);
          if (enhanced !== f.content) {
            const buf = Buffer.from(enhanced, 'utf8');
            fileMap.set(key, {
              buffer: buf,
              contentType: 'text/html; charset=utf-8',
              etag: makeLocalAssetEtag(buf),
            });
          }
        }
      }

      pruneLocalPreviewSessions();
      const token = requestedToken || crypto.randomBytes(12).toString('hex');
      localPreviewSessions.set(token, {
        files: fileMap,
        assetSignatures: nextSignatures,
        textContents: nextTextContents,
        textSignatures: nextTextSignatures,
        pendingChunks: new Map(),
        lazyHtmlPages,
        rawBundleFiles: hasSecondaryLazyBundles
          ? incomingList.map((f) =>
              f.isBinary
                ? { path: f.path, content: '', isBinary: true }
                : { path: f.path, content: f.content, isBinary: false },
            )
          : undefined,
        secondaryBundleCounter: 0,
        entryHtmlPath,
        updatedAt: Date.now(),
      });

      res.json({
        token,
        previewUrl:
          entryHtmlPath && entryHtmlPath !== 'index.html'
            ? `/local-preview/${token}/${entryHtmlPath}`
            : `/local-preview/${token}/`,
        fileCount: fileMap.size + missingBinaryPaths.length,
        entryHtmlPath,
        missingBinaryPaths,
        ...(buildError ? { buildError } : {}),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to start local preview server.',
      });
    }
  });

  app.post(
    '/api/local-run/upload-chunk',
    express.raw({ type: 'application/octet-stream', limit: '8mb' }),
    (req, res) => {
      if (!validateMutationOrigin(req)) {
        res.status(403).json({ error: 'Invalid request origin.' });
        return;
      }
      const token = typeof req.query.token === 'string' ? req.query.token : '';
      const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
      const signature = typeof req.query.signature === 'string' ? req.query.signature.slice(0, 200) : '';
      const chunkIndex = Number(req.query.chunkIndex);
      const totalChunks = Number(req.query.totalChunks);

      if (!/^[a-f0-9]{24}$/.test(token)) {
        res.status(400).json({ error: 'Invalid preview session token.' });
        return;
      }
      const session = localPreviewSessions.get(token);
      if (!session) {
        res.status(404).json({ error: 'Local preview session expired.' });
        return;
      }
      const cleanPath = sanitizeDeployRelativePath(rawPath);
      if (!cleanPath || isIgnoredDeployPath(cleanPath)) {
        res.status(400).json({ error: 'Invalid asset path.' });
        return;
      }
      if (
        !Number.isInteger(chunkIndex) ||
        !Number.isInteger(totalChunks) ||
        totalChunks < 1 ||
        totalChunks > 80 ||
        chunkIndex < 0 ||
        chunkIndex >= totalChunks
      ) {
        res.status(400).json({ error: 'Invalid chunk indices.' });
        return;
      }
      const chunkBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const key = cleanPath.toLowerCase();
      session.updatedAt = Date.now();

      if (chunkIndex === 0) {
        session.pendingChunks.set(key, [chunkBuf]);
      } else {
        const list = session.pendingChunks.get(key) || [];
        list[chunkIndex] = chunkBuf;
        session.pendingChunks.set(key, list);
      }

      if (chunkIndex === totalChunks - 1) {
        const list = session.pendingChunks.get(key) || [chunkBuf];
        session.pendingChunks.delete(key);
        const merged = Buffer.concat(list.map((b) => b || Buffer.alloc(0)));
        if (merged.byteLength > 155_000_000) {
          res.status(413).json({ error: 'Asset exceeds 150 MB binary limit.' });
          return;
        }
        session.files.set(key, {
          buffer: merged,
          contentType: getContentTypeForFile(cleanPath),
          etag: makeLocalAssetEtag(merged, signature),
        });
        if (signature) {
          session.assetSignatures.set(key, signature);
        }
      }

      res.json({ ok: true, chunkIndex, totalChunks });
    },
  );

  const serveLocalPreviewAsset = async (req: express.Request, res: express.Response) => {
    const token = typeof req.params.token === 'string' ? req.params.token : '';
    if (!/^[a-f0-9]{24}$/.test(token)) {
      res.status(404).send('Local preview session not found.');
      return;
    }

    let rawRel = typeof req.params[0] === 'string' ? req.params[0] : '';
    try {
      rawRel = decodeURIComponent(rawRel);
    } catch {
      // keep rawRel if malformed percent encoding
    }

    const realInfo = getRealPreviewWorkspaceInfo(token);
    if (realInfo && realInfo.phase === 'ready') {
      if (realInfo.devPort) {
        proxyToRealDevServer(token, rawRel, req, res);
        return;
      }
      if (realInfo.outputDir) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.status(405).type('text/plain').send('Method not allowed on static build.');
          return;
        }
        const realHit = resolveRealStaticFile(token, rawRel);
        if (!realHit) {
          res.status(404).type('text/plain').send('Asset not found in real build output.');
          return;
        }
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Access-Control-Allow-Origin', '*');
        if (realHit.contentType.startsWith('text/html')) {
          res.setHeader('Cache-Control', 'no-store');
          const prefix = `/local-preview/${token}/`;
          const realBridge = `<script>(function(){var pre="/local-preview/"+${JSON.stringify(token)};function rw(u){if(typeof u!=="string")return u;if(u.charAt(0)==="/"&&u.charAt(1)!=="/"&&u.indexOf("/local-preview/")!==0&&u.indexOf("/api/")!==0){return pre+u}return u}function rwHist(u){try{if(typeof u==="string"){if(u.charAt(0)==="/"&&u.charAt(1)!=="/"&&u.indexOf("/local-preview/")!==0&&u.indexOf("/api/")!==0){return pre+u}if(/^https?:\\/\\//i.test(u)){var p=new URL(u);if(p.origin===window.location.origin&&p.pathname.indexOf("/local-preview/")!==0&&p.pathname.indexOf("/api/")!==0){return pre+p.pathname+p.search+p.hash}}}else if(u&&typeof u.pathname==="string"&&u.origin===window.location.origin&&u.pathname.indexOf("/local-preview/")!==0&&u.pathname.indexOf("/api/")!==0){return pre+u.pathname+u.search+u.hash}}catch(e){}return u}if(window.history){["pushState","replaceState"].forEach(function(fn){var orig=window.history[fn];if(typeof orig==="function"){window.history[fn]=function(s,t,u){try{if(arguments.length>=3&&u!==undefined&&u!==null){return orig.call(this,s,t,rwHist(u))}}catch(e){}return orig.apply(this,arguments)}}})}if(typeof window.fetch==="function"){var origF=window.fetch.bind(window);window.fetch=function(input,init){try{if(typeof input==="string"){input=rw(input)}else if(typeof Request!=="undefined"&&input instanceof Request){var nu=rw(input.url);if(nu!==input.url){input=new Request(nu,input)}}}catch(e){}return origF(input,init)}}if(window.parent&&window.parent!==window){var post=function(l,a){try{var m=[].slice.call(a).map(function(x){if(typeof x==="string")return x;if(x&&typeof x==="object"&&typeof x.message==="string"){return(x.name?x.name+": ":"")+x.message+(x.stack?"\\n"+String(x.stack).split("\\n").slice(0,4).join("\\n"):"")}try{return JSON.stringify(x)}catch(e){return String(x)}}).join(" ");if(m)window.parent.postMessage({type:"draftline-preview-console",level:l,message:m.slice(0,1800)},"*")}catch(e){}};["log","info","warn","error"].forEach(function(l){var o=console[l];if(typeof o==="function")console[l]=function(){post(l,arguments);return o.apply(console,arguments)}});window.addEventListener("error",function(ev){if(ev&&ev.error){post("error",[ev.error]);return}if(ev&&ev.message){post("error",[ev.message+(ev.filename?" ("+ev.filename+":"+ev.lineno+")":"")])}},true);window.addEventListener("unhandledrejection",function(ev){post("error",[ev&&ev.reason?ev.reason:"Unhandled promise rejection"])})}})();</script>`;
          let html = fs
            .readFileSync(realHit.filePath, 'utf8')
            .replace(/<base\b[^>]*>/gi, '')
            .replace(
              /(\b(?:href|src|action|poster|data-src)\s*=\s*["'])\/(?!\/|local-preview\/)([^"']*)(["'])/gi,
              `$1${prefix}$2$3`,
            );
          if (/<head\b[^>]*>/i.test(html)) {
            html = html.replace(/<head\b[^>]*>/i, (m) => `${m}\n${realBridge}`);
          } else {
            html = `${realBridge}\n${html}`;
          }
          res.type(realHit.contentType).send(html);
          return;
        }
        res.setHeader('Cache-Control', 'private, max-age=60');
        res.type(realHit.contentType).sendFile(realHit.filePath);
        return;
      }
    }

    const session = localPreviewSessions.get(token);
    if (!session) {
      res.status(404).send('Local preview session expired. Click Reload Local Server to refresh.');
      return;
    }
    session.updatedAt = Date.now();
    const cleanRel = sanitizeDeployRelativePath(rawRel).toLowerCase();
    const entryDir = session.entryHtmlPath.includes('/')
      ? session.entryHtmlPath.slice(0, session.entryHtmlPath.lastIndexOf('/') + 1)
      : '';

    let refererDir = '';
    const referer = req.get('referer') || '';
    const refMarker = `/local-preview/${token}/`;
    const refIdx = referer.indexOf(refMarker);
    if (refIdx >= 0) {
      let refRaw = referer.slice(refIdx + refMarker.length).split('?')[0].split('#')[0];
      try {
        refRaw = decodeURIComponent(refRaw);
      } catch {
        // ignore
      }
      const refRel = sanitizeDeployRelativePath(refRaw).toLowerCase();
      if (refRel.includes('/')) {
        refererDir = refRel.slice(0, refRel.lastIndexOf('/') + 1);
      }
    }

    const buildCandidates = (rel: string): string[] => [
      rel,
      `public/${rel}`,
      `${rel}.html`,
      `public/${rel}.html`,
      `${rel}.htm`,
      `${rel}.js`,
      `${rel}.mjs`,
      `${rel}.css`,
      `${rel}/index.html`,
      `public/${rel}/index.html`,
      `${rel}/index.htm`,
      `${rel}/index.js`,
      `${rel}/index.mjs`,
    ];

    const candidates: string[] = [];
    const strippedForms: string[] = [];
    if (!cleanRel) {
      candidates.push(session.entryHtmlPath, 'index.html', 'index.htm');
    } else {
      candidates.push(...buildCandidates(cleanRel));
      if (refererDir) {
        candidates.push(...buildCandidates(`${refererDir}${cleanRel}`));
        if (cleanRel.startsWith(refererDir)) {
          const s = cleanRel.slice(refererDir.length);
          if (s) {
            strippedForms.push(s);
            candidates.push(...buildCandidates(s));
            if (entryDir) candidates.push(...buildCandidates(`${entryDir}${s}`));
          }
        }
      }
      if (entryDir) {
        candidates.push(...buildCandidates(`${entryDir}${cleanRel}`));
        if (cleanRel.startsWith(entryDir)) {
          const s = cleanRel.slice(entryDir.length);
          if (s) {
            strippedForms.push(s);
            candidates.push(...buildCandidates(s));
          }
        }
      }
    }

    let matched: LocalPreviewFileEntry | undefined;
    let matchedKey: string | null = null;
    for (const candidate of candidates) {
      const hit = session.files.get(candidate);
      if (hit) {
        matched = hit;
        matchedKey = candidate;
        break;
      }
    }

    // Suffix fallback across nested workspace folders (e.g. Frontend/about.html)
    if (!matched && cleanRel) {
      const suffixRoots = [cleanRel, ...strippedForms];
      const baseName = cleanRel.split('/').pop() || '';
      if (baseName && baseName.includes('.') && !suffixRoots.includes(baseName)) {
        suffixRoots.push(baseName);
      }
      for (const rootForm of suffixRoots) {
        const suffixCandidates = buildCandidates(rootForm);
        for (const suffix of suffixCandidates) {
          const dotSlashSuffix = `/${suffix}`;
          for (const [fileKey, fileVal] of session.files.entries()) {
            if (fileKey === suffix || fileKey.endsWith(dotSlashSuffix)) {
              matched = fileVal;
              matchedKey = fileKey;
              break;
            }
          }
          if (matched) break;
        }
        if (matched) break;
      }
    }

    // SPA client-side route fallback (e.g. /dashboard, /pricing without file extension)
    if (!matched && cleanRel && !cleanRel.split('/').pop()?.includes('.')) {
      const accept = req.get('accept') || '';
      if (!accept || accept.includes('text/html') || accept.includes('*/*')) {
        if (session.files.has(session.entryHtmlPath)) {
          matched = session.files.get(session.entryHtmlPath);
          matchedKey = session.entryHtmlPath;
        } else if (session.files.has('index.html')) {
          matched = session.files.get('index.html');
          matchedKey = 'index.html';
        }
      }
    }

    if (!matched) {
      res.status(404).type('text/plain').send('File not found in local workspace.');
      return;
    }

    // Lazily bundle secondary HTML pages on first visit so initial Local Server startup stays fast
    if (matchedKey && session.lazyHtmlPages.has(matchedKey) && session.rawBundleFiles) {
      const origHtmlPath = session.lazyHtmlPages.get(matchedKey)!;
      session.lazyHtmlPages.delete(matchedKey);
      const rawHtml = session.textContents.get(matchedKey) || '';
      try {
        const subRes = await bundleWorkspaceForPreview(session.rawBundleFiles, origHtmlPath);
        if (subRes.ok) {
          session.secondaryBundleCounter += 1;
          const idx = session.secondaryBundleCounter;
          const subHasJs = Boolean(subRes.jsCode.trim());
          const subHasCss = Boolean(subRes.cssCode.trim());
          const subJsPath = subHasJs ? `assets/page-${idx}.bundle.js` : null;
          const subCssPath = subHasCss ? `assets/page-${idx}.bundle.css` : null;
          const subProdHtml = buildProductionHtmlFromBundle(
            rawHtml,
            subRes,
            subCssPath ? `/${subCssPath}` : null,
            subJsPath ? `/${subJsPath}` : null,
          );
          const subHtmlBuf = Buffer.from(subProdHtml, 'utf8');
          const subHtmlEntry: LocalPreviewFileEntry = {
            buffer: subHtmlBuf,
            contentType: 'text/html; charset=utf-8',
            etag: makeLocalAssetEtag(subHtmlBuf),
          };
          session.files.set(matchedKey, subHtmlEntry);
          matched = subHtmlEntry;
          if (subHasJs && subJsPath) {
            const subJsBuf = Buffer.from(subRes.jsCode, 'utf8');
            session.files.set(subJsPath, {
              buffer: subJsBuf,
              contentType: 'application/javascript; charset=utf-8',
              etag: makeLocalAssetEtag(subJsBuf),
            });
          }
          if (subHasCss && subCssPath) {
            const subCssBuf = Buffer.from(subRes.cssCode, 'utf8');
            session.files.set(subCssPath, {
              buffer: subCssBuf,
              contentType: 'text/css; charset=utf-8',
              etag: makeLocalAssetEtag(subCssBuf),
            });
          }
        }
      } catch {
        // Keep the pre-stored HTML entry if lazy bundling fails
      }
    }

    const previewPrefix = `/local-preview/${token}/`;
    const rewriteRootRelativeLocation = (code: string): string =>
      code.replace(
        /(\b(?:(?:window|document|self)\s*\.\s*)?location(?:\s*\.\s*(?:href|pathname|assign|replace))?\s*(?:=|\()\s*)(['"])\/(?!\/|local-preview\/|api\/)([^'"]*)\2/g,
        `$1$2${previewPrefix}$3$2`,
      );

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (matched.contentType.startsWith('text/html')) {
      res.setHeader('Cache-Control', 'no-store');
      const bridgeScript =
        `<script>(function(){var tok=${JSON.stringify(token)};var pre="/local-preview/"+tok;function rw(u){if(typeof u!=="string")return u;if(u.charAt(0)==="/"&&u.charAt(1)!=="/"&&u.indexOf("/local-preview/")!==0&&u.indexOf("/api/")!==0){return pre+u}return u}function rwHist(u){try{if(typeof u==="string"){if(u.charAt(0)==="/"&&u.charAt(1)!=="/"&&u.indexOf("/local-preview/")!==0&&u.indexOf("/api/")!==0){return pre+u}if(/^https?:\\/\\//i.test(u)){var parsed=new URL(u);if(parsed.origin===window.location.origin&&parsed.pathname.indexOf("/local-preview/")!==0&&parsed.pathname.indexOf("/api/")!==0){return pre+parsed.pathname+parsed.search+parsed.hash}}}else if(u&&typeof u.pathname==="string"&&u.origin===window.location.origin&&u.pathname.indexOf("/local-preview/")!==0&&u.pathname.indexOf("/api/")!==0){return pre+u.pathname+u.search+u.hash}}catch(e){}return u}if(window.history){["pushState","replaceState"].forEach(function(fn){var orig=window.history[fn];if(typeof orig==="function"){window.history[fn]=function(state,title,url){try{if(arguments.length>=3&&url!==undefined&&url!==null){return orig.call(this,state,title,rwHist(url))}}catch(e){}return orig.apply(this,arguments)}}})}if(typeof window.fetch==="function"){var origF=window.fetch.bind(window);window.fetch=function(input,init){try{if(typeof input==="string"){input=rw(input)}else if(typeof Request!=="undefined"&&input instanceof Request){var nu=rw(input.url);if(nu!==input.url){input=new Request(nu,input)}}}catch(e){}return origF(input,init)}}if(typeof XMLHttpRequest!=="undefined"&&XMLHttpRequest.prototype&&XMLHttpRequest.prototype.open){var origOpen=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){try{if(typeof u==="string"){var a=[].slice.call(arguments);a[1]=rw(u);return origOpen.apply(this,a)}}catch(e){}return origOpen.apply(this,arguments)}}if(typeof HTMLImageElement!=="undefined"&&HTMLImageElement.prototype){var imgDesc=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,"src");if(imgDesc&&imgDesc.set&&imgDesc.get){Object.defineProperty(HTMLImageElement.prototype,"src",{configurable:true,enumerable:true,get:function(){return imgDesc.get.call(this)},set:function(v){imgDesc.set.call(this,typeof v==="string"?rw(v):v)}})}}function patchEl(el){if(!el||el.nodeType!==1||!el.getAttribute)return;var tag=el.tagName?el.tagName.toUpperCase():"";if(tag==="IMG"||tag==="VIDEO"||tag==="AUDIO"||tag==="SOURCE"||tag==="SCRIPT"||tag==="IFRAME"){var s=el.getAttribute("src");var ns=rw(s);if(ns!==s)el.setAttribute("src",ns)}if(tag==="VIDEO"){var p=el.getAttribute("poster");var np=rw(p);if(np!==p)el.setAttribute("poster",np)}if(tag==="LINK"||tag==="A"){var h=el.getAttribute("href");var nh=rw(h);if(nh!==h)el.setAttribute("href",nh)}if(tag==="FORM"){var act=el.getAttribute("action");var nact=rw(act);if(nact!==act)el.setAttribute("action",nact)}}function walk(n){if(!n||n.nodeType!==1)return;patchEl(n);if(n.querySelectorAll){var q=n.querySelectorAll("img[src],video[src],video[poster],audio[src],source[src],script[src],iframe[src],link[href],a[href],form[action]");for(var i=0;i<q.length;i++)patchEl(q[i])}}if(typeof MutationObserver!=="undefined"){var startObs=function(){walk(document.documentElement);try{var obs=new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];if(m.type==="attributes"){patchEl(m.target)}else if(m.addedNodes){for(var j=0;j<m.addedNodes.length;j++)walk(m.addedNodes[j])}}});obs.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["src","poster","href","action"]})}catch(e){}};if(document.readyState==="loading"){window.addEventListener("DOMContentLoaded",startObs)}else{startObs()}}window.addEventListener("click",function(e){if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;var n=e.target;var el=n&&n.nodeType===1?n:(n&&n.parentElement?n.parentElement:null);if(!el||!el.closest)return;var a=el.closest("a[href]");if(!a||a.hasAttribute("download"))return;var href=(a.getAttribute("href")||"").trim();if(href.charAt(0)==="/"&&href.charAt(1)!=="/"&&href.indexOf("/local-preview/")!==0&&href.indexOf("/api/")!==0){e.preventDefault();window.location.assign(pre+href)}},false);window.addEventListener("submit",function(e){if(e.defaultPrevented)return;var f=e.target;if(!f||!f.getAttribute)return;var act=(f.getAttribute("action")||"").trim();if(act.charAt(0)==="/"&&act.charAt(1)!=="/"&&act.indexOf("/local-preview/")!==0&&act.indexOf("/api/")!==0){f.setAttribute("action",pre+act)}},false);if(!window.parent||window.parent===window)return;var getSrcSnippet=function(stk){try{if(!stk||!document.querySelectorAll)return"";var re=new RegExp(pre.replace(/[.*+?^\\$\\{\\}()|[\\]\\\\]/g,"\\\\$&")+"(?:/[^?:\\\\s]*)?(?:\\\\?[^#:\\\\s]*)?(?:#[^:\\\\s]*)?:(\\\\d+):(\\\\d+)","g");var scs=document.querySelectorAll("script[data-line-offset]");var m;while((m=re.exec(stk))!==null){var lineNo=parseInt(m[1],10);var colNo=parseInt(m[2],10);if(!(lineNo>0))continue;for(var i=0;i<scs.length;i++){var off=parseInt(scs[i].getAttribute("data-line-offset")||"0",10);var ls=(scs[i].textContent||"").split("\\n");if(off>0&&lineNo>=off&&lineNo<off+ls.length){var idx=lineNo-off;var out=[];for(var k=Math.max(0,idx-1);k<=Math.min(ls.length-1,idx+1);k++){var start=(k===idx&&colNo>160)?Math.max(0,colNo-100):0;var text=(ls[k]||"").replace(/\\r$/,"").slice(start,start+220);var ln=(k===idx?"> ":"  ")+(off+k)+" | "+text;out.push(ln);if(k===idx&&colNo>0){var cp=colNo-1-start;if(cp>=0&&cp<=220){out.push(" ".repeat(String(off+k).length+5+cp)+"^")}}}return"\\n"+out.join("\\n")}}}}catch(e){}return""};var fmtErr=function(err){try{if(!err)return"Error";var head=(err.name?err.name+": ":"")+(err.message||String(err));var stkLines=err.stack?String(err.stack).split("\\n").slice(0,5):[];var snip=getSrcSnippet(err.stack||"");if(stkLines.length&&stkLines[0].indexOf(err.message||"")!==-1){return([stkLines[0]+snip].concat(stkLines.slice(1))).join("\\n").slice(0,1500)}return(head+snip+(stkLines.length?"\\n"+stkLines.join("\\n"):"")).slice(0,1500)}catch(e){return String(err)}};var fmtArg=function(x){if(typeof x==="string")return x;if(x&&typeof x==="object"&&(x instanceof Error||(typeof x.message==="string"&&typeof x.stack==="string")))return fmtErr(x);try{var js=JSON.stringify(x);if(js==="{}"&&x&&typeof x.toString==="function"){var ts=x.toString();if(ts&&ts!=="[object Object]")return ts}return js}catch(e){return String(x)}};var s=function(l,a){try{var m=[].slice.call(a).map(fmtArg).join(" ");if(m)window.parent.postMessage({type:"draftline-preview-console",level:l,message:m.slice(0,1800)},"*")}catch(e){}};var diagScript=function(el){try{var label=el.getAttribute("data-local-bundle")||"inline module";var src=el.getAttribute("src");var fn=window.fetch;if(typeof fn!=="function"){s("error",["Failed to load script: "+(src||label)]);return}if(src){fn(src,{credentials:"same-origin"}).then(function(r){var ct=(r.headers.get("content-type")||"");s("error",["Failed to load script: "+src+" (HTTP "+r.status+(ct?", "+ct:"")+")"])}).catch(function(e){s("error",["Failed to load script: "+src+" ("+(e&&e.message?e.message:"network/CORS error")+")"])});return}var imap={};try{var imEl=document.querySelector('script[type="importmap"]');if(imEl)imap=(JSON.parse(imEl.textContent||"{}").imports)||{}}catch(e){}var resolveSpec=function(sp){if(imap[sp])return imap[sp];var best="";for(var k in imap){if(k.charAt(k.length-1)==="/"&&sp.indexOf(k)===0&&k.length>best.length)best=k}if(best)return imap[best]+sp.slice(best.length);return sp};var code=el.textContent||"";var re=/(?:\\bfrom\\s*|\\bimport\\s*\\(\\s*|\\bimport\\s+)["']([^"'\\n\\r]+)["']/g;var seen={};var specs=[];var m;while((m=re.exec(code))&&specs.length<25){var sp=m[1];if(!sp||seen[sp])continue;seen[sp]=1;specs.push(sp)}if(!specs.length){s("error",["Failed to execute "+label+" (no imports found; check browser console)"]);return}var checks=specs.map(function(sp){var url=resolveSpec(sp);var isAbs=/^https?:\\/\\//i.test(url);if(!isAbs&&url.charAt(0)!=="/")return Promise.resolve({sp:sp,url:url,bad:true,why:"unmapped bare specifier"});var opts={credentials:isAbs?"omit":"same-origin"};return fn(url,opts).then(function(r){var ct=(r.headers.get("content-type")||"").toLowerCase();var badMime=ct.indexOf("text/html")>=0||ct.indexOf("text/css")>=0;if(!r.ok||badMime)return{sp:sp,url:url,bad:true,why:"HTTP "+r.status+(ct?", "+ct:"")};return{sp:sp,url:url,bad:false}}).catch(function(e){return{sp:sp,url:url,bad:true,why:(e&&e.message?e.message:"network/CORS error")}})});Promise.all(checks).then(function(res){var bad=res.filter(function(x){return x.bad});if(bad.length){bad.forEach(function(b){s("error",["Module import failed ("+label+"): "+b.sp+" -> "+b.url+" ("+b.why+")"])})}else{s("error",["Failed to load "+label+" (checked "+res.length+" imports OK; likely parse/MIME/CDN sub-import error)"])}})}catch(e){s("error",["Failed to load script: "+(el.src||el.getAttribute("data-local-bundle")||"unknown resource")])}};["log","info","warn","error"].forEach(function(l){var o=console[l];if(typeof o==="function")console[l]=function(){s(l,arguments);return o.apply(console,arguments)}});window.addEventListener("error",function(ev){var t=ev&&ev.target;if(t&&t!==window&&t.tagName){var tag=String(t.tagName).toUpperCase();if(tag==="SCRIPT"){diagScript(t)}else if(tag==="LINK"){s("error",["Failed to load link: "+(t.href||"unknown resource")])}return}var loc=ev.lineno?" ("+(ev.filename||"inline")+":"+ev.lineno+(ev.colno?":"+ev.colno:"")+")":"";if(ev.error){var em=fmtErr(ev.error);s("error",[loc&&em.indexOf(ev.filename||"")<0?em+loc:em]);return}s("error",[(ev.message||"Runtime error")+loc])},true);window.addEventListener("unhandledrejection",function(ev){var r=ev&&ev.reason;s("error",[r&&typeof r==="object"&&(r instanceof Error||(typeof r.message==="string"&&typeof r.stack==="string"))?fmtErr(r):(r&&r.message?r.message:String(r))])})})();</script>`;
      let htmlStr = matched.buffer
        .toString('utf8')
        .replace(/<base\b[^>]*>/gi, '')
        .replace(
          /(\b(?:href|src|action|poster|data-src)\s*=\s*["'])\/(?!\/|local-preview\/)([^"']*)(["'])/gi,
          `$1/local-preview/${token}/$2$3`,
        )
        .replace(
          /(\bsrcset\s*=\s*["'])([^"']+)(["'])/gi,
          (_full, pre: string, list: string, post: string) => {
            const rwList = list
              .split(',')
              .map((part) => {
                const tr = part.trimStart();
                const lead = part.slice(0, part.length - tr.length);
                if (tr.startsWith('/') && !tr.startsWith('//') && !tr.startsWith('/local-preview/')) {
                  return `${lead}/local-preview/${token}/${tr.slice(1)}`;
                }
                return part;
              })
              .join(',');
            return `${pre}${rwList}${post}`;
          },
        )
        .replace(
          /url\(\s*(['"]?)\/(?!\/|local-preview\/)([^)'"]*)\1\s*\)/gi,
          `url($1/local-preview/${token}/$2$1)`,
        );
      htmlStr = rewriteRootRelativeLocation(htmlStr);

      const rewriteLocalJs = (rawJs: string): string =>
        rewriteRootRelativeLocation(
          rawJs.replace(
            /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])\/(?!\/|local-preview\/)([^'"]+)\2/g,
            `$1$2/local-preview/${token}/$3$2`,
          ),
        );
      const rewriteLocalCss = (rawCss: string): string =>
        rawCss.replace(
          /url\(\s*(['"]?)\/(?!\/|local-preview\/)([^)'"]*)\1\s*\)/gi,
          `url($1/local-preview/${token}/$2$1)`,
        );

      // Inline generated bundle CSS & JS directly into the served HTML document so auth-gated
      // preview proxies (and Firefox partitioned cookies inside nested iframes) cannot 302-redirect
      // <script type="module" src=".../assets/app.bundle.js"> to an HTML cookie-check page.
      const escapedPrefix = previewPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const inlineCssRe = new RegExp(
        `<link\\b[^>]*\\bhref\\s*=\\s*["']${escapedPrefix}(assets/(?:app|page-\\d+)\\.bundle\\.css)(?:\\?[^"']*)?["'][^>]*>`,
        'gi',
      );
      htmlStr = htmlStr.replace(inlineCssRe, (full, assetRel: string) => {
        const assetEntry = session.files.get(assetRel.toLowerCase());
        if (!assetEntry || assetEntry.buffer.byteLength > 2_000_000) return full;
        const safeCss = rewriteLocalCss(assetEntry.buffer.toString('utf8')).replace(
          /<\/style/gi,
          '<\\/style',
        );
        return `<style data-local-bundle="${assetRel}">\n${safeCss}\n</style>`;
      });

      const inlineJsRe = new RegExp(
        `<script\\b([^>]*)\\bsrc\\s*=\\s*["']${escapedPrefix}(assets/(?:app|page-\\d+)\\.bundle\\.js)(?:\\?[^"']*)?["']([^>]*)>\\s*<\\/script>`,
        'gi',
      );
      htmlStr = htmlStr.replace(inlineJsRe, (full, _pre: string, assetRel: string) => {
        const assetEntry = session.files.get(assetRel.toLowerCase());
        if (!assetEntry || assetEntry.buffer.byteLength > 6_000_000) return full;
        const safeJs = rewriteLocalJs(assetEntry.buffer.toString('utf8')).replace(
          /<\/script/gi,
          '<\\/script',
        );
        return `<script type="module" data-local-bundle="${assetRel}">\n${safeJs}\n</script>`;
      });

      // Also inline small non-bundled local CSS & JS (vanilla multi-file HTML/CSS/JS websites)
      // so auth-gated preview proxies cannot 302-redirect them to /__cookie_check.html.
      const htmlDir =
        matchedKey && matchedKey.includes('/')
          ? matchedKey.slice(0, matchedKey.lastIndexOf('/') + 1)
          : '';
      const lookupLocalSessionFile = (rawHref: string): { key: string; entry: LocalPreviewFileEntry } | null => {
        const trimmed = (rawHref || '').trim();
        if (
          !trimmed ||
          /^(?:https?:)?\/\//i.test(trimmed) ||
          /^(?:data|blob|mailto|tel|#):/i.test(trimmed) ||
          trimmed.startsWith('#')
        ) {
          return null;
        }
        const withoutQuery = trimmed.split(/[?#]/)[0];
        let dec = withoutQuery;
        try {
          dec = decodeURIComponent(withoutQuery);
        } catch {
          // keep raw
        }
        const isPreviewPrefixed = dec.startsWith(previewPrefix);
        let rel = isPreviewPrefixed ? dec.slice(previewPrefix.length) : dec;
        if (rel.startsWith('/')) {
          if (rel.startsWith('/api/')) return null;
          rel = rel.slice(1);
        } else if (!isPreviewPrefixed && htmlDir) {
          rel = path.posix.normalize(`${htmlDir}${rel}`);
        } else {
          rel = path.posix.normalize(rel);
        }
        const cleaned = sanitizeDeployRelativePath(rel).toLowerCase();
        if (!cleaned) return null;
        const direct = session.files.get(cleaned);
        if (direct) return { key: cleaned, entry: direct };
        const baseFallback = sanitizeDeployRelativePath(dec.replace(/^\/+/, '')).toLowerCase();
        if (baseFallback && baseFallback !== cleaned) {
          const hit = session.files.get(baseFallback);
          if (hit) return { key: baseFallback, entry: hit };
        }
        const pub = session.files.get(`public/${cleaned}`);
        if (pub) return { key: `public/${cleaned}`, entry: pub };
        return null;
      };

      const localLinkCssRe = /<link\b([^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*)>/gi;
      htmlStr = htmlStr.replace(localLinkCssRe, (full, attrs: string, rawHref: string) => {
        if (/\bdata-local-bundle\b/i.test(attrs)) return full;
        if (!/\brel\s*=\s*(?:["'][^"']*\bstylesheet\b[^"']*["']|stylesheet\b)/i.test(attrs)) {
          return full;
        }
        const hit = lookupLocalSessionFile(rawHref);
        if (!hit || !hit.entry.contentType.startsWith('text/css') || hit.entry.buffer.byteLength > 500_000) {
          return full;
        }
        const safeCss = rewriteLocalCss(hit.entry.buffer.toString('utf8')).replace(
          /<\/style/gi,
          '<\\/style',
        );
        return `<style data-local-inline="${hit.key.replace(/"/g, '&quot;')}">\n${safeCss}\n</style>`;
      });

      const localScriptRe = /<script\b([^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*)>\s*<\/script>/gi;
      htmlStr = htmlStr.replace(localScriptRe, (full, attrs: string, rawSrc: string) => {
        if (/\bdata-local-bundle\b/i.test(attrs) || /\bnomodule\b/i.test(attrs)) return full;
        const hit = lookupLocalSessionFile(rawSrc);
        if (
          !hit ||
          (!hit.entry.contentType.includes('javascript') && !/\.(?:m?js|cjs)$/i.test(hit.key)) ||
          hit.entry.buffer.byteLength > 1_500_000
        ) {
          return full;
        }
        const isMod =
          /\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs) || hit.key.endsWith('.mjs');
        const safeJs = rewriteLocalJs(hit.entry.buffer.toString('utf8')).replace(
          /<\/script/gi,
          '<\\/script',
        );
        const typeAttr = isMod ? ' type="module"' : '';
        return `<script${typeAttr} data-local-inline="${hit.key.replace(/"/g, '&quot;')}">\n${safeJs}\n</script>`;
      });

      // Ensure any remaining local-preview module scripts send session cookies inside nested iframes
      const localModuleScriptRe = new RegExp(
        `(<script\\b(?![^>]*\\bcrossorigin\\b)[^>]*\\btype\\s*=\\s*["']module["'][^>]*\\bsrc\\s*=\\s*["']${escapedPrefix}[^"']*["'][^>]*)(>)`,
        'gi',
      );
      htmlStr = htmlStr.replace(localModuleScriptRe, '$1 crossorigin="use-credentials"$2');
      const localModuleScriptAltRe = new RegExp(
        `(<script\\b(?![^>]*\\bcrossorigin\\b)[^>]*\\bsrc\\s*=\\s*["']${escapedPrefix}[^"']*["'][^>]*\\btype\\s*=\\s*["']module["'][^>]*)(>)`,
        'gi',
      );
      htmlStr = htmlStr.replace(localModuleScriptAltRe, '$1 crossorigin="use-credentials"$2');

      if (/<head\b[^>]*>/i.test(htmlStr)) {
        const importMapRe = /<script\b[^>]*type\s*=\s*["']importmap["'][^>]*>[\s\S]*?<\/script>/i;
        const charsetRe = /<meta\b[^>]*\bcharset\s*=\s*[^>]*>/i;
        if (importMapRe.test(htmlStr)) {
          htmlStr = htmlStr.replace(importMapRe, (m) => `${m}\n${bridgeScript}`);
        } else if (charsetRe.test(htmlStr)) {
          htmlStr = htmlStr.replace(charsetRe, (m) => `${m}\n${bridgeScript}`);
        } else {
          htmlStr = htmlStr.replace(/<head\b[^>]*>/i, (m) => `${m}\n${bridgeScript}`);
        }
      } else {
        htmlStr = `<!doctype html><html lang="en"><head><meta charset="utf-8" />${bridgeScript}</head><body>${htmlStr}</body></html>`;
      }
      htmlStr = htmlStr.replace(
        /<script\b([^>]*\bdata-local-(?:bundle|inline)="[^"]*")([^>]*)>/gi,
        (_full, a: string, b: string, offset: number) => {
          const lineStart = htmlStr.slice(0, offset).split('\n').length;
          return `<script${a} data-line-offset="${lineStart}"${b}>`;
        },
      );
      const htmlBuf = Buffer.from(htmlStr, 'utf8');
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      if (htmlBuf.byteLength >= 16_384 && /\bgzip\b/i.test(acceptEnc)) {
        const gz = zlib.gzipSync(htmlBuf, { level: 1 });
        res.setHeader('Content-Type', matched.contentType);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.end(gz);
        return;
      }
      res.setHeader('Content-Type', matched.contentType);
      res.end(htmlBuf);
      return;
    }

    res.setHeader('ETag', matched.etag);
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
    if (req.headers['if-none-match'] === matched.etag) {
      res.status(304).end();
      return;
    }

    if (matched.contentType.startsWith('text/css')) {
      const cssStr = matched.buffer
        .toString('utf8')
        .replace(
          /url\(\s*(['"]?)\/(?!\/|local-preview\/)([^)'"]*)\1\s*\)/gi,
          `url($1/local-preview/${token}/$2$1)`,
        );
      res.type(matched.contentType).send(cssStr);
      return;
    }
    if (matched.contentType.startsWith('application/javascript')) {
      const jsStr = rewriteRootRelativeLocation(
        matched.buffer
          .toString('utf8')
          .replace(
            /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])\/(?!\/|local-preview\/)([^'"]+)\2/g,
            `$1$2/local-preview/${token}/$3$2`,
          ),
      );
      res.type(matched.contentType).send(jsStr);
      return;
    }
    res.type(matched.contentType).send(matched.buffer);
  };

  app.get('/local-preview/:token', (req, res) => {
    const token = typeof req.params.token === 'string' ? req.params.token : '';
    const pathPart = (req.originalUrl || '').split('?')[0];
    if (!pathPart.endsWith('/')) {
      const qsIndex = (req.originalUrl || '').indexOf('?');
      const qs = qsIndex >= 0 ? req.originalUrl.slice(qsIndex) : '';
      res.redirect(302, `/local-preview/${encodeURIComponent(token)}/${qs}`);
      return;
    }
    serveLocalPreviewAsset(req, res).catch((err) => {
      if (!res.headersSent) {
        res.status(500).type('text/plain').send(err instanceof Error ? err.message : 'Preview error.');
      }
    });
  });
  app.all('/local-preview/:token/*', (req, res) => {
    serveLocalPreviewAsset(req, res).catch((err) => {
      if (!res.headersSent) {
        res.status(500).type('text/plain').send(err instanceof Error ? err.message : 'Preview error.');
      }
    });
  });

  app.post('/api/local-run/real-build/start', (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : null;
    if (!rawFiles || rawFiles.length === 0) {
      res.status(400).json({ error: 'Workspace files are required for Full Build.' });
      return;
    }
    if (rawFiles.length > 400) {
      res.status(400).json({ error: 'Too many files (max 400).' });
      return;
    }
    const token =
      typeof req.body?.token === 'string' && /^[a-f0-9]{24}$/.test(req.body.token)
        ? req.body.token
        : undefined;
    const rawMode = req.body?.mode;
    const mode: RealPreviewMode =
      rawMode === 'build' || rawMode === 'dev' || rawMode === 'auto' ? rawMode : 'auto';
    const files: RealPreviewFileInput[] = rawFiles
      .filter((item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item: Record<string, unknown>) => ({
        path: typeof item.path === 'string' ? item.path : '',
        content: typeof item.content === 'string' ? item.content.slice(0, 1_500_000) : '',
        isBinary: Boolean(item.isBinary),
        dataUrl: typeof item.dataUrl === 'string' ? item.dataUrl.slice(0, 210_000_000) : undefined,
      }));
    const status = startRealPreviewBuild({ token, files, mode });
    res.json({
      token: status.token,
      previewUrl: `/local-preview/${status.token}/`,
      status,
    });
  });

  app.get('/api/local-run/real-build/status/:token', (req, res) => {
    const token = typeof req.params.token === 'string' ? req.params.token : '';
    if (!/^[a-f0-9]{24}$/.test(token)) {
      res.status(400).json({ error: 'Invalid preview token.' });
      return;
    }
    const status = getRealPreviewStatus(token);
    if (!status) {
      res.status(404).json({ error: 'Real build session not found.' });
      return;
    }
    res.json({
      token: status.token,
      previewUrl: `/local-preview/${status.token}/`,
      status,
    });
  });

  app.post('/api/local-run/real-build/stop', (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const token =
      typeof req.body?.token === 'string' && /^[a-f0-9]{24}$/.test(req.body.token)
        ? req.body.token
        : '';
    if (!token) {
      res.status(400).json({ error: 'Valid token is required.' });
      return;
    }
    res.json({ ok: stopRealPreview(token) });
  });

  interface JavaToolchain {
    javacPath: string;
    javaPath: string;
  }

  let javaBootstrapPromise: Promise<JavaToolchain | null> | null = null;

  const findInstalledJavaToolchain = (): JavaToolchain | null => {
    const candidateBins = new Set<string>();
    if (process.env.JAVA_HOME) {
      candidateBins.add(path.join(process.env.JAVA_HOME, 'bin'));
    }
    candidateBins.add('/opt/jdk-21/bin');
    candidateBins.add('/usr/local/bin');
    candidateBins.add('/usr/bin');
    candidateBins.add(path.join(os.tmpdir(), 'draftline-jdk', 'bin'));
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      if (dir.trim()) candidateBins.add(dir.trim());
    }
    for (const binDir of candidateBins) {
      const javacPath = path.join(binDir, 'javac');
      const javaPath = path.join(binDir, 'java');
      if (fs.existsSync(javacPath) && fs.existsSync(javaPath)) {
        return { javacPath, javaPath };
      }
    }
    return null;
  };

  const ensureJavaToolchain = async (
    onStatus?: (message: string) => void,
  ): Promise<JavaToolchain | null> => {
    const existing = findInstalledJavaToolchain();
    if (existing) return existing;

    if (javaBootstrapPromise) {
      onStatus?.('Waiting for OpenJDK 21 runtime setup to finish...');
      return javaBootstrapPromise;
    }

    onStatus?.('Installing OpenJDK 21 runtime on server (one-time setup)...');
    javaBootstrapPromise = (async (): Promise<JavaToolchain | null> => {
      const targetRoot = path.join(os.tmpdir(), 'draftline-jdk');
      const stageRoot = path.join(os.tmpdir(), `draftline-jdk-stage-${Date.now()}`);
      try {
        fs.mkdirSync(stageRoot, { recursive: true });
        const arch = process.arch === 'arm64' ? 'aarch64' : 'x64';
        const url = `https://api.adoptium.net/v3/binary/latest/21/ga/linux/${arch}/jdk/hotspot/normal/eclipse`;
        const response = await fetch(url, { redirect: 'follow' });
        if (!response.ok || !response.body) {
          throw new Error(`JDK download failed with HTTP ${response.status}.`);
        }

        await new Promise<void>((resolve, reject) => {
          const tarProc = spawn('tar', ['-xz', '-C', stageRoot, '--strip-components=1'], {
            stdio: ['pipe', 'ignore', 'pipe'],
          });
          let tarErr = '';
          tarProc.stderr?.on('data', (chunk: Buffer) => {
            tarErr += chunk.toString('utf8');
          });
          tarProc.on('error', reject);
          tarProc.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(tarErr.trim() || `tar exited with code ${code}`));
          });

          const bodyStream = Readable.fromWeb(
            response.body as unknown as import('stream/web').ReadableStream<Uint8Array>,
          );
          bodyStream.on('error', reject);
          tarProc.stdin?.on('error', () => {
            // ignore broken pipe on early exit
          });
          bodyStream.pipe(tarProc.stdin!);
        });

        fs.rmSync(targetRoot, { recursive: true, force: true });
        fs.renameSync(stageRoot, targetRoot);

        const javacPath = path.join(targetRoot, 'bin', 'javac');
        const javaPath = path.join(targetRoot, 'bin', 'java');
        if (fs.existsSync(javacPath) && fs.existsSync(javaPath)) {
          return { javacPath, javaPath };
        }
        return null;
      } catch (err) {
        console.error('Automatic OpenJDK bootstrap failed:', err);
        try {
          fs.rmSync(stageRoot, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
        return null;
      } finally {
        javaBootstrapPromise = null;
      }
    })();

    return javaBootstrapPromise;
  };

  let pythonBootstrapPromise: Promise<string | null> | null = null;

  const findInstalledPython = (): string | null => {
    const candidateBins = new Set<string>([
      '/usr/bin',
      '/usr/local/bin',
      path.join(os.tmpdir(), 'draftline-python', 'bin'),
    ]);
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      if (dir.trim()) candidateBins.add(dir.trim());
    }
    for (const binDir of candidateBins) {
      const py3 = path.join(binDir, 'python3');
      if (fs.existsSync(py3)) return py3;
    }
    return null;
  };

  const ensurePythonToolchain = async (
    onStatus?: (message: string) => void,
  ): Promise<string | null> => {
    const existing = findInstalledPython();
    if (existing) return existing;

    if (pythonBootstrapPromise) {
      onStatus?.('Waiting for Python 3 runtime setup to finish...');
      return pythonBootstrapPromise;
    }

    onStatus?.('Installing Python 3 runtime on server (one-time setup)...');
    pythonBootstrapPromise = (async (): Promise<string | null> => {
      const targetRoot = path.join(os.tmpdir(), 'draftline-python');
      const stageRoot = path.join(os.tmpdir(), `draftline-python-stage-${Date.now()}`);
      try {
        fs.mkdirSync(stageRoot, { recursive: true });
        const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
        const url = `https://github.com/astral-sh/python-build-standalone/releases/download/20261201/cpython-3.11.18%2B20261201-${arch}-unknown-linux-gnu-install_only_stripped.tar.gz`;
        const response = await fetch(url, { redirect: 'follow' });
        if (!response.ok || !response.body) {
          throw new Error(`Python download failed with HTTP ${response.status}.`);
        }

        await new Promise<void>((resolve, reject) => {
          const tarProc = spawn('tar', ['-xz', '-C', stageRoot, '--strip-components=1'], {
            stdio: ['pipe', 'ignore', 'pipe'],
          });
          let tarErr = '';
          tarProc.stderr?.on('data', (chunk: Buffer) => {
            tarErr += chunk.toString('utf8');
          });
          tarProc.on('error', reject);
          tarProc.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(tarErr.trim() || `tar exited with code ${code}`));
          });

          const bodyStream = Readable.fromWeb(
            response.body as unknown as import('stream/web').ReadableStream<Uint8Array>,
          );
          bodyStream.on('error', reject);
          tarProc.stdin?.on('error', () => {
            // ignore broken pipe
          });
          bodyStream.pipe(tarProc.stdin!);
        });

        fs.rmSync(targetRoot, { recursive: true, force: true });
        fs.renameSync(stageRoot, targetRoot);

        const pyPath = path.join(targetRoot, 'bin', 'python3');
        if (fs.existsSync(pyPath)) return pyPath;
        return null;
      } catch (err) {
        console.error('Automatic Python bootstrap failed:', err);
        try {
          fs.rmSync(stageRoot, { recursive: true, force: true });
        } catch {
          // ignore
        }
        return null;
      } finally {
        pythonBootstrapPromise = null;
      }
    })();

    return pythonBootstrapPromise;
  };

  interface CToolchain {
    kind: 'native' | 'zig';
    compilerPath: string;
  }

  let cBootstrapPromise: Promise<CToolchain | null> | null = null;

  const findInstalledCToolchain = (lang: 'c' | 'cpp'): CToolchain | null => {
    const candidateBins = new Set<string>(['/usr/bin', '/usr/local/bin']);
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      if (dir.trim()) candidateBins.add(dir.trim());
    }
    const nativeNames = lang === 'cpp' ? ['g++', 'clang++'] : ['gcc', 'clang'];
    for (const name of nativeNames) {
      for (const binDir of candidateBins) {
        const full = path.join(binDir, name);
        if (fs.existsSync(full)) {
          return { kind: 'native', compilerPath: full };
        }
      }
    }
    const zigBin = path.join(os.tmpdir(), 'draftline-zig', 'zig');
    if (fs.existsSync(zigBin)) {
      return { kind: 'zig', compilerPath: zigBin };
    }
    return null;
  };

  const ensureCToolchain = async (
    lang: 'c' | 'cpp',
    onStatus?: (message: string) => void,
  ): Promise<CToolchain | null> => {
    const existing = findInstalledCToolchain(lang);
    if (existing) return existing;

    if (cBootstrapPromise) {
      onStatus?.('Waiting for C/C++ compiler setup to finish...');
      return cBootstrapPromise;
    }

    onStatus?.('Installing C/C++ compiler on server (one-time setup)...');
    cBootstrapPromise = (async (): Promise<CToolchain | null> => {
      const targetRoot = path.join(os.tmpdir(), 'draftline-zig');
      const stageRoot = path.join(os.tmpdir(), `draftline-zig-stage-${Date.now()}`);
      const archivePath = path.join(os.tmpdir(), `draftline-zig-${Date.now()}.tar.xz`);
      try {
        const pyBin = await ensurePythonToolchain(onStatus);
        if (!pyBin) {
          throw new Error('Python helper unavailable to unpack C/C++ compiler archive.');
        }

        fs.mkdirSync(stageRoot, { recursive: true });
        const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
        const url = `https://ziglang.org/download/0.14.0/zig-linux-${arch}-0.14.0.tar.xz`;
        const response = await fetch(url, { redirect: 'follow' });
        if (!response.ok || !response.body) {
          throw new Error(`C/C++ toolchain download failed with HTTP ${response.status}.`);
        }

        await new Promise<void>((resolve, reject) => {
          const outStream = fs.createWriteStream(archivePath);
          const bodyStream = Readable.fromWeb(
            response.body as unknown as import('stream/web').ReadableStream<Uint8Array>,
          );
          outStream.on('error', reject);
          bodyStream.on('error', reject);
          outStream.on('finish', resolve);
          bodyStream.pipe(outStream);
        });

        await new Promise<void>((resolve, reject) => {
          const extractProc = spawn(
            pyBin,
            ['-c', 'import tarfile, sys; tarfile.open(sys.argv[1], "r:xz").extractall(sys.argv[2])', archivePath, stageRoot],
            { stdio: ['ignore', 'ignore', 'pipe'] },
          );
          let errOut = '';
          extractProc.stderr?.on('data', (c: Buffer) => {
            errOut += c.toString('utf8');
          });
          extractProc.on('error', reject);
          extractProc.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(errOut.trim() || `extract exited with code ${code}`));
          });
        });

        const entries = fs.readdirSync(stageRoot, { withFileTypes: true });
        const innerDir = entries.find((e) => e.isDirectory())?.name;
        if (!innerDir) {
          throw new Error('Extracted C/C++ toolchain folder not found.');
        }
        const extractedRoot = path.join(stageRoot, innerDir);
        fs.rmSync(targetRoot, { recursive: true, force: true });
        fs.renameSync(extractedRoot, targetRoot);

        const zigBin = path.join(targetRoot, 'zig');
        if (fs.existsSync(zigBin)) {
          return { kind: 'zig', compilerPath: zigBin };
        }
        return null;
      } catch (err) {
        console.error('Automatic C/C++ toolchain bootstrap failed:', err);
        return null;
      } finally {
        try {
          fs.rmSync(archivePath, { force: true });
        } catch {
          // ignore
        }
        try {
          fs.rmSync(stageRoot, { recursive: true, force: true });
        } catch {
          // ignore
        }
        cBootstrapPromise = null;
      }
    })();

    return cBootstrapPromise;
  };

  const prepareJavaEntryTarget = (
    entryContent: string,
    resolvedEntry: string,
    entryDir: string,
  ): {
    compileTarget: string;
    mainClassName: string;
    remapStderr: (text: string) => string;
  } => {
    const sanitized = entryContent.replace(
      /"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
      (m) => {
        if (m.startsWith('/*') || m.startsWith('//')) {
          return m.replace(/[^\n]/g, ' ');
        }
        if (m.startsWith("'")) return "''";
        return '""';
      },
    );

    const pkgMatch = sanitized.match(/(?:^|[\n;])\s*package\s+([a-zA-Z_][\w.]*)\s*;/);
    const fileStem = path.basename(resolvedEntry, path.extname(resolvedEntry));

    const topLevelTypes: Array<{ name: string; isPublic: boolean; startIdx: number }> = [];
    let braceDepth = 0;
    const tokenRegex =
      /\{|\}|\b(?:(public)\s+)?(?:(?:abstract|final|sealed|non-sealed)\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][\w$]*)/g;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(sanitized)) !== null) {
      if (match[0] === '{') {
        braceDepth += 1;
      } else if (match[0] === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (braceDepth === 0 && match[2]) {
        topLevelTypes.push({
          name: match[2],
          isPublic: match[1] === 'public',
          startIdx: match.index,
        });
      }
    }

    const publicTopType = topLevelTypes.find((t) => t.isPublic);
    const mainIdx = sanitized.search(/\b(?:public\s+static|static\s+public|static)?\s*void\s+main\s*\(/);
    let mainOwnerType: { name: string } | undefined;
    if (mainIdx !== -1) {
      for (const t of topLevelTypes) {
        if (t.startIdx < mainIdx) mainOwnerType = t;
      }
    }

    const simpleClassName =
      mainOwnerType?.name || publicTopType?.name || topLevelTypes[0]?.name || fileStem;
    const mainClassName = pkgMatch?.[1]
      ? `${pkgMatch[1]}.${simpleClassName}`
      : simpleClassName;

    let compileTarget = resolvedEntry;
    let aliasFromBase: string | undefined;
    let aliasToBase: string | undefined;

    if (publicTopType && publicTopType.name !== fileStem) {
      const candidateTarget = path.join(entryDir, `${publicTopType.name}.java`);
      if (!fs.existsSync(candidateTarget)) {
        fs.renameSync(resolvedEntry, candidateTarget);
        aliasFromBase = path.basename(candidateTarget);
        aliasToBase = path.basename(resolvedEntry);
        compileTarget = candidateTarget;
      }
    }

    const remapStderr = (text: string): string => {
      if (!text || !aliasFromBase || !aliasToBase) return text;
      return text.split(`${aliasFromBase}:`).join(`${aliasToBase}:`);
    };

    return { compileTarget, mainClassName, remapStderr };
  };

  const resolveJavaRunnableClass = async (
    javaToolchain: JavaToolchain,
    classesDir: string,
    tempDir: string,
    preferredMainClass: string,
  ): Promise<{ runClass: string; error?: string }> => {
    const javapPath = path.join(path.dirname(javaToolchain.javacPath), 'javap');
    if (!fs.existsSync(javapPath)) {
      return { runClass: preferredMainClass };
    }

    const classNames: string[] = [];
    const walkClasses = (dir: string, prefix: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          walkClasses(path.join(dir, entry.name), prefix ? `${prefix}.${entry.name}` : entry.name);
        } else if (entry.isFile() && entry.name.endsWith('.class') && !entry.name.includes('$')) {
          const base = entry.name.slice(0, -'.class'.length);
          classNames.push(prefix ? `${prefix}.${base}` : base);
        }
      }
    };
    walkClasses(classesDir, '');

    if (classNames.length === 0) {
      return { runClass: preferredMainClass };
    }

    const javapOut = await new Promise<string>((resolve) => {
      const chunks: Buffer[] = [];
      try {
        const proc = spawn(javapPath, ['-p', '-cp', classesDir, ...classNames], {
          cwd: tempDir,
          shell: false,
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        const timer = setTimeout(() => {
          try {
            proc.kill('SIGTERM');
          } catch {
            // ignore
          }
          resolve('');
        }, 4000);
        proc.stdout?.on('data', (c: Buffer) => chunks.push(c));
        proc.on('error', () => {
          clearTimeout(timer);
          resolve('');
        });
        proc.on('close', () => {
          clearTimeout(timer);
          resolve(Buffer.concat(chunks).toString('utf8'));
        });
      } catch {
        resolve('');
      }
    });

    if (!javapOut.trim()) {
      return { runClass: preferredMainClass };
    }

    const standardMains: string[] = [];
    const relaxedMains: string[] = [];
    const sections = javapOut.split(/(?=^(?:Compiled from |(?!\s)(?:public |final |abstract )*(?:class|interface|enum|record)\s))/m);

    for (const block of sections) {
      const headerMatch = block.match(
        /(?:^|\n)(?:(?:public|final|abstract)\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][\w.$]*)/,
      );
      if (!headerMatch) continue;
      const clsName = headerMatch[1];
      if (
        /^\s*(?:public\s+static|static\s+public)\s+void\s+main\s*\(\s*java\.lang\.String(?:\[\]|\.\.\.)\s*\)/m.test(
          block,
        )
      ) {
        standardMains.push(clsName);
      } else if (
        /^\s*(?:(?:public|protected|private|static|final)\s+)*void\s+main\s*\(\s*(?:java\.lang\.String(?:\[\]|\.\.\.))?\s*\)\s*(?:throws\s+[^;{]+)?;/m.test(
          block,
        )
      ) {
        relaxedMains.push(clsName);
      }
    }

    if (standardMains.length > 0) {
      return {
        runClass: standardMains.includes(preferredMainClass)
          ? preferredMainClass
          : standardMains[0],
      };
    }

    if (relaxedMains.length > 0) {
      const targetClass = relaxedMains.includes(preferredMainClass)
        ? preferredMainClass
        : relaxedMains[0];
      const launcherSrcPath = path.join(tempDir, '__DraftlineJavaEntry.java');
      const launcherCode = [
        'import java.lang.reflect.Constructor;',
        'import java.lang.reflect.InvocationTargetException;',
        'import java.lang.reflect.Method;',
        'import java.lang.reflect.Modifier;',
        'public class __DraftlineJavaEntry {',
        '  public static void main(String[] args) throws Throwable {',
        `    Class<?> target = Class.forName(${JSON.stringify(targetClass)});`,
        '    Method m;',
        '    boolean takesArgs = true;',
        '    try {',
        '      m = target.getDeclaredMethod("main", String[].class);',
        '    } catch (NoSuchMethodException e) {',
        '      takesArgs = false;',
        '      m = target.getDeclaredMethod("main");',
        '    }',
        '    m.setAccessible(true);',
        '    Object instance = null;',
        '    if (!Modifier.isStatic(m.getModifiers())) {',
        '      Constructor<?> ctor = target.getDeclaredConstructor();',
        '      ctor.setAccessible(true);',
        '      instance = ctor.newInstance();',
        '    }',
        '    try {',
        '      if (takesArgs) m.invoke(instance, (Object) args);',
        '      else m.invoke(instance);',
        '    } catch (InvocationTargetException ite) {',
        '      throw ite.getCause() != null ? ite.getCause() : ite;',
        '    }',
        '  }',
        '}',
      ].join('\n');
      fs.writeFileSync(launcherSrcPath, launcherCode, 'utf8');

      const launcherCompiled = await new Promise<boolean>((resolve) => {
        try {
          const proc = spawn(
            javaToolchain.javacPath,
            ['-encoding', 'UTF-8', '-d', classesDir, '-cp', classesDir, launcherSrcPath],
            { cwd: tempDir, shell: false, stdio: 'ignore' },
          );
          proc.on('error', () => resolve(false));
          proc.on('close', (code) => resolve(code === 0));
        } catch {
          resolve(false);
        }
      });

      if (launcherCompiled) {
        return { runClass: '__DraftlineJavaEntry' };
      }
      return { runClass: targetClass };
    }

    return {
      runClass: preferredMainClass,
      error: `Class "${preferredMainClass}" compiled cleanly, but it does not define a main method. Add "public static void main(String[] args)" inside ${preferredMainClass} (or in another class in this file) to run it.`,
    };
  };

  app.post('/api/local-run/execute', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : null;
    const rawEntry = typeof req.body?.entryPath === 'string' ? req.body.entryPath : '';
    const rawStdin = typeof req.body?.stdin === 'string' ? req.body.stdin.slice(0, 64 * 1024) : '';
    const entryPath = sanitizeDeployRelativePath(rawEntry);

    if (!rawFiles || rawFiles.length === 0 || !entryPath) {
      res.status(400).json({ error: 'Workspace files and a valid script entryPath are required.' });
      return;
    }

    const getRunLanguage = (
      p: string,
    ): 'node' | 'typescript' | 'python' | 'c' | 'cpp' | 'java' | null => {
      if (/\.d\.ts$/i.test(p)) return null;
      if (/\.(js|mjs|cjs)$/i.test(p)) return 'node';
      if (/\.ts$/i.test(p)) return 'typescript';
      if (/\.pyw?$/i.test(p)) return 'python';
      if (/\.c$/i.test(p)) return 'c';
      if (/\.(cpp|cc|cxx|c\+\+)$/i.test(p)) return 'cpp';
      if (/\.java$/i.test(p)) return 'java';
      return null;
    };

    const runLanguage = getRunLanguage(entryPath);
    if (!runLanguage) {
      res.status(400).json({
        error:
          'Supported executable files: .js, .mjs, .cjs, .ts, .py, .c, .cpp, .cc, .cxx, .java.',
      });
      return;
    }

    const cleanFiles: Array<{ path: string; content: string }> = [];
    for (const item of rawFiles.slice(0, 300)) {
      if (!item || typeof item.path !== 'string' || item.isBinary) continue;
      const cleanPath = sanitizeDeployRelativePath(item.path);
      if (!cleanPath || isIgnoredDeployPath(cleanPath)) continue;
      cleanFiles.push({
        path: cleanPath,
        content: typeof item.content === 'string' ? item.content.slice(0, 1500000) : '',
      });
    }

    if (!cleanFiles.some((f) => f.path === entryPath)) {
      res.status(404).json({ error: `Entry file "${entryPath}" not found in workspace.` });
      return;
    }

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'draftline-run-'));
    const startMs = Date.now();
    const MAX_OUTPUT_BYTES = 64 * 1024;
    const COMPILE_TIMEOUT_MS = 12000;
    const EXEC_TIMEOUT_MS = 8000;

    const cleanTempPaths = (rawText: string): string => {
      if (!rawText) return '';
      const prefixForward = `${tempDir.replace(/\\/g, '/')}/`;
      const prefixNative = `${tempDir}${path.sep}`;
      return rawText.split(prefixNative).join('').split(prefixForward).join('');
    };

    const runChildProcess = (
      command: string,
      args: string[],
      options: {
        cwd: string;
        timeoutMs: number;
        stdinInput?: string;
        extraEnv?: Record<string, string>;
      },
    ) =>
      new Promise<{
        exitCode: number | null;
        timedOut: boolean;
        stdout: string;
        stderr: string;
      }>((resolve) => {
        let settled = false;
        let stdoutBytes = 0;
        let stderrBytes = 0;
        let stdoutTruncated = false;
        let stderrTruncated = false;
        const stdoutChunks: Buffer[] = [];
        const stderrChunks: Buffer[] = [];
        let timedOut = false;

        let child: ReturnType<typeof spawn>;
        try {
          child = spawn(command, args, {
            cwd: options.cwd,
            shell: false,
            stdio: ['pipe', 'pipe', 'pipe'],
            env: {
              PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
              HOME: tempDir,
              TMPDIR: tempDir,
              LC_ALL: 'C.UTF-8',
              ...(options.extraEnv || {}),
            },
          });
        } catch (spawnErr) {
          resolve({
            exitCode: 1,
            timedOut: false,
            stdout: '',
            stderr: spawnErr instanceof Error ? spawnErr.message : 'Unable to start process.',
          });
          return;
        }

        const finish = (code: number | null) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (killTimer) clearTimeout(killTimer);
          const outText =
            Buffer.concat(stdoutChunks).toString('utf8') +
            (stdoutTruncated ? '\n... [stdout truncated]' : '');
          const errText =
            Buffer.concat(stderrChunks).toString('utf8') +
            (stderrTruncated ? '\n... [stderr truncated]' : '');
          resolve({
            exitCode: code,
            timedOut,
            stdout: cleanTempPaths(outText),
            stderr: cleanTempPaths(errText),
          });
        };

        let killTimer: ReturnType<typeof setTimeout> | null = null;
        const timer = setTimeout(() => {
          timedOut = true;
          try {
            child.kill('SIGTERM');
          } catch {
            // ignore
          }
          killTimer = setTimeout(() => {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
          }, 400);
        }, options.timeoutMs);

        if (child.stdin) {
          child.stdin.on('error', () => {
            // Ignore EPIPE when child exits before consuming stdin
          });
          try {
            if (options.stdinInput) {
              child.stdin.write(options.stdinInput);
            }
            child.stdin.end();
          } catch {
            // Ignore write/end race errors
          }
        }

        child.stdout?.on('data', (chunk: Buffer) => {
          if (stdoutBytes >= MAX_OUTPUT_BYTES) {
            stdoutTruncated = true;
            return;
          }
          const remaining = MAX_OUTPUT_BYTES - stdoutBytes;
          if (chunk.length > remaining) {
            stdoutChunks.push(chunk.subarray(0, remaining));
            stdoutBytes = MAX_OUTPUT_BYTES;
            stdoutTruncated = true;
          } else {
            stdoutChunks.push(chunk);
            stdoutBytes += chunk.length;
          }
        });

        child.stderr?.on('data', (chunk: Buffer) => {
          if (stderrBytes >= MAX_OUTPUT_BYTES) {
            stderrTruncated = true;
            return;
          }
          const remaining = MAX_OUTPUT_BYTES - stderrBytes;
          if (chunk.length > remaining) {
            stderrChunks.push(chunk.subarray(0, remaining));
            stderrBytes = MAX_OUTPUT_BYTES;
            stderrTruncated = true;
          } else {
            stderrChunks.push(chunk);
            stderrBytes += chunk.length;
          }
        });

        child.on('error', (err: NodeJS.ErrnoException) => {
          const msg =
            err.code === 'ENOENT'
              ? command === 'javac'
                ? 'Java compiler (javac) is not installed on this server environment. C, C++, Python, Node.js, and TypeScript are ready to run.'
                : `Runtime/compiler "${command}" is not installed on the server.`
              : err.message;
          stderrChunks.push(Buffer.from(`${stderrBytes > 0 ? '\n' : ''}${msg}`, 'utf8'));
          finish(1);
        });

        child.on('close', (code) => {
          finish(code);
        });
      });

    try {
      for (const f of cleanFiles) {
        const resolved = path.resolve(tempDir, f.path);
        if (!resolved.startsWith(tempDir + path.sep)) {
          throw new Error('Unsafe file path rejected.');
        }
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
        fs.writeFileSync(resolved, f.content, 'utf8');
      }

      const resolvedEntry = path.resolve(tempDir, entryPath);
      if (!resolvedEntry.startsWith(tempDir + path.sep)) {
        throw new Error('Unsafe entry path rejected.');
      }
      const entryDir = path.dirname(resolvedEntry);

      if (runLanguage === 'c' || runLanguage === 'cpp') {
        const cToolchain = await ensureCToolchain(runLanguage);
        if (!cToolchain) {
          res.json({
            ok: false,
            language: runLanguage,
            compileFailed: true,
            compileMs: 0,
            exitCode: 1,
            timedOut: false,
            stdout: '',
            stderr:
              'C/C++ compiler is unavailable on this server environment and automatic setup could not complete.',
            durationMs: Date.now() - startMs,
            entryPath,
          });
          return;
        }

        const outBin = path.join(tempDir, '__draftline_run_bin');
        const baseFlags =
          runLanguage === 'cpp'
            ? ['-std=c++17', '-Wall', '-I', entryDir, '-I', tempDir, resolvedEntry, '-o', outBin]
            : ['-std=c17', '-Wall', '-I', entryDir, '-I', tempDir, resolvedEntry, '-o', outBin, '-lm'];
        const compileArgs =
          cToolchain.kind === 'zig'
            ? [runLanguage === 'cpp' ? 'c++' : 'cc', ...baseFlags]
            : baseFlags;
        const zigCacheDir = path.join(os.tmpdir(), 'draftline-zig-cache');
        if (cToolchain.kind === 'zig') {
          fs.mkdirSync(zigCacheDir, { recursive: true });
        }

        const compileStart = Date.now();
        const compileRes = await runChildProcess(cToolchain.compilerPath, compileArgs, {
          cwd: tempDir,
          timeoutMs: cToolchain.kind === 'zig' ? 90000 : COMPILE_TIMEOUT_MS,
          extraEnv:
            cToolchain.kind === 'zig'
              ? { ZIG_GLOBAL_CACHE_DIR: zigCacheDir, ZIG_LOCAL_CACHE_DIR: zigCacheDir }
              : undefined,
        });
        const compileMs = Date.now() - compileStart;

        if (compileRes.timedOut || compileRes.exitCode !== 0 || !fs.existsSync(outBin)) {
          res.json({
            ok: false,
            language: runLanguage,
            compileFailed: true,
            compileMs,
            exitCode: compileRes.exitCode,
            timedOut: compileRes.timedOut,
            stdout: compileRes.stdout,
            stderr:
              compileRes.stderr ||
              (compileRes.timedOut ? 'Compilation timed out.' : 'Compilation failed.'),
            durationMs: Date.now() - startMs,
            entryPath,
          });
          return;
        }

        const runRes = await runChildProcess(outBin, [], {
          cwd: entryDir,
          timeoutMs: EXEC_TIMEOUT_MS,
          stdinInput: rawStdin,
        });

        const combinedStderr = [compileRes.stderr.trim(), runRes.stderr.trim()]
          .filter(Boolean)
          .join('\n');

        res.json({
          ok: runRes.exitCode === 0 && !runRes.timedOut,
          language: runLanguage,
          compileFailed: false,
          compileMs,
          exitCode: runRes.exitCode,
          timedOut: runRes.timedOut,
          stdout: runRes.stdout,
          stderr: combinedStderr,
          durationMs: Date.now() - startMs,
          entryPath,
        });
        return;
      }

      if (runLanguage === 'java') {
        const javaToolchain = await ensureJavaToolchain();
        if (!javaToolchain) {
          res.json({
            ok: false,
            language: 'java',
            compileFailed: true,
            compileMs: 0,
            exitCode: 1,
            timedOut: false,
            stdout: '',
            stderr:
              'Java compiler (javac) is unavailable on this server environment and automatic JDK setup could not complete.',
            durationMs: Date.now() - startMs,
            entryPath,
          });
          return;
        }

        const entryContent = cleanFiles.find((f) => f.path === entryPath)?.content || '';
        const classesDir = path.join(tempDir, '__draftline_java_classes');
        fs.mkdirSync(classesDir, { recursive: true });
        const { compileTarget, mainClassName, remapStderr } = prepareJavaEntryTarget(
          entryContent,
          resolvedEntry,
          entryDir,
        );

        const compileStart = Date.now();
        const compileRes = await runChildProcess(
          javaToolchain.javacPath,
          [
            '-encoding',
            'UTF-8',
            '-d',
            classesDir,
            '-sourcepath',
            `${entryDir}${path.delimiter}${tempDir}`,
            compileTarget,
          ],
          {
            cwd: tempDir,
            timeoutMs: COMPILE_TIMEOUT_MS,
          },
        );
        const compileMs = Date.now() - compileStart;

        if (compileRes.timedOut || compileRes.exitCode !== 0) {
          res.json({
            ok: false,
            language: 'java',
            compileFailed: true,
            compileMs,
            exitCode: compileRes.exitCode,
            timedOut: compileRes.timedOut,
            stdout: compileRes.stdout,
            stderr:
              remapStderr(compileRes.stderr) ||
              (compileRes.timedOut ? 'Java compilation timed out.' : 'Java compilation failed.'),
            durationMs: Date.now() - startMs,
            entryPath,
          });
          return;
        }

        const resolvedRunTarget = await resolveJavaRunnableClass(
          javaToolchain,
          classesDir,
          tempDir,
          mainClassName,
        );
        if (resolvedRunTarget.error) {
          res.json({
            ok: false,
            language: 'java',
            compileFailed: false,
            compileMs,
            exitCode: 1,
            timedOut: false,
            stdout: '',
            stderr: resolvedRunTarget.error,
            durationMs: Date.now() - startMs,
            entryPath,
          });
          return;
        }

        const runRes = await runChildProcess(
          javaToolchain.javaPath,
          ['-cp', classesDir, resolvedRunTarget.runClass],
          {
            cwd: entryDir,
            timeoutMs: EXEC_TIMEOUT_MS,
            stdinInput: rawStdin,
          },
        );

        const combinedStderr = [remapStderr(compileRes.stderr).trim(), runRes.stderr.trim()]
          .filter(Boolean)
          .join('\n');

        res.json({
          ok: runRes.exitCode === 0 && !runRes.timedOut,
          language: 'java',
          compileFailed: false,
          compileMs,
          exitCode: runRes.exitCode,
          timedOut: runRes.timedOut,
          stdout: runRes.stdout,
          stderr: combinedStderr,
          durationMs: Date.now() - startMs,
          entryPath,
        });
        return;
      }

      if (runLanguage === 'python') {
        const pythonPath = await ensurePythonToolchain();
        if (!pythonPath) {
          res.json({
            ok: false,
            language: 'python',
            compileFailed: false,
            exitCode: 1,
            timedOut: false,
            stdout: '',
            stderr:
              'Python 3 runtime is unavailable on this server environment and automatic setup could not complete.',
            durationMs: Date.now() - startMs,
            entryPath,
          });
          return;
        }

        const runRes = await runChildProcess(pythonPath, ['-u', resolvedEntry], {
          cwd: entryDir,
          timeoutMs: EXEC_TIMEOUT_MS,
          stdinInput: rawStdin,
          extraEnv: {
            PYTHONPATH: `${entryDir}${path.delimiter}${tempDir}`,
            PYTHONUNBUFFERED: '1',
            PYTHONDONTWRITEBYTECODE: '1',
            PYTHONIOENCODING: 'utf-8',
          },
        });

        res.json({
          ok: runRes.exitCode === 0 && !runRes.timedOut,
          language: 'python',
          compileFailed: false,
          exitCode: runRes.exitCode,
          timedOut: runRes.timedOut,
          stdout: runRes.stdout,
          stderr: runRes.stderr,
          durationMs: Date.now() - startMs,
          entryPath,
        });
        return;
      }

      const isTypeScript = runLanguage === 'typescript';
      const tsxCli = path.resolve(__dirname, 'node_modules', 'tsx', 'dist', 'cli.mjs');
      let execArgs = [resolvedEntry];
      if (isTypeScript) {
        if (fs.existsSync(tsxCli)) {
          execArgs = [tsxCli, resolvedEntry];
        } else {
          const outMjs = path.join(tempDir, '__draftline_ts_entry.mjs');
          await esbuildBuild({
            entryPoints: [resolvedEntry],
            bundle: true,
            platform: 'node',
            format: 'esm',
            outfile: outMjs,
            logLevel: 'silent',
          });
          execArgs = [outMjs];
        }
      }

      const result = await runChildProcess(process.execPath, execArgs, {
        cwd: tempDir,
        timeoutMs: EXEC_TIMEOUT_MS,
        stdinInput: rawStdin,
        extraEnv: {
          NODE_ENV: 'development',
        },
      });

      res.json({
        ok: result.exitCode === 0 && !result.timedOut,
        language: runLanguage,
        compileFailed: false,
        exitCode: result.exitCode,
        timedOut: result.timedOut,
        stdout: result.stdout,
        stderr: result.stderr,
        durationMs: Date.now() - startMs,
        entryPath,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to execute file.',
      });
    } finally {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup errors
      }
    }
  });

  interface ActiveRunSession {
    id: string;
    tempDir: string;
    child: ReturnType<typeof spawn> | null;
    closed: boolean;
    stdinClosed: boolean;
    idleTimer: ReturnType<typeof setTimeout> | null;
    maxTimer: ReturnType<typeof setTimeout> | null;
    killTimer: ReturnType<typeof setTimeout> | null;
    resetIdleTimer: () => void;
    stopProcess: (reason?: string) => void;
    cleanup: () => void;
  }

  const activeRunSessions = new Map<string, ActiveRunSession>();
  const MAX_ACTIVE_RUN_SESSIONS = 30;
  const RUN_SESSION_IDLE_TIMEOUT_MS = 45_000;
  const RUN_SESSION_MAX_DURATION_MS = 120_000;
  const RUN_SESSION_COMPILE_TIMEOUT_MS = 12_000;
  const RUN_SESSION_MAX_OUTPUT_BYTES = 128 * 1024;
  const HAS_STDBUF = fs.existsSync('/usr/bin/stdbuf');

  app.post('/api/local-run/session/start', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : null;
    const rawEntry = typeof req.body?.entryPath === 'string' ? req.body.entryPath : '';
    const initialStdin =
      typeof req.body?.initialStdin === 'string' ? req.body.initialStdin.slice(0, 64 * 1024) : '';
    const entryPath = sanitizeDeployRelativePath(rawEntry);

    if (!rawFiles || rawFiles.length === 0 || !entryPath) {
      res.status(400).json({ error: 'Workspace files and a valid script entryPath are required.' });
      return;
    }

    const getRunLanguage = (
      p: string,
    ): 'node' | 'typescript' | 'python' | 'c' | 'cpp' | 'java' | null => {
      if (/\.d\.ts$/i.test(p)) return null;
      if (/\.(js|mjs|cjs)$/i.test(p)) return 'node';
      if (/\.ts$/i.test(p)) return 'typescript';
      if (/\.pyw?$/i.test(p)) return 'python';
      if (/\.c$/i.test(p)) return 'c';
      if (/\.(cpp|cc|cxx|c\+\+)$/i.test(p)) return 'cpp';
      if (/\.java$/i.test(p)) return 'java';
      return null;
    };

    const runLanguage = getRunLanguage(entryPath);
    if (!runLanguage) {
      res.status(400).json({
        error: 'Supported executable files: .js, .mjs, .cjs, .ts, .py, .c, .cpp, .cc, .cxx, .java.',
      });
      return;
    }

    const cleanFiles: Array<{ path: string; content: string }> = [];
    for (const item of rawFiles.slice(0, 300)) {
      if (!item || typeof item.path !== 'string' || item.isBinary) continue;
      const cleanPath = sanitizeDeployRelativePath(item.path);
      if (!cleanPath || isIgnoredDeployPath(cleanPath)) continue;
      cleanFiles.push({
        path: cleanPath,
        content: typeof item.content === 'string' ? item.content.slice(0, 1500000) : '',
      });
    }

    if (!cleanFiles.some((f) => f.path === entryPath)) {
      res.status(404).json({ error: `Entry file "${entryPath}" not found in workspace.` });
      return;
    }

    if (activeRunSessions.size >= MAX_ACTIVE_RUN_SESSIONS) {
      const oldestKey = activeRunSessions.keys().next().value;
      if (oldestKey) {
        activeRunSessions.get(oldestKey)?.stopProcess('Session limit reached.');
      }
    }

    const sessionId = crypto.randomBytes(16).toString('hex');
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'draftline-live-run-'));
    const startMs = Date.now();

    const cleanTempPaths = (rawText: string): string => {
      if (!rawText) return '';
      const prefixForward = `${tempDir.replace(/\\/g, '/')}/`;
      const prefixNative = `${tempDir}${path.sep}`;
      return rawText.split(prefixNative).join('').split(prefixForward).join('');
    };

    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (res.writableEnded || res.destroyed) return;
      try {
        res.write(`${JSON.stringify(payload)}\n`);
      } catch {
        // ignore broken client pipe
      }
    };

    const session: ActiveRunSession = {
      id: sessionId,
      tempDir,
      child: null,
      closed: false,
      stdinClosed: false,
      idleTimer: null,
      maxTimer: null,
      killTimer: null,
      resetIdleTimer: () => {
        if (session.closed) return;
        if (session.idleTimer) clearTimeout(session.idleTimer);
        session.idleTimer = setTimeout(() => {
          session.stopProcess('Session timed out due to inactivity (45s).');
        }, RUN_SESSION_IDLE_TIMEOUT_MS);
      },
      stopProcess: (reason?: string) => {
        if (session.closed) return;
        session.closed = true;
        if (reason) {
          writeEvent({ type: 'warn', text: reason });
        }
        const proc = session.child;
        if (proc && !proc.killed) {
          try {
            proc.kill('SIGTERM');
          } catch {
            // ignore
          }
          session.killTimer = setTimeout(() => {
            try {
              proc.kill('SIGKILL');
            } catch {
              // ignore
            }
          }, 350);
        } else {
          session.cleanup();
        }
      },
      cleanup: () => {
        if (session.idleTimer) {
          clearTimeout(session.idleTimer);
          session.idleTimer = null;
        }
        if (session.maxTimer) {
          clearTimeout(session.maxTimer);
          session.maxTimer = null;
        }
        if (session.killTimer) {
          clearTimeout(session.killTimer);
          session.killTimer = null;
        }
        activeRunSessions.delete(sessionId);
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // ignore temp cleanup errors
        }
        if (!res.writableEnded && !res.destroyed) {
          try {
            res.end();
          } catch {
            // ignore
          }
        }
      },
    };

    activeRunSessions.set(sessionId, session);

    res.on('close', () => {
      if (!res.writableEnded) {
        session.stopProcess();
      }
    });

    try {
      for (const f of cleanFiles) {
        const resolved = path.resolve(tempDir, f.path);
        if (!resolved.startsWith(tempDir + path.sep)) {
          throw new Error('Unsafe file path rejected.');
        }
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
        fs.writeFileSync(resolved, f.content, 'utf8');
      }

      const resolvedEntry = path.resolve(tempDir, entryPath);
      if (!resolvedEntry.startsWith(tempDir + path.sep)) {
        throw new Error('Unsafe entry path rejected.');
      }
      const entryDir = path.dirname(resolvedEntry);

      writeEvent({
        type: 'session',
        sessionId,
        language: runLanguage,
        compiling: runLanguage === 'c' || runLanguage === 'cpp' || runLanguage === 'java',
      });

      let compileMs: number | undefined;
      let command = process.execPath;
      let args: string[] = [resolvedEntry];
      let cwd = tempDir;
      let extraEnv: Record<string, string> = { NODE_ENV: 'development' };

      if (runLanguage === 'c' || runLanguage === 'cpp') {
        const cToolchain = await ensureCToolchain(runLanguage, (msg) =>
          writeEvent({ type: 'warn', text: msg }),
        );
        if (session.closed) {
          session.cleanup();
          return;
        }
        if (!cToolchain) {
          writeEvent({
            type: 'stderr',
            text: 'C/C++ compiler is unavailable on this server environment and automatic setup could not complete.',
          });
          writeEvent({
            type: 'exit',
            ok: false,
            compileFailed: true,
            compileMs: 0,
            exitCode: 1,
            timedOut: false,
            durationMs: Date.now() - startMs,
          });
          session.cleanup();
          return;
        }

        const outBin = path.join(tempDir, '__draftline_run_bin');
        const baseFlags =
          runLanguage === 'cpp'
            ? ['-std=c++17', '-Wall', '-I', entryDir, '-I', tempDir, resolvedEntry, '-o', outBin]
            : ['-std=c17', '-Wall', '-I', entryDir, '-I', tempDir, resolvedEntry, '-o', outBin, '-lm'];
        const compileArgs =
          cToolchain.kind === 'zig'
            ? [runLanguage === 'cpp' ? 'c++' : 'cc', ...baseFlags]
            : baseFlags;
        const zigCacheDir = path.join(os.tmpdir(), 'draftline-zig-cache');
        if (cToolchain.kind === 'zig') {
          fs.mkdirSync(zigCacheDir, { recursive: true });
        }

        const compileStart = Date.now();
        const compileResult = await new Promise<{
          exitCode: number | null;
          timedOut: boolean;
          stderr: string;
        }>((resolve) => {
          let settled = false;
          let stderrBytes = 0;
          const stderrChunks: Buffer[] = [];
          let timedOut = false;
          let cChild: ReturnType<typeof spawn>;

          try {
            cChild = spawn(cToolchain.compilerPath, compileArgs, {
              cwd: tempDir,
              shell: false,
              stdio: ['ignore', 'pipe', 'pipe'],
              env: {
                PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
                HOME: tempDir,
                TMPDIR: tempDir,
                LC_ALL: 'C.UTF-8',
                ...(cToolchain.kind === 'zig'
                  ? { ZIG_GLOBAL_CACHE_DIR: zigCacheDir, ZIG_LOCAL_CACHE_DIR: zigCacheDir }
                  : {}),
              },
            });
          } catch (err) {
            resolve({
              exitCode: 1,
              timedOut: false,
              stderr: err instanceof Error ? err.message : 'Unable to start compiler.',
            });
            return;
          }

          session.child = cChild;

          const finishCompile = (code: number | null) => {
            if (settled) return;
            settled = true;
            clearTimeout(cTimer);
            session.child = null;
            resolve({
              exitCode: code,
              timedOut,
              stderr: cleanTempPaths(Buffer.concat(stderrChunks).toString('utf8')),
            });
          };

          const cTimer = setTimeout(
            () => {
              timedOut = true;
              try {
                cChild.kill('SIGTERM');
              } catch {
                // ignore
              }
              setTimeout(() => {
                try {
                  cChild.kill('SIGKILL');
                } catch {
                  // ignore
                }
              }, 350);
            },
            cToolchain.kind === 'zig' ? 90000 : RUN_SESSION_COMPILE_TIMEOUT_MS,
          );

          cChild.stderr?.on('data', (chunk: Buffer) => {
            if (stderrBytes < 64 * 1024) {
              const slice = chunk.subarray(0, 64 * 1024 - stderrBytes);
              stderrChunks.push(slice);
              stderrBytes += slice.length;
            }
          });
          cChild.on('error', (err: NodeJS.ErrnoException) => {
            const msg =
              err.code === 'ENOENT'
                ? 'C/C++ compiler is not installed on the server.'
                : err.message;
            stderrChunks.push(Buffer.from(msg, 'utf8'));
            finishCompile(1);
          });
          cChild.on('close', finishCompile);
        });

        compileMs = Date.now() - compileStart;

        if (session.closed) {
          session.cleanup();
          return;
        }

        if (compileResult.timedOut || compileResult.exitCode !== 0 || !fs.existsSync(outBin)) {
          if (compileResult.stderr) {
            writeEvent({ type: 'stderr', text: compileResult.stderr });
          }
          writeEvent({
            type: 'exit',
            ok: false,
            compileFailed: true,
            compileMs,
            exitCode: compileResult.exitCode ?? 1,
            timedOut: compileResult.timedOut,
            durationMs: Date.now() - startMs,
          });
          session.cleanup();
          return;
        }

        if (compileResult.stderr.trim()) {
          writeEvent({ type: 'warn', text: compileResult.stderr.trim() });
        }

        command = HAS_STDBUF ? 'stdbuf' : outBin;
        args = HAS_STDBUF ? ['-o0', '-e0', outBin] : [];
        cwd = entryDir;
        extraEnv = {};
      } else if (runLanguage === 'java') {
        const javaToolchain = await ensureJavaToolchain((msg) =>
          writeEvent({ type: 'warn', text: msg }),
        );
        if (session.closed) {
          session.cleanup();
          return;
        }
        if (!javaToolchain) {
          writeEvent({
            type: 'stderr',
            text: 'Java compiler (javac) is unavailable on this server environment and automatic JDK setup could not complete.',
          });
          writeEvent({
            type: 'exit',
            ok: false,
            compileFailed: true,
            compileMs: 0,
            exitCode: 1,
            timedOut: false,
            durationMs: Date.now() - startMs,
          });
          session.cleanup();
          return;
        }

        const entryContent = cleanFiles.find((f) => f.path === entryPath)?.content || '';
        const classesDir = path.join(tempDir, '__draftline_java_classes');
        fs.mkdirSync(classesDir, { recursive: true });
        const { compileTarget, mainClassName, remapStderr } = prepareJavaEntryTarget(
          entryContent,
          resolvedEntry,
          entryDir,
        );

        const compileStart = Date.now();
        const compileResult = await new Promise<{
          exitCode: number | null;
          timedOut: boolean;
          stderr: string;
        }>((resolve) => {
          let settled = false;
          let stderrBytes = 0;
          const stderrChunks: Buffer[] = [];
          let timedOut = false;
          let jChild: ReturnType<typeof spawn>;

          try {
            jChild = spawn(
              javaToolchain.javacPath,
              [
                '-encoding',
                'UTF-8',
                '-d',
                classesDir,
                '-sourcepath',
                `${entryDir}${path.delimiter}${tempDir}`,
                compileTarget,
              ],
              {
                cwd: tempDir,
                shell: false,
                stdio: ['ignore', 'pipe', 'pipe'],
                env: {
                  PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
                  HOME: tempDir,
                  TMPDIR: tempDir,
                  LC_ALL: 'C.UTF-8',
                },
              },
            );
          } catch (err) {
            resolve({
              exitCode: 1,
              timedOut: false,
              stderr: err instanceof Error ? err.message : 'Unable to start Java compiler.',
            });
            return;
          }

          session.child = jChild;

          const finishCompile = (code: number | null) => {
            if (settled) return;
            settled = true;
            clearTimeout(jTimer);
            session.child = null;
            resolve({
              exitCode: code,
              timedOut,
              stderr: remapStderr(cleanTempPaths(Buffer.concat(stderrChunks).toString('utf8'))),
            });
          };

          const jTimer = setTimeout(() => {
            timedOut = true;
            try {
              jChild.kill('SIGTERM');
            } catch {
              // ignore
            }
            setTimeout(() => {
              try {
                jChild.kill('SIGKILL');
              } catch {
                // ignore
              }
            }, 350);
          }, RUN_SESSION_COMPILE_TIMEOUT_MS);

          jChild.stderr?.on('data', (chunk: Buffer) => {
            if (stderrBytes < 64 * 1024) {
              const slice = chunk.subarray(0, 64 * 1024 - stderrBytes);
              stderrChunks.push(slice);
              stderrBytes += slice.length;
            }
          });
          jChild.on('error', (err: NodeJS.ErrnoException) => {
            const msg =
              err.code === 'ENOENT'
                ? 'Java compiler (javac) is not installed on this server environment.'
                : err.message;
            stderrChunks.push(Buffer.from(msg, 'utf8'));
            finishCompile(1);
          });
          jChild.on('close', finishCompile);
        });

        compileMs = Date.now() - compileStart;

        if (session.closed) {
          session.cleanup();
          return;
        }

        if (compileResult.timedOut || compileResult.exitCode !== 0) {
          if (compileResult.stderr) {
            writeEvent({ type: 'stderr', text: compileResult.stderr });
          }
          writeEvent({
            type: 'exit',
            ok: false,
            compileFailed: true,
            compileMs,
            exitCode: compileResult.exitCode ?? 1,
            timedOut: compileResult.timedOut,
            durationMs: Date.now() - startMs,
          });
          session.cleanup();
          return;
        }

        if (compileResult.stderr.trim()) {
          writeEvent({ type: 'warn', text: compileResult.stderr.trim() });
        }

        const resolvedRunTarget = await resolveJavaRunnableClass(
          javaToolchain,
          classesDir,
          tempDir,
          mainClassName,
        );
        if (session.closed) {
          session.cleanup();
          return;
        }
        if (resolvedRunTarget.error) {
          writeEvent({ type: 'stderr', text: resolvedRunTarget.error });
          writeEvent({
            type: 'exit',
            ok: false,
            compileFailed: false,
            compileMs,
            exitCode: 1,
            timedOut: false,
            durationMs: Date.now() - startMs,
          });
          session.cleanup();
          return;
        }

        command = HAS_STDBUF ? 'stdbuf' : javaToolchain.javaPath;
        args = HAS_STDBUF
          ? ['-o0', '-e0', javaToolchain.javaPath, '-cp', classesDir, resolvedRunTarget.runClass]
          : ['-cp', classesDir, resolvedRunTarget.runClass];
        cwd = entryDir;
        extraEnv = {};
      } else if (runLanguage === 'python') {
        const pythonPath = await ensurePythonToolchain((msg) =>
          writeEvent({ type: 'warn', text: msg }),
        );
        if (session.closed) {
          session.cleanup();
          return;
        }
        if (!pythonPath) {
          writeEvent({
            type: 'stderr',
            text: 'Python 3 runtime is unavailable on this server environment and automatic setup could not complete.',
          });
          writeEvent({
            type: 'exit',
            ok: false,
            compileFailed: false,
            exitCode: 1,
            timedOut: false,
            durationMs: Date.now() - startMs,
          });
          session.cleanup();
          return;
        }
        command = pythonPath;
        args = ['-u', resolvedEntry];
        cwd = entryDir;
        extraEnv = {
          PYTHONPATH: `${entryDir}${path.delimiter}${tempDir}`,
          PYTHONUNBUFFERED: '1',
          PYTHONDONTWRITEBYTECODE: '1',
          PYTHONIOENCODING: 'utf-8',
        };
      } else if (runLanguage === 'typescript') {
        const tsxCli = path.resolve(__dirname, 'node_modules', 'tsx', 'dist', 'cli.mjs');
        command = process.execPath;
        if (fs.existsSync(tsxCli)) {
          args = [tsxCli, resolvedEntry];
        } else {
          const outMjs = path.join(tempDir, '__draftline_ts_entry.mjs');
          await esbuildBuild({
            entryPoints: [resolvedEntry],
            bundle: true,
            platform: 'node',
            format: 'esm',
            outfile: outMjs,
            logLevel: 'silent',
          });
          args = [outMjs];
        }
      }

      writeEvent({ type: 'status', phase: 'running', compileMs });

      const child = spawn(command, args, {
        cwd,
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
          HOME: tempDir,
          TMPDIR: tempDir,
          LC_ALL: 'C.UTF-8',
          ...extraEnv,
        },
      });
      session.child = child;
      session.resetIdleTimer();
      session.maxTimer = setTimeout(() => {
        session.stopProcess('Execution reached maximum runtime limit (120s).');
      }, RUN_SESSION_MAX_DURATION_MS);

      let totalOutputBytes = 0;
      let outputLimitReached = false;

      if (child.stdin) {
        child.stdin.on('error', () => {
          // Ignore EPIPE when child exits early
        });
        if (initialStdin) {
          try {
            child.stdin.write(initialStdin);
          } catch {
            // ignore
          }
        }
      }

      child.stdout?.on('data', (chunk: Buffer) => {
        if (outputLimitReached) return;
        session.resetIdleTimer();
        if (totalOutputBytes + chunk.length > RUN_SESSION_MAX_OUTPUT_BYTES) {
          const allowed = Math.max(0, RUN_SESSION_MAX_OUTPUT_BYTES - totalOutputBytes);
          if (allowed > 0) {
            writeEvent({
              type: 'stdout',
              text: cleanTempPaths(chunk.subarray(0, allowed).toString('utf8')),
            });
          }
          outputLimitReached = true;
          session.stopProcess('Output truncated after 128 KB limit.');
          return;
        }
        totalOutputBytes += chunk.length;
        writeEvent({
          type: 'stdout',
          text: cleanTempPaths(chunk.toString('utf8')),
        });
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        if (outputLimitReached) return;
        session.resetIdleTimer();
        if (totalOutputBytes + chunk.length > RUN_SESSION_MAX_OUTPUT_BYTES) {
          const allowed = Math.max(0, RUN_SESSION_MAX_OUTPUT_BYTES - totalOutputBytes);
          if (allowed > 0) {
            writeEvent({
              type: 'stderr',
              text: cleanTempPaths(chunk.subarray(0, allowed).toString('utf8')),
            });
          }
          outputLimitReached = true;
          session.stopProcess('Output truncated after 128 KB limit.');
          return;
        }
        totalOutputBytes += chunk.length;
        writeEvent({
          type: 'stderr',
          text: cleanTempPaths(chunk.toString('utf8')),
        });
      });

      child.on('error', (err: NodeJS.ErrnoException) => {
        const msg =
          err.code === 'ENOENT'
            ? `Runtime "${command}" is not installed on the server.`
            : err.message;
        writeEvent({ type: 'error', text: msg });
        writeEvent({
          type: 'exit',
          ok: false,
          compileFailed: false,
          compileMs,
          exitCode: 1,
          timedOut: false,
          durationMs: Date.now() - startMs,
        });
        session.cleanup();
      });

      child.on('close', (code) => {
        writeEvent({
          type: 'exit',
          ok: code === 0 && !session.closed,
          compileFailed: false,
          compileMs,
          exitCode: code,
          timedOut: false,
          durationMs: Date.now() - startMs,
        });
        session.cleanup();
      });
    } catch (err) {
      writeEvent({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to start execution session.',
      });
      writeEvent({
        type: 'exit',
        ok: false,
        compileFailed: false,
        exitCode: 1,
        timedOut: false,
        durationMs: Date.now() - startMs,
      });
      session.cleanup();
    }
  });

  app.post('/api/local-run/session/:id/input', (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const sessionId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const session = sessionId ? activeRunSessions.get(sessionId) : undefined;
    if (!session || session.closed || !session.child || !session.child.stdin) {
      res.status(404).json({ error: 'Run session is no longer active.' });
      return;
    }

    const sendEof = req.body?.eof === true;
    const text = typeof req.body?.text === 'string' ? req.body.text.slice(0, 16 * 1024) : '';

    try {
      session.resetIdleTimer();
      if (sendEof) {
        if (!session.stdinClosed) {
          session.stdinClosed = true;
          session.child.stdin.end();
        }
        res.json({ ok: true, eof: true });
        return;
      }

      if (session.stdinClosed || session.child.stdin.destroyed) {
        res.status(409).json({ error: 'Program standard input stream is already closed.' });
        return;
      }

      session.child.stdin.write(text);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to send input to running program.',
      });
    }
  });

  app.post('/api/local-run/session/:id/stop', (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const sessionId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const session = sessionId ? activeRunSessions.get(sessionId) : undefined;
    if (!session) {
      res.json({ ok: true, alreadyFinished: true });
      return;
    }

    session.stopProcess('Execution stopped by user.');
    res.json({ ok: true });
  });

  app.post('/api/local-run/terminal/exec', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const rawCommand = typeof req.body?.command === 'string' ? req.body.command.trim() : '';
    const rawFiles = Array.isArray(req.body?.files) ? (req.body.files as WorkspaceSyncFileInput[]) : [];
    const rawFolders = Array.isArray(req.body?.folders)
      ? req.body.folders.filter((f: unknown): f is string => typeof f === 'string')
      : [];
    const requestedWorkspaceId =
      typeof req.body?.workspaceId === 'string' ? req.body.workspaceId : undefined;

    if (!rawCommand || rawCommand.length > 4000) {
      res.status(400).json({ error: 'A valid terminal command is required.' });
      return;
    }

    if (activeRunSessions.size >= MAX_ACTIVE_RUN_SESSIONS) {
      const oldestKey = activeRunSessions.keys().next().value;
      if (oldestKey) {
        activeRunSessions.get(oldestKey)?.stopProcess('Session limit reached.');
      }
    }

    const ws = getOrCreateTerminalWorkspace(requestedWorkspaceId);
    const sessionId = crypto.randomBytes(16).toString('hex');
    const startMs = Date.now();

    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (res.writableEnded || res.destroyed) return;
      try {
        res.write(`${JSON.stringify(payload)}\n`);
      } catch {
        // ignore broken client pipe
      }
    };

    let cleanedUp = false;
    const TERM_IDLE_TIMEOUT_MS = 90_000;
    const TERM_MAX_DURATION_MS = 180_000;
    const TERM_MAX_OUTPUT_BYTES = 256 * 1024;

    const session: ActiveRunSession = {
      id: sessionId,
      tempDir: ws.rootDir,
      child: null,
      closed: false,
      stdinClosed: false,
      idleTimer: null,
      maxTimer: null,
      killTimer: null,
      resetIdleTimer: () => {
        if (session.closed) return;
        if (session.idleTimer) clearTimeout(session.idleTimer);
        session.idleTimer = setTimeout(() => {
          session.stopProcess('Command timed out due to inactivity (90s).');
        }, TERM_IDLE_TIMEOUT_MS);
      },
      stopProcess: (reason?: string) => {
        if (session.closed) return;
        session.closed = true;
        if (reason) {
          writeEvent({ type: 'warn', text: reason });
        }
        const proc = session.child;
        if (proc && !proc.killed) {
          try {
            proc.kill('SIGTERM');
          } catch {
            // ignore
          }
          session.killTimer = setTimeout(() => {
            try {
              proc.kill('SIGKILL');
            } catch {
              // ignore
            }
          }, 350);
        } else {
          session.cleanup();
        }
      },
      cleanup: () => {
        if (cleanedUp) return;
        cleanedUp = true;
        if (session.idleTimer) {
          clearTimeout(session.idleTimer);
          session.idleTimer = null;
        }
        if (session.maxTimer) {
          clearTimeout(session.maxTimer);
          session.maxTimer = null;
        }
        if (session.killTimer) {
          clearTimeout(session.killTimer);
          session.killTimer = null;
        }
        activeRunSessions.delete(sessionId);
        // Preserve ws.rootDir across commands so node_modules and cwd persist
        if (!res.writableEnded && !res.destroyed) {
          try {
            res.end();
          } catch {
            // ignore
          }
        }
      },
    };

    activeRunSessions.set(sessionId, session);
    session.maxTimer = setTimeout(() => {
      session.stopProcess('Command reached maximum runtime limit (180s).');
    }, TERM_MAX_DURATION_MS);
    session.resetIdleTimer();

    res.on('close', () => {
      if (!res.writableEnded) {
        session.stopProcess();
      }
    });

    try {
      syncIncomingFilesToWorkspace(ws, rawFiles, rawFolders);
      const beforeSnapshot = snapshotTextFiles(ws.rootDir);

      writeEvent({
        type: 'session',
        sessionId,
        workspaceId: ws.id,
        cwd: formatVirtualCwd(ws.rootDir, ws.cwd),
      });

      const parsed = parseCommandLine(rawCommand);
      if (parsed.error) {
        writeEvent({ type: 'stderr', text: `${parsed.error}\n` });
        writeEvent({
          type: 'exit',
          ok: false,
          exitCode: 2,
          durationMs: Date.now() - startMs,
        });
        session.cleanup();
        return;
      }

      if (parsed.steps.length === 0) {
        writeEvent({
          type: 'exit',
          ok: true,
          exitCode: 0,
          durationMs: Date.now() - startMs,
        });
        session.cleanup();
        return;
      }

      const totalOutputBytesRef = { count: 0 };
      let lastExitCode = 0;

      for (let i = 0; i < parsed.steps.length; i++) {
        if (session.closed) break;
        const step = parsed.steps[i];
        if (i > 0) {
          const prevConnector = parsed.steps[i - 1].connectorAfter;
          if (prevConnector === '&&' && lastExitCode !== 0) continue;
          if (prevConnector === '||' && lastExitCode === 0) continue;
        }

        const result = await executeTerminalCommandStep({
          step,
          ws,
          hostRootDir: __dirname,
          session,
          writeEvent,
          totalOutputBytesRef,
          maxOutputBytes: TERM_MAX_OUTPUT_BYTES,
        });

        if (result.clearScreen) {
          writeEvent({ type: 'clear' });
        }
        lastExitCode = result.exitCode;
      }

      const afterFolders = listWorkspaceFolders(ws.rootDir);
      const syncPayload = collectWorkspaceSyncChanges(ws, beforeSnapshot, afterFolders);

      writeEvent({
        type: 'cwd',
        cwd: formatVirtualCwd(ws.rootDir, ws.cwd),
      });
      writeEvent({
        type: 'sync',
        updatedFiles: syncPayload.updatedFiles,
        deletedPaths: syncPayload.deletedPaths,
        folders: syncPayload.folders,
      });
      writeEvent({
        type: 'exit',
        ok: lastExitCode === 0 && !session.closed,
        exitCode: session.closed ? 130 : lastExitCode,
        durationMs: Date.now() - startMs,
      });
      session.cleanup();
    } catch (err) {
      writeEvent({
        type: 'stderr',
        text: `${err instanceof Error ? err.message : 'Unable to execute command.'}\n`,
      });
      writeEvent({
        type: 'exit',
        ok: false,
        exitCode: 1,
        durationMs: Date.now() - startMs,
      });
      session.cleanup();
    }
  });

  app.post('/api/local-run/terminal/reset', (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const workspaceId = typeof req.body?.workspaceId === 'string' ? req.body.workspaceId : '';
    const reset = resetTerminalWorkspace(workspaceId);
    res.json({ ok: true, reset });
  });

  app.post('/api/workspace/audit/prescan', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const projectTitle =
      typeof req.body?.projectTitle === 'string' ? req.body.projectTitle.slice(0, 120) : 'Untitled Project';
    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : null;
    if (!rawFiles || rawFiles.length === 0) {
      res.status(400).json({ error: 'Workspace files are required to run a site test and audit.' });
      return;
    }

    try {
      const preScan = await runWorkspacePreScan({
        projectTitle,
        files: rawFiles,
      });
      res.json(preScan);
    } catch (err) {
      if (err instanceof AuditHttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to complete workspace pre-scan.',
      });
    }
  });

  app.post('/api/workspace/audit', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const projectTitle =
      typeof req.body?.projectTitle === 'string' ? req.body.projectTitle.slice(0, 120) : 'Untitled Project';
    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : null;
    if (!rawFiles || rawFiles.length === 0) {
      res.status(400).json({ error: 'Workspace files are required to run a site test and audit.' });
      return;
    }

    try {
      const report = await runWorkspaceAiAudit({
        projectTitle,
        files: rawFiles,
      });
      res.json(report);
    } catch (err) {
      if (err instanceof AuditHttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to complete website audit.',
      });
    }
  });

  // 1. GitHub connection status & callback info
  app.get('/api/github/status', (req, res) => {
    const session = getSessionFromReq(req);
    const configured = isOAuthConfigured();
    res.json({
      configured,
      connected: Boolean(session),
      callbackUrl: getRedirectUri(),
      ephemeralSession: !HAS_PERSISTENT_SESSION_SECRET,
      tokenType: session
        ? session.tokenType || (isFineGrainedToken(session.accessToken) ? 'fine_grained' : 'classic')
        : null,
      scopes: session?.scopes || [],
      user: session
        ? {
            login: session.login,
            name: session.name,
            avatarUrl: session.avatarUrl,
            profileUrl: session.profileUrl,
          }
        : null,
    });
  });

  // 2. Construct GitHub OAuth authorization URL for popup flow
  app.get('/api/github/auth-url', (_req, res) => {
    if (!isOAuthConfigured()) {
      res.status(503).json({
        error: 'GitHub OAuth is not configured yet. Connect with a Personal Access Token or add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in AI Studio Secrets.',
        callbackUrl: getRedirectUri(),
      });
      return;
    }

    const state = createSignedState();
    const params = new URLSearchParams({
      client_id: getGitHubClientId(),
      redirect_uri: getRedirectUri(),
      scope: 'read:user repo',
      state,
    });

    res.json({
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
      callbackUrl: getRedirectUri(),
    });
  });

  // 3. GitHub OAuth Callback (handles both /auth/github/callback and trailing slash)
  const callbackHandler = async (req: express.Request, res: express.Response) => {
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const oauthErrorDesc =
      typeof req.query.error_description === 'string' ? req.query.error_description : '';
    if (oauthError) {
      res.status(400).send(
        `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:24px"><p>GitHub sign-in was cancelled or denied (${oauthErrorDesc || oauthError}). You can close this window.</p></body></html>`,
      );
      return;
    }

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state || !verifySignedState(state)) {
      res.status(400).send(`<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:24px"><p>GitHub sign-in verification failed or expired. Please close this window and try again.</p></body></html>`);
      return;
    }

    if (!isOAuthConfigured()) {
      res.status(500).send('GitHub OAuth credentials missing on server.');
      return;
    }

    try {
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: getGitHubClientId(),
          client_secret: getGitHubClientSecret(),
          code,
          redirect_uri: getRedirectUri(),
        }),
      });

      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenJson.access_token) {
        const detail = tokenJson.error_description || tokenJson.error || 'authorization failed';
        res.status(400).send(`<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:24px"><p>GitHub authorization could not be completed (${detail}). Please close this window and retry.</p></body></html>`);
        return;
      }

      const userRes = await githubFetch('/user', tokenJson.access_token);
      if (!userRes.ok) {
        res.status(502).send('Failed to fetch GitHub profile.');
        return;
      }

      const ghUser = (await userRes.json()) as {
        login: string;
        name: string | null;
        avatar_url: string;
        html_url: string;
      };

      const userSummary = {
        login: ghUser.login,
        name: ghUser.name || ghUser.login,
        avatarUrl: ghUser.avatar_url,
        profileUrl: ghUser.html_url,
      };

      const encrypted = encryptSession({
        accessToken: tokenJson.access_token,
        ...userSummary,
        issuedAt: Date.now(),
        tokenType: 'oauth',
      });

      const ninetyDaysSec = 60 * 60 * 24 * 90;
      setSessionCookie(res, encrypted, ninetyDaysSec);

      // Single-use handoff token so the iframe can set its own cookie even if browser isolates popup cookies
      const now = Date.now();
      for (const [k, v] of oauthHandoffs.entries()) {
        if (v.expiresAt <= now) oauthHandoffs.delete(k);
      }
      const handoff = crypto.randomBytes(24).toString('hex');
      oauthHandoffs.set(handoff, {
        encryptedSession: encrypted,
        user: userSummary,
        expiresAt: now + 2 * 60 * 1000,
      });

      res.send(`<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>GitHub Connected</title></head>
  <body style="font-family:system-ui,sans-serif;padding:32px;text-align:center;">
    <p>GitHub connected. Returning to Lostatom...</p>
    <script>
      if (window.opener) {
        window.opener.postMessage({ type: 'GITHUB_OAUTH_SUCCESS', handoff: ${JSON.stringify(handoff)} }, '*');
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
  </body>
</html>`);
    } catch (err) {
      console.error('GitHub callback error:', err);
      res.status(500).send('Unable to complete GitHub sign-in.');
    }
  };

  app.get(['/auth/github/callback', '/auth/github/callback/'], callbackHandler);

  // 3b. Complete OAuth session handoff inside the iframe context
  app.post('/api/github/complete', (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const handoff = typeof req.body?.handoff === 'string' ? req.body.handoff.trim() : '';
    const record = handoff ? oauthHandoffs.get(handoff) : undefined;
    if (!record || record.expiresAt <= Date.now()) {
      if (handoff) oauthHandoffs.delete(handoff);
      const existing = getSessionFromReq(req);
      if (existing) {
        res.json({
          connected: true,
          user: {
            login: existing.login,
            name: existing.name,
            avatarUrl: existing.avatarUrl,
            profileUrl: existing.profileUrl,
          },
        });
        return;
      }
      res.status(400).json({ error: 'OAuth handoff expired or invalid.' });
      return;
    }
    oauthHandoffs.delete(handoff);
    setSessionCookie(res, record.encryptedSession, 60 * 60 * 24 * 30);
    res.json({ connected: true, user: record.user });
  });

  function isFineGrainedToken(token: string): boolean {
    return token.startsWith('github_pat_');
  }

  class GitHubWriteError extends Error {
    status: number;
    workflowBlocked?: boolean;
    constructor(message: string, status = 400, workflowBlocked = false) {
      super(message);
      this.name = 'GitHubWriteError';
      this.status = status;
      this.workflowBlocked = workflowBlocked;
    }
  }

  function formatGitHubWriteError(params: {
    action: 'create_repo' | 'write_files' | 'access_repo';
    status: number;
    message: string;
    token: string;
    target?: string;
    step?: string;
    hasWorkflowFiles?: boolean;
  }): GitHubWriteError {
    const { action, status, message, token, target, step, hasWorkflowFiles } = params;
    const fineGrained = isFineGrainedToken(token);
    const cleanDetail = message.trim();
    const detailSuffix = cleanDetail ? ` (GitHub HTTP ${status}${step ? ` · ${step}` : ''}: ${cleanDetail})` : '';
    const isWorkflowBlock =
      /workflow/i.test(cleanDetail) ||
      Boolean(hasWorkflowFiles && status === 403 && /resource not accessible|refusing to allow|permission/i.test(cleanDetail));

    if (isWorkflowBlock) {
      return new GitHubWriteError(
        fineGrained
          ? `Your fine-grained token cannot push files under .github/workflows/. Enable "Workflows: Read and write" on your token, reconnect with a Classic token (repo + workflow checked), or push without workflow files.${detailSuffix}`
          : `Your Classic GitHub token is missing the "workflow" scope needed to push .github/workflows/ files. Update your token with "repo" + "workflow" checked, or push without workflow files.${detailSuffix}`,
        status === 403 ? 403 : 400,
        true,
      );
    }

    const isPermErr =
      status === 403 ||
      status === 404 ||
      /resource not accessible|not found|permission|forbidden|insufficient/i.test(cleanDetail);
    if (!isPermErr) {
      return new GitHubWriteError(`${cleanDetail || 'GitHub write request failed.'}${step ? ` (${step})` : ''}`, status >= 400 && status < 600 ? status : 400);
    }
    if (action === 'create_repo') {
      return new GitHubWriteError(
        fineGrained
          ? `Fine-grained GitHub token cannot create repositories. Enable "Administration: Read and write" and "Contents: Read and write" on your token, or reconnect with a Classic token that has "repo" checked.${detailSuffix}`
          : `GitHub denied repository creation. Reconnect with a Classic Personal Access Token with "repo" checked (or create the repo on GitHub first and select Existing Repository).${detailSuffix}`,
        status === 403 ? 403 : 400,
      );
    }
    if (action === 'write_files') {
      const repoLabel = target ? ` to ${target}` : '';
      return new GitHubWriteError(
        fineGrained
          ? `GitHub denied writing files${repoLabel}. Open your fine-grained token settings, select ${target || 'this repository'}, and set "Contents" to "Read and write" (not Read-only) — or switch to a Classic token with "repo" checked.${detailSuffix}`
          : `GitHub denied writing files${repoLabel}. Make sure your Classic token has the "repo" scope checked and you have write access to this repository.${detailSuffix}`,
        status === 403 ? 403 : 400,
      );
    }
    return new GitHubWriteError(
      fineGrained
        ? `Repository${target ? ` ${target}` : ''} was not found or is not included in your fine-grained GitHub token. Select this repository with "Contents: Read and write", or switch to a Classic token with "repo" checked.${detailSuffix}`
        : `Repository${target ? ` ${target}` : ''} was not found or missing access permissions. Make sure your Classic token has the "repo" scope checked.${detailSuffix}`,
      status === 403 ? 403 : 400,
    );
  }

  // 3c. Connect GitHub via Personal Access Token (works immediately without OAuth App setup)
  app.post('/api/github/token', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rawInput = typeof req.body?.accessToken === 'string' ? req.body.accessToken : '';
    const token = rawInput
      .trim()
      .replace(/^Bearer\s+/i, '')
      .replace(/^['"]+|['"]+$/g, '')
      .trim();
    if (!token || token.length < 16 || token.length > 512 || /\s/.test(token)) {
      res.status(400).json({ error: 'Enter a valid GitHub Personal Access Token (no spaces).' });
      return;
    }

    try {
      const userRes = await githubFetch('/user', token);
      if (!userRes.ok) {
        res.status(401).json({
          error:
            userRes.status === 401
              ? 'GitHub rejected that Personal Access Token. Check that it was copied completely and has not expired.'
              : 'Unable to verify GitHub Personal Access Token.',
        });
        return;
      }

      const rawScopes = userRes.headers.get('x-oauth-scopes');
      let tokenType: 'classic' | 'fine_grained' = isFineGrainedToken(token) ? 'fine_grained' : 'classic';
      let scopes: string[] = [];
      if (rawScopes !== null) {
        tokenType = 'classic';
        scopes = rawScopes
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        if (!scopes.includes('repo') && !scopes.includes('public_repo')) {
          res.status(400).json({
            error:
              "Your Classic GitHub token is missing the 'repo' scope. Click 'Create classic token' above to create one with 'repo', 'read:user', and 'workflow' checked.",
          });
          return;
        }
      } else {
        tokenType = 'fine_grained';
        // Fine-grained PAT (github_pat_...): GitHub omits x-oauth-scopes, so verify repo access explicitly.
        const probeRes = await githubFetch(
          '/user/repos?per_page=10&sort=updated&affiliation=owner,collaborator',
          token,
        );
        if (probeRes.status === 403) {
          res.status(400).json({
            error:
              'Your fine-grained GitHub token does not allow repository access. Enable "Contents: Read and write" (plus "Administration: Read and write" to create new repos), or use a Classic token with "repo" checked.',
          });
          return;
        }
        if (probeRes.ok) {
          const probeRepos = (await probeRes.json().catch(() => [])) as Array<{
            permissions?: { push?: boolean };
          }>;
          if (
            Array.isArray(probeRepos) &&
            probeRepos.length > 0 &&
            probeRepos.every((r) => r.permissions && r.permissions.push === false)
          ) {
            res.status(400).json({
              error:
                'Your fine-grained GitHub token is read-only. Enable "Contents: Read and write" on your token (or reconnect with a Classic token with "repo" checked) so you can push code.',
            });
            return;
          }
        }
      }

      const ghUser = (await userRes.json()) as {
        login: string;
        name: string | null;
        avatar_url: string;
        html_url: string;
      };

      const userSummary = {
        login: ghUser.login,
        name: ghUser.name || ghUser.login,
        avatarUrl: ghUser.avatar_url,
        profileUrl: ghUser.html_url,
      };

      const encrypted = encryptSession({
        accessToken: token,
        ...userSummary,
        issuedAt: Date.now(),
        tokenType,
        scopes,
      });

      const ninetyDaysSec = 60 * 60 * 24 * 90;
      setSessionCookie(res, encrypted, ninetyDaysSec);
      res.json({ connected: true, user: userSummary, tokenType, scopes });
    } catch {
      res.status(502).json({ error: 'Failed to reach GitHub API.' });
    }
  });

  // 4. Disconnect GitHub session
  app.post('/api/github/disconnect', (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    setSessionCookie(res, '', 0);
    res.json({ disconnected: true });
  });

  // 5. List connected user's GitHub repositories
  app.get('/api/github/repos', async (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'GitHub account not connected.' });
      return;
    }

    try {
      const ghRes = await githubFetch(
        '/user/repos?sort=pushed&per_page=100&affiliation=owner,collaborator',
        session.accessToken,
      );
      if (!ghRes.ok) {
        res.status(ghRes.status).json({ error: 'Unable to load GitHub repositories.' });
        return;
      }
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

      res.json({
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
      res.status(500).json({ error: 'Failed to query GitHub repositories.' });
    }
  });

  // 6. Import website files from a connected repo OR any public GitHub URL
  app.post('/api/github/import', async (req, res) => {
    const repoInput = typeof req.body?.repo === 'string' ? req.body.repo : '';
    const parsed = parseRepoReference(repoInput);
    if (!parsed) {
      res.status(400).json({
        error: 'Enter a valid GitHub repository (e.g. owner/repo or https://github.com/owner/repo).',
      });
      return;
    }

    const session = getSessionFromReq(req);
    try {
      const imported = await extractWebsiteFilesFromRepo(
        parsed.owner,
        parsed.repo,
        session?.accessToken,
        {
          branch: parsed.branch,
          targetDir: parsed.targetDir,
          allowAnyRepoFiles: true,
        },
      );
      res.json(imported);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to import repository.',
      });
    }
  });

  // 7. Push project files (original or modified Workbench build) to a GitHub repository (single atomic commit)
  app.post('/api/github/push', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const session = getSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'Connect your GitHub account first to push code.' });
      return;
    }

    const rawName = typeof req.body?.repoName === 'string' ? req.body.repoName.trim() : '';
    const isPrivate = Boolean(req.body?.isPrivate);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : rawName;
    const htmlCode = typeof req.body?.htmlCode === 'string' ? req.body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof req.body?.cssCode === 'string' ? req.body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof req.body?.jsCode === 'string' ? req.body.jsCode.slice(0, 100000) : '';

    if (!rawName || !/^[a-zA-Z0-9_.-]{1,80}$/.test(rawName) || rawName === '.' || rawName === '..') {
      res.status(400).json({ error: 'Repository name must use letters, numbers, hyphens, or underscores.' });
      return;
    }
    if (!htmlCode.trim()) {
      res.status(400).json({ error: 'HTML code is required.' });
      return;
    }

    try {
      let targetRepoUrl = `https://github.com/${session.login}/${rawName}`;
      let defaultBranch = 'main';
      let createdNewRepo = false;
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
          const msg = errBody.message || 'Could not create GitHub repository.';
          throw formatGitHubWriteError({
            action: 'create_repo',
            status: createRes.status,
            message: msg,
            token: session.accessToken,
            step: 'POST /user/repos',
          });
        }
        const created = (await createRes.json()) as { html_url: string; default_branch?: string };
        targetRepoUrl = created.html_url;
        defaultBranch = created.default_branch || 'main';
        createdNewRepo = true;
      } else if (!checkRes.ok) {
        const errBody = (await checkRes.json().catch(() => ({}))) as { message?: string };
        throw formatGitHubWriteError({
          action: 'access_repo',
          status: checkRes.status,
          message: errBody.message || 'Unable to access target GitHub repository.',
          token: session.accessToken,
          target: `${session.login}/${rawName}`,
          step: `GET /repos/${session.login}/${rawName}`,
        });
      } else {
        const repoMeta = (await checkRes.json().catch(() => ({}))) as {
          html_url?: string;
          default_branch?: string;
        };
        if (repoMeta.html_url) targetRepoUrl = repoMeta.html_url;
        if (repoMeta.default_branch) defaultBranch = repoMeta.default_branch;
      }

      let exportHtml = htmlCode;
      if (cssCode.trim() && !/styles\.css/i.test(exportHtml)) {
        exportHtml = /<\/head>/i.test(exportHtml)
          ? exportHtml.replace(/<\/head>/i, '  <link rel="stylesheet" href="./styles.css" />\n</head>')
          : `<link rel="stylesheet" href="./styles.css" />\n${exportHtml}`;
      }
      if (jsCode.trim() && !/script\.js/i.test(exportHtml)) {
        exportHtml = /<\/body>/i.test(exportHtml)
          ? exportHtml.replace(/<\/body>/i, '  <script src="./script.js"></script>\n</body>')
          : `${exportHtml}\n<script src="./script.js"></script>`;
      }

      const filesToCommit: Array<{ path: string; content: string }> = [
        { path: 'index.html', content: exportHtml },
        {
          path: 'README.md',
          content: `# ${title}\n\nExported from Lostatom.\n\nOpen \`index.html\` in your browser or enable GitHub Pages on this repository to host live.\n`,
        },
      ];
      if (cssCode.trim()) filesToCommit.push({ path: 'styles.css', content: cssCode });
      if (jsCode.trim()) filesToCommit.push({ path: 'script.js', content: jsCode });

      // Atomic commit via Git Trees API
      let baseCommitSha: string | null = null;
      const retryDelays = createdNewRepo ? [0, 250, 500] : [0];
      for (const delayMs of retryDelays) {
        if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
        const refRes = await githubFetch(
          `/repos/${session.login}/${rawName}/git/ref/heads/${encodeURIComponent(defaultBranch)}`,
          session.accessToken,
        );
        if (refRes.ok) {
          const refData = (await refRes.json()) as { object?: { sha?: string } };
          baseCommitSha = refData.object?.sha || null;
          if (baseCommitSha) break;
        }
      }

      let remaining = filesToCommit;
      if (!baseCommitSha && filesToCommit.length > 0) {
        const bootstrap = filesToCommit[0];
        const putRes = await githubFetch(
          `/repos/${session.login}/${rawName}/contents/${encodeURIComponent(bootstrap.path)}`,
          session.accessToken,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: `Push ${title} from Lostatom`,
              content: Buffer.from(bootstrap.content, 'utf8').toString('base64'),
            }),
          },
        );
        if (putRes.ok) {
          const putJson = (await putRes.json()) as { commit?: { sha?: string } };
          const seedSha = putJson.commit?.sha || null;
          baseCommitSha = seedSha;
          remaining = filesToCommit.slice(1);
        } else if (putRes.status === 403 || putRes.status === 404) {
          const errBody = (await putRes.json().catch(() => ({}))) as { message?: string };
          throw formatGitHubWriteError({
            action: 'write_files',
            status: putRes.status,
            message: errBody.message || `Failed to write ${bootstrap.path}.`,
            token: session.accessToken,
            target: `${session.login}/${rawName}`,
            step: `PUT contents/${bootstrap.path}`,
          });
        } else {
          const fallbackRef = await githubFetch(
            `/repos/${session.login}/${rawName}/git/ref/heads/${encodeURIComponent(defaultBranch)}`,
            session.accessToken,
          );
          if (fallbackRef.ok) {
            const refData = (await fallbackRef.json()) as { object?: { sha?: string } };
            baseCommitSha = refData.object?.sha || null;
          }
        }
      }

      if (!baseCommitSha) {
        throw new Error('Could not initialize target branch on GitHub repository.');
      }

      if (remaining.length > 0) {
        const baseCommitRes = await githubFetch(
          `/repos/${session.login}/${rawName}/git/commits/${baseCommitSha}`,
          session.accessToken,
        );
        if (!baseCommitRes.ok) {
          throw new Error('Could not read base commit on GitHub.');
        }
        const baseCommitJson = (await baseCommitRes.json()) as { tree?: { sha?: string } };
        const baseTreeSha = baseCommitJson.tree?.sha;
        if (!baseTreeSha) {
          throw new Error('Could not read repository tree.');
        }

        const treeRes = await githubFetch(
          `/repos/${session.login}/${rawName}/git/trees`,
          session.accessToken,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              base_tree: baseTreeSha,
              tree: remaining.map((f) => ({
                path: f.path,
                mode: '100644',
                type: 'blob',
                content: f.content,
              })),
            }),
          },
        );
        if (!treeRes.ok) {
          const errBody = (await treeRes.json().catch(() => ({}))) as { message?: string };
          throw formatGitHubWriteError({
            action: 'write_files',
            status: treeRes.status,
            message: errBody.message || 'Failed to build GitHub file tree.',
            token: session.accessToken,
            target: `${session.login}/${rawName}`,
            step: 'POST git/trees',
          });
        }
        const treeData = (await treeRes.json()) as { sha: string };

        const commitRes = await githubFetch(
          `/repos/${session.login}/${rawName}/git/commits`,
          session.accessToken,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: `Push ${title} from Lostatom`,
              tree: treeData.sha,
              parents: [baseCommitSha],
            }),
          },
        );
        if (!commitRes.ok) {
          const errBody = (await commitRes.json().catch(() => ({}))) as { message?: string };
          throw formatGitHubWriteError({
            action: 'write_files',
            status: commitRes.status,
            message: errBody.message || 'Failed to create Git commit.',
            token: session.accessToken,
            target: `${session.login}/${rawName}`,
            step: 'POST git/commits',
          });
        }
        const commitData = (await commitRes.json()) as { sha: string };

        const updateRefRes = await githubFetch(
          `/repos/${session.login}/${rawName}/git/refs/heads/${encodeURIComponent(defaultBranch)}`,
          session.accessToken,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sha: commitData.sha, force: false }),
          },
        );
        if (!updateRefRes.ok) {
          const errBody = (await updateRefRes.json().catch(() => ({}))) as { message?: string };
          throw formatGitHubWriteError({
            action: 'write_files',
            status: updateRefRes.status,
            message: errBody.message || `Failed to update branch ${defaultBranch}.`,
            token: session.accessToken,
            target: `${session.login}/${rawName}`,
            step: `PATCH branch ${defaultBranch}`,
          });
        }
      }

      res.json({ repoUrl: targetRepoUrl });
    } catch (err) {
      const isTimeout =
        err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
      res.status(isTimeout ? 504 : 400).json({
        error: isTimeout
          ? 'GitHub API request timed out while pushing. Please try again.'
          : err instanceof Error
            ? err.message
            : 'Unable to push project to GitHub.',
      });
    }
  });

  // 8. Sync Workbench modifications directly to an existing or new GitHub repository (single atomic commit)
  app.post('/api/github/sync', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const session = getSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'Connect your GitHub account first to sync modifications.' });
      return;
    }

    const mode = req.body?.mode === 'new' ? 'new' : 'existing';
    const rawRepoFullName = typeof req.body?.repoFullName === 'string' ? req.body.repoFullName.trim() : '';
    const rawNewRepoName = typeof req.body?.newRepoName === 'string' ? req.body.newRepoName.trim() : '';
    const isPrivate = Boolean(req.body?.isPrivate);
    const rawBranch = typeof req.body?.branch === 'string' ? req.body.branch.trim() : '';
    const rawTargetDir = typeof req.body?.targetDir === 'string' ? req.body.targetDir.trim() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'Website Build';
    const rawCommitMessage = typeof req.body?.commitMessage === 'string' ? req.body.commitMessage.trim() : '';
    const includeHostingConfigs = Boolean(req.body?.includeHostingConfigs);
    const enableGitHubPages = Boolean(req.body?.enableGitHubPages);
    const skipWorkflows = Boolean(req.body?.skipWorkflows);
    const htmlCode = typeof req.body?.htmlCode === 'string' ? req.body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof req.body?.cssCode === 'string' ? req.body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof req.body?.jsCode === 'string' ? req.body.jsCode.slice(0, 100000) : '';

    interface IncomingSyncFile {
      path: string;
      content: string;
      encoding: 'utf-8' | 'base64';
      hashOnly?: boolean;
      gitSha1?: string;
    }

    const rawFiles: IncomingSyncFile[] = Array.isArray(req.body?.files)
      ? (req.body.files as Array<{
          path?: unknown;
          content?: unknown;
          encoding?: unknown;
          hashOnly?: unknown;
          gitSha1?: unknown;
        }>)
          .filter(
            (f): f is {
              path: string;
              content?: unknown;
              encoding?: unknown;
              hashOnly?: unknown;
              gitSha1?: unknown;
            } =>
              typeof f?.path === 'string' &&
              (typeof f?.content === 'string' ||
                (Boolean(f?.hashOnly) && typeof f?.gitSha1 === 'string' && /^[a-f0-9]{40}$/i.test(f.gitSha1))),
          )
          .map((f): IncomingSyncFile => {
            const encoding: 'utf-8' | 'base64' = f.encoding === 'base64' ? 'base64' : 'utf-8';
            const cleanPath = f.path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
            if (Boolean(f.hashOnly) && typeof f.gitSha1 === 'string') {
              return {
                path: cleanPath,
                content: '',
                encoding,
                hashOnly: true,
                gitSha1: f.gitSha1.toLowerCase(),
              };
            }
            const maxLen = encoding === 'base64' ? 4_000_000 : 1_500_000;
            return {
              path: cleanPath,
              content: typeof f.content === 'string' ? f.content.slice(0, maxLen) : '',
              encoding,
            };
          })
          .filter((f) => f.path && !f.path.includes('..') && !f.path.startsWith('.git/'))
          .slice(0, 200)
      : [];

    if (!htmlCode.trim() && rawFiles.length === 0) {
      res.status(400).json({ error: 'Source code or files are required to sync.' });
      return;
    }

    if (
      rawBranch &&
      (!/^[a-zA-Z0-9._/-]{1,80}$/.test(rawBranch) ||
        rawBranch.includes('..') ||
        rawBranch.startsWith('/') ||
        rawBranch.endsWith('/') ||
        rawBranch.endsWith('.lock'))
    ) {
      res.status(400).json({ error: 'Invalid Git branch name.' });
      return;
    }

    const cleanDir = rawTargetDir
      .replace(/^\/+|\/+$/g, '')
      .split('/')
      .filter((seg: string) => Boolean(seg) && seg !== '.' && seg !== '..')
      .join('/');

    if (rawTargetDir && rawTargetDir.includes('..')) {
      res.status(400).json({ error: 'Target folder cannot contain "..".' });
      return;
    }

    try {
      let owner = session.login;
      let repo = '';
      let repoUrl = '';
      let defaultBranch = 'main';
      let createdNewRepo = false;
      let prefetchedBranchRefRes: Response | null = null;
      let prefetchedPagesRes: Response | null = null;

      if (mode === 'new') {
        if (
          !rawNewRepoName ||
          !/^[a-zA-Z0-9_.-]{1,80}$/.test(rawNewRepoName) ||
          rawNewRepoName === '.' ||
          rawNewRepoName === '..'
        ) {
          res.status(400).json({
            error: 'New repository name must use letters, numbers, hyphens, dots, or underscores.',
          });
          return;
        }

        const checkRes = await githubFetch(
          `/repos/${session.login}/${rawNewRepoName}`,
          session.accessToken,
        );
        if (checkRes.ok) {
          res.status(409).json({
            error: `Repository "${session.login}/${rawNewRepoName}" already exists. Choose "Existing repository" to sync into it.`,
          });
          return;
        }

        const createRes = await githubFetch('/user/repos', session.accessToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: rawNewRepoName,
            description: `${title} — Synced from Lostatom Workbench`,
            private: isPrivate,
            auto_init: true,
          }),
        });

        if (!createRes.ok) {
          const errBody = (await createRes.json().catch(() => ({}))) as { message?: string };
          const msg = errBody.message || 'Could not create GitHub repository.';
          throw formatGitHubWriteError({
            action: 'create_repo',
            status: createRes.status,
            message: msg,
            token: session.accessToken,
            step: 'POST /user/repos',
          });
        }

        const created = (await createRes.json()) as {
          name: string;
          html_url: string;
          default_branch?: string;
        };
        repo = created.name;
        repoUrl = created.html_url;
        defaultBranch = created.default_branch || 'main';
        createdNewRepo = true;
      } else {
        const parsed = parseRepoReference(rawRepoFullName);
        if (!parsed) {
          res.status(400).json({ error: 'Select or enter a valid GitHub repository (owner/repo).' });
          return;
        }
        owner = parsed.owner;
        repo = parsed.repo;

        // Prefetch repo metadata, target branch ref, and Pages status concurrently when branch is known
        const shouldPrefetchPages = enableGitHubPages && (!cleanDir || cleanDir === 'docs');
        const [repoRes, refResMaybe, pagesResMaybe] = await Promise.all([
          githubFetch(`/repos/${owner}/${repo}`, session.accessToken),
          rawBranch
            ? githubFetch(
                `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(rawBranch)}`,
                session.accessToken,
              ).catch(() => null)
            : Promise.resolve(null),
          shouldPrefetchPages
            ? githubFetch(`/repos/${owner}/${repo}/pages`, session.accessToken, {}, 8000).catch(
                () => null,
              )
            : Promise.resolve(null),
        ]);
        prefetchedBranchRefRes = refResMaybe;
        prefetchedPagesRes = pagesResMaybe;

        if (!repoRes.ok) {
          const errBody = (await repoRes.json().catch(() => ({}))) as { message?: string };
          throw formatGitHubWriteError({
            action: 'access_repo',
            status: repoRes.status,
            message: errBody.message || 'Unable to access the selected GitHub repository.',
            token: session.accessToken,
            target: `${owner}/${repo}`,
            step: `GET /repos/${owner}/${repo}`,
          });
        }
        const repoMeta = (await repoRes.json()) as {
          html_url: string;
          default_branch?: string;
          permissions?: { push?: boolean };
        };
        if (repoMeta.permissions && repoMeta.permissions.push === false) {
          throw new Error('You do not have write access to this repository.');
        }
        repoUrl = repoMeta.html_url;
        defaultBranch = repoMeta.default_branch || 'main';
      }

      const targetBranch = rawBranch || defaultBranch;
      const commitMessage = rawCommitMessage || `Sync ${title} updates from Lostatom`;

      const prefix = cleanDir ? `${cleanDir}/` : '';
      let filesToSync: Array<IncomingSyncFile> = [];

      if (rawFiles.length > 0) {
        filesToSync = rawFiles.map((f) => ({
          ...f,
          path: `${prefix}${f.path}`,
        }));
      } else {
        let exportHtml = htmlCode;
        if (cssCode.trim() && !/styles\.css/i.test(exportHtml)) {
          exportHtml = /<\/head>/i.test(exportHtml)
            ? exportHtml.replace(/<\/head>/i, '  <link rel="stylesheet" href="./styles.css" />\n</head>')
            : `<link rel="stylesheet" href="./styles.css" />\n${exportHtml}`;
        }
        if (jsCode.trim() && !/script\.js/i.test(exportHtml)) {
          exportHtml = /<\/body>/i.test(exportHtml)
            ? exportHtml.replace(/<\/body>/i, '  <script src="./script.js"></script>\n</body>')
            : `${exportHtml}\n<script src="./script.js"></script>`;
        }

        filesToSync = [{ path: `${prefix}index.html`, content: exportHtml, encoding: 'utf-8' }];
        if (cssCode.trim()) {
          filesToSync.push({ path: `${prefix}styles.css`, content: cssCode, encoding: 'utf-8' });
        }
        if (jsCode.trim()) {
          filesToSync.push({ path: `${prefix}script.js`, content: jsCode, encoding: 'utf-8' });
        }
      }

      if (includeHostingConfigs) {
        for (const cfg of buildHostingConfigFiles()) {
          const targetPath = `${prefix}${cfg.path}`;
          if (!filesToSync.some((f) => f.path.toLowerCase() === targetPath.toLowerCase())) {
            filesToSync.push({ path: targetPath, content: cfg.content, encoding: 'utf-8' });
          }
        }
      }
      if (createdNewRepo && !filesToSync.some((f) => f.path.toLowerCase() === 'readme.md')) {
        filesToSync.push({
          path: 'README.md',
          content: `# ${title}\n\nPushed from Lostatom Workspace.\n`,
          encoding: 'utf-8',
        });
      }

      const isWorkflowPath = (p: string) => /(^|\/)\.github\/workflows\//i.test(p);
      let skippedWorkflows: string[] = [];
      if (skipWorkflows) {
        skippedWorkflows = filesToSync.filter((f) => isWorkflowPath(f.path)).map((f) => f.path);
        filesToSync = filesToSync.filter((f) => !isWorkflowPath(f.path));
      }
      const hasWorkflowFiles = filesToSync.some((f) => isWorkflowPath(f.path));

      // Compute/cache SHA-1 for incoming full files > 2KB
      const computeLocalSha1 = (file: IncomingSyncFile): string => {
        if (file.gitSha1) return file.gitSha1;
        const rawBuf =
          file.encoding === 'base64'
            ? Buffer.from(file.content, 'base64')
            : Buffer.from(file.content, 'utf8');
        const sha = crypto
          .createHash('sha1')
          .update(`blob ${rawBuf.length}\0`)
          .update(rawBuf)
          .digest('hex');
        if (!file.hashOnly && file.content.length >= 2048) {
          setGitHubAssetCacheEntry(`${session.login}:${sha}`, file.content, file.encoding);
        }
        return sha;
      };

      // Pre-compute local SHAs for full files immediately
      for (const f of filesToSync) {
        if (!f.hashOnly && !f.gitSha1 && f.content.length >= 2048) {
          f.gitSha1 = computeLocalSha1(f);
        }
      }

      // When createdNewRepo with auto_init: true, retry briefly for GitHub's async initial commit.
      let branchExists = false;
      let baseCommitSha: string | null = null;
      const retryDelays = createdNewRepo ? [0, 300, 600] : [0];

      for (const delayMs of retryDelays) {
        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }

        const targetRefRes =
          delayMs === 0 && prefetchedBranchRefRes
            ? prefetchedBranchRefRes
            : await githubFetch(
                `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(targetBranch)}`,
                session.accessToken,
              );

        if (targetRefRes && targetRefRes.ok) {
          const refData = (await targetRefRes.json()) as { object?: { sha?: string } };
          baseCommitSha = refData.object?.sha || null;
          branchExists = Boolean(baseCommitSha);
          if (baseCommitSha) break;
        } else if (targetBranch !== defaultBranch) {
          const defaultRefRes = await githubFetch(
            `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(defaultBranch)}`,
            session.accessToken,
          );
          if (defaultRefRes.ok) {
            const defData = (await defaultRefRes.json()) as { object?: { sha?: string } };
            baseCommitSha = defData.object?.sha || null;
            if (baseCommitSha) break;
          }
        }
      }

      // If hashOnly files exist and branch isn't ready yet or any can't be resolved from cache, check now
      if (!baseCommitSha) {
        const missingFullPaths: string[] = [];
        for (const f of filesToSync) {
          if (f.hashOnly && f.gitSha1) {
            const cached = getGitHubAssetCacheEntry(`${session.login}:${f.gitSha1}`);
            if (cached) {
              f.content = cached.content;
              f.encoding = cached.encoding;
              f.hashOnly = false;
            } else {
              missingFullPaths.push(f.path);
            }
          }
        }
        if (missingFullPaths.length > 0) {
          res.json({ needsFiles: missingFullPaths });
          return;
        }
      }

      let commitSha = '';
      let remainingFiles = filesToSync;
      let changedFilePaths: string[] = [];
      let alreadyUpToDate = false;

      if (!baseCommitSha && filesToSync.length > 0) {
        const bootstrapFile =
          filesToSync.find((f) => f.path.toLowerCase() === 'readme.md') ||
          filesToSync.find((f) => f.encoding === 'utf-8') ||
          filesToSync[0];
        const encodedPath = bootstrapFile.path.split('/').map(encodeURIComponent).join('/');
        const base64Content =
          bootstrapFile.encoding === 'base64'
            ? bootstrapFile.content
            : Buffer.from(bootstrapFile.content, 'utf8').toString('base64');

        const putRes = await githubFetch(
          `/repos/${owner}/${repo}/contents/${encodedPath}`,
          session.accessToken,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: commitMessage,
              content: base64Content,
            }),
          },
        );

        if (putRes.ok) {
          const putJson = (await putRes.json()) as { commit?: { sha?: string } };
          const seedSha = putJson.commit?.sha || null;
          if (seedSha) {
            baseCommitSha = seedSha;
            commitSha = seedSha;
            branchExists = targetBranch === defaultBranch;
            changedFilePaths.push(bootstrapFile.path);
            remainingFiles = filesToSync.filter((f) => f !== bootstrapFile);
          }
        } else if (putRes.status === 422 || putRes.status === 409) {
          const defaultRefRes = await githubFetch(
            `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(defaultBranch)}`,
            session.accessToken,
          );
          if (defaultRefRes.ok) {
            const defData = (await defaultRefRes.json()) as { object?: { sha?: string } };
            baseCommitSha = defData.object?.sha || null;
            branchExists = targetBranch === defaultBranch && Boolean(baseCommitSha);
          }
        } else {
          const errBody = (await putRes.json().catch(() => ({}))) as { message?: string };
          const msg = errBody.message || `Failed to commit ${bootstrapFile.path}.`;
          throw formatGitHubWriteError({
            action: 'write_files',
            status: putRes.status,
            message: msg,
            token: session.accessToken,
            target: `${owner}/${repo}`,
            step: `PUT contents/${bootstrapFile.path}`,
            hasWorkflowFiles: isWorkflowPath(bootstrapFile.path),
          });
        }

        if (!baseCommitSha) {
          const fallbackRefRes = await githubFetch(
            `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(defaultBranch)}`,
            session.accessToken,
          );
          if (fallbackRefRes.ok) {
            const defData = (await fallbackRefRes.json()) as { object?: { sha?: string } };
            baseCommitSha = defData.object?.sha || null;
            branchExists = targetBranch === defaultBranch && Boolean(baseCommitSha);
          }
        }
      }

      if (baseCommitSha && (remainingFiles.length > 0 || !branchExists)) {
        const baseCommitRes = await githubFetch(
          `/repos/${owner}/${repo}/git/commits/${baseCommitSha}`,
          session.accessToken,
        );
        if (!baseCommitRes.ok) {
          throw new Error('Could not read base commit on GitHub.');
        }
        const baseCommitJson = (await baseCommitRes.json()) as { tree?: { sha?: string } };
        const baseTreeSha = baseCommitJson.tree?.sha;
        if (!baseTreeSha) {
          throw new Error('Could not read repository tree.');
        }

        // Fast diff: fetch existing remote blob SHA-1 hashes so unchanged files are skipped
        let filesToUpload = remainingFiles;
        if (remainingFiles.length > 0) {
          const existingTreeRes = await githubFetch(
            `/repos/${owner}/${repo}/git/trees/${baseTreeSha}?recursive=1`,
            session.accessToken,
            {},
            15000,
          ).catch(() => null);

          if (existingTreeRes && existingTreeRes.ok) {
            const existingTreeJson = (await existingTreeRes.json().catch(() => null)) as {
              truncated?: boolean;
              tree?: Array<{ path?: string; type?: string; sha?: string }>;
            } | null;

            if (existingTreeJson && !existingTreeJson.truncated && Array.isArray(existingTreeJson.tree)) {
              const remoteShaByPath = new Map<string, string>();
              for (const item of existingTreeJson.tree) {
                if (item.type === 'blob' && item.path && item.sha) {
                  remoteShaByPath.set(item.path, item.sha);
                }
              }

              filesToUpload = remainingFiles.filter((file) => {
                const remoteSha = remoteShaByPath.get(file.path);
                if (!remoteSha) return true;
                const localSha = computeLocalSha1(file);
                return localSha !== remoteSha;
              });
            }
          }
        }

        // Resolve any changed hashOnly files from server LRU cache, or request just those missing files
        if (filesToUpload.length > 0) {
          const needsFiles: string[] = [];
          for (const f of filesToUpload) {
            if (f.hashOnly && f.gitSha1) {
              const cached = getGitHubAssetCacheEntry(`${session.login}:${f.gitSha1}`);
              if (cached) {
                f.content = cached.content;
                f.encoding = cached.encoding;
                f.hashOnly = false;
              } else {
                needsFiles.push(f.path);
              }
            }
          }
          if (needsFiles.length > 0) {
            res.json({ needsFiles });
            return;
          }
        }

        if (filesToUpload.length > 0) {
          changedFilePaths.push(...filesToUpload.map((f) => f.path));

          type TreeEntry =
            | { path: string; mode: '100644'; type: 'blob'; sha: string }
            | { path: string; mode: '100644'; type: 'blob'; content: string };

          let inlineByteBudget = 2_000_000;
          const filesNeedingBlob: Array<{ index: number; file: (typeof filesToUpload)[number] }> = [];
          const treeEntries: Array<TreeEntry | null> = filesToUpload.map((file, index) => {
            const byteLen = Buffer.byteLength(file.content, 'utf8');
            if (file.encoding === 'base64' || byteLen > 120_000 || byteLen > inlineByteBudget) {
              filesNeedingBlob.push({ index, file });
              return null;
            }
            inlineByteBudget -= byteLen;
            return {
              path: file.path,
              mode: '100644',
              type: 'blob',
              content: file.content,
            };
          });

          const BLOB_CONCURRENCY = 12;
          for (let i = 0; i < filesNeedingBlob.length; i += BLOB_CONCURRENCY) {
            const batch = filesNeedingBlob.slice(i, i + BLOB_CONCURRENCY);
            await Promise.all(
              batch.map(async ({ index, file }) => {
                const blobRes = await githubFetch(
                  `/repos/${owner}/${repo}/git/blobs`,
                  session.accessToken,
                  {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      content: file.content,
                      encoding: file.encoding,
                    }),
                  },
                  35000,
                );
                if (!blobRes.ok) {
                  const errBody = (await blobRes.json().catch(() => ({}))) as { message?: string };
                  throw formatGitHubWriteError({
                    action: 'write_files',
                    status: blobRes.status,
                    message: errBody.message || `Failed to upload ${file.path} to GitHub.`,
                    token: session.accessToken,
                    target: `${owner}/${repo}`,
                    step: `POST blob ${file.path}`,
                    hasWorkflowFiles,
                  });
                }
                const blobJson = (await blobRes.json()) as { sha?: string };
                if (!blobJson.sha) {
                  throw new Error(`Missing blob SHA for ${file.path}.`);
                }
                treeEntries[index] = {
                  path: file.path,
                  mode: '100644',
                  type: 'blob',
                  sha: blobJson.sha,
                };
              }),
            );
          }

          const treeRes = await githubFetch(
            `/repos/${owner}/${repo}/git/trees`,
            session.accessToken,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                base_tree: baseTreeSha,
                tree: treeEntries.filter((entry): entry is TreeEntry => entry !== null),
              }),
            },
            35000,
          );
          if (!treeRes.ok) {
            const errBody = (await treeRes.json().catch(() => ({}))) as { message?: string };
            throw formatGitHubWriteError({
              action: 'write_files',
              status: treeRes.status,
              message: errBody.message || 'Failed to build GitHub file tree.',
              token: session.accessToken,
              target: `${owner}/${repo}`,
              step: 'POST git/trees',
              hasWorkflowFiles,
            });
          }
          const treeData = (await treeRes.json()) as { sha: string };

          const commitRes = await githubFetch(
            `/repos/${owner}/${repo}/git/commits`,
            session.accessToken,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                message: commitMessage,
                tree: treeData.sha,
                parents: [baseCommitSha],
              }),
            },
          );
          if (!commitRes.ok) {
            const errBody = (await commitRes.json().catch(() => ({}))) as { message?: string };
            throw formatGitHubWriteError({
              action: 'write_files',
              status: commitRes.status,
              message: errBody.message || 'Failed to create Git commit.',
              token: session.accessToken,
              target: `${owner}/${repo}`,
              step: 'POST git/commits',
              hasWorkflowFiles,
            });
          }
          const commitData = (await commitRes.json()) as { sha: string };
          commitSha = commitData.sha;
        } else {
          commitSha = baseCommitSha;
          if (branchExists && changedFilePaths.length === 0) {
            alreadyUpToDate = true;
          }
        }

        if (branchExists) {
          if (!alreadyUpToDate) {
            const updateRefRes = await githubFetch(
              `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(targetBranch)}`,
              session.accessToken,
              {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sha: commitSha, force: false }),
              },
            );
            if (!updateRefRes.ok) {
              const errBody = (await updateRefRes.json().catch(() => ({}))) as { message?: string };
              throw formatGitHubWriteError({
                action: 'write_files',
                status: updateRefRes.status,
                message: errBody.message || `Failed to update branch ${targetBranch}.`,
                token: session.accessToken,
                target: `${owner}/${repo}`,
                step: `PATCH branch ${targetBranch}`,
                hasWorkflowFiles,
              });
            }
          }
        } else {
          const createRefRes = await githubFetch(
            `/repos/${owner}/${repo}/git/refs`,
            session.accessToken,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ref: `refs/heads/${targetBranch}`,
                sha: commitSha,
              }),
            },
          );
          if (!createRefRes.ok) {
            const errBody = (await createRefRes.json().catch(() => ({}))) as { message?: string };
            throw formatGitHubWriteError({
              action: 'write_files',
              status: createRefRes.status,
              message: errBody.message || `Failed to create branch ${targetBranch}.`,
              token: session.accessToken,
              target: `${owner}/${repo}`,
              step: `POST branch ${targetBranch}`,
              hasWorkflowFiles,
            });
          }
        }
      } else if (!baseCommitSha) {
        throw new Error('Could not initialize target branch on GitHub repository.');
      }

      const shortSha = commitSha ? commitSha.slice(0, 7) : 'synced';
      const commitUrl = commitSha
        ? `${repoUrl}/commit/${commitSha}`
        : `${repoUrl}/tree/${encodeURIComponent(targetBranch)}`;

      let pagesUrl: string | undefined;
      if (enableGitHubPages && (!cleanDir || cleanDir === 'docs')) {
        const pagesPath = cleanDir === 'docs' ? '/docs' : '/';
        const existingPagesRes =
          prefetchedPagesRes ??
          (await githubFetch(`/repos/${owner}/${repo}/pages`, session.accessToken, {}, 8000).catch(
            () => null,
          ));
        if (existingPagesRes && existingPagesRes.ok) {
          const existingPages = (await existingPagesRes.json().catch(() => ({}))) as {
            html_url?: string;
          };
          pagesUrl = existingPages.html_url;
        } else if (existingPagesRes) {
          const enablePagesRes = await githubFetch(
            `/repos/${owner}/${repo}/pages`,
            session.accessToken,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                source: { branch: targetBranch, path: pagesPath },
              }),
            },
            8000,
          ).catch(() => null);
          if (enablePagesRes && enablePagesRes.ok) {
            const pagesJson = (await enablePagesRes.json().catch(() => ({}))) as {
              html_url?: string;
            };
            pagesUrl = pagesJson.html_url || `https://${owner.toLowerCase()}.github.io/${repo}/`;
          }
        }
      }

      res.json({
        repoUrl,
        commitUrl,
        commitSha,
        shortSha,
        branch: targetBranch,
        repoFullName: `${owner}/${repo}`,
        filesUpdated: changedFilePaths,
        ...(alreadyUpToDate ? { alreadyUpToDate: true } : {}),
        ...(pagesUrl ? { pagesUrl } : {}),
        ...(skippedWorkflows.length > 0 ? { skippedWorkflows } : {}),
      });
    } catch (err) {
      const isTimeout =
        err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
      const workflowBlocked = err instanceof GitHubWriteError && Boolean(err.workflowBlocked);
      res.status(isTimeout ? 504 : err instanceof GitHubWriteError ? err.status : 400).json({
        error: isTimeout
          ? 'GitHub API request timed out while pushing. Please try again.'
          : err instanceof Error
            ? err.message
            : 'Unable to sync modifications to GitHub.',
        ...(workflowBlocked ? { workflowBlocked: true } : {}),
      });
    }
  });

  const isValidGitBranchName = (branchName: string): boolean =>
    Boolean(branchName) &&
    /^[a-zA-Z0-9._/-]{1,80}$/.test(branchName) &&
    !branchName.includes('..') &&
    !branchName.startsWith('/') &&
    !branchName.endsWith('/') &&
    !branchName.endsWith('.lock');

  // 9. List branches for a GitHub repository
  app.get('/api/github/branches', async (req, res) => {
    const repoInput = typeof req.query?.repo === 'string' ? req.query.repo : '';
    const parsed = parseRepoReference(repoInput);
    if (!parsed) {
      res.status(400).json({ error: 'Specify a valid repository (owner/repo).' });
      return;
    }

    const session = getSessionFromReq(req);
    try {
      const remoteRefs = await fetchGitRemoteRefs(parsed.owner, parsed.repo, session?.accessToken);
      if (remoteRefs && remoteRefs.branches.length > 0 && !session?.accessToken) {
        res.json({
          repoFullName: `${parsed.owner}/${parsed.repo}`,
          defaultBranch: remoteRefs.defaultBranch,
          branches: remoteRefs.branches,
        });
        return;
      }

      const [repoRes, branchesRes] = await Promise.all([
        githubFetch(`/repos/${parsed.owner}/${parsed.repo}`, session?.accessToken),
        githubFetch(
          `/repos/${parsed.owner}/${parsed.repo}/branches?per_page=100`,
          session?.accessToken,
        ),
      ]);
      if (!repoRes.ok) {
        if (remoteRefs) {
          res.json({
            repoFullName: `${parsed.owner}/${parsed.repo}`,
            defaultBranch: remoteRefs.defaultBranch,
            branches: remoteRefs.branches,
          });
          return;
        }
        res.status(repoRes.status === 404 ? 404 : 400).json({
          error:
            repoRes.status === 404
              ? 'Repository not found or missing access permissions.'
              : 'Unable to read repository branches.',
        });
        return;
      }

      const repoMeta = (await repoRes.json()) as { default_branch?: string };
      const defaultBranch = repoMeta.default_branch || remoteRefs?.defaultBranch || 'main';
      const rawBranches = branchesRes.ok
        ? ((await branchesRes.json()) as Array<{
            name: string;
            protected?: boolean;
            commit?: { sha?: string };
          }>)
        : [];

      const branches =
        rawBranches.length > 0
          ? rawBranches.map((b) => ({
              name: b.name,
              sha: b.commit?.sha || '',
              shortSha: (b.commit?.sha || '').slice(0, 7),
              protected: Boolean(b.protected),
            }))
          : remoteRefs?.branches || [];

      res.json({
        repoFullName: `${parsed.owner}/${parsed.repo}`,
        defaultBranch,
        branches,
      });
    } catch {
      res.status(500).json({ error: 'Failed to load GitHub branches.' });
    }
  });

  // 10. Create a new branch from an existing branch in GitHub
  app.post('/api/github/branch', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const session = getSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: 'Connect your GitHub account first to create branches.' });
      return;
    }

    const parsed = parseRepoReference(
      typeof req.body?.repoFullName === 'string' ? req.body.repoFullName : '',
    );
    const branchName = typeof req.body?.branchName === 'string' ? req.body.branchName.trim() : '';
    const fromBranchInput =
      typeof req.body?.fromBranch === 'string' ? req.body.fromBranch.trim() : '';

    if (!parsed) {
      res.status(400).json({ error: 'Valid repository (owner/repo) is required.' });
      return;
    }
    if (!isValidGitBranchName(branchName)) {
      res.status(400).json({ error: 'Enter a valid Git branch name.' });
      return;
    }
    if (fromBranchInput && !isValidGitBranchName(fromBranchInput)) {
      res.status(400).json({ error: 'Invalid source branch name.' });
      return;
    }

    try {
      let sourceBranch = fromBranchInput;
      if (!sourceBranch) {
        const repoRes = await githubFetch(
          `/repos/${parsed.owner}/${parsed.repo}`,
          session.accessToken,
        );
        if (!repoRes.ok) throw new Error('Unable to read target repository.');
        const repoMeta = (await repoRes.json()) as { default_branch?: string };
        sourceBranch = repoMeta.default_branch || 'main';
      }

      const refRes = await githubFetch(
        `/repos/${parsed.owner}/${parsed.repo}/git/ref/heads/${encodeURIComponent(sourceBranch)}`,
        session.accessToken,
      );
      if (!refRes.ok) {
        throw new Error(`Base branch "${sourceBranch}" does not exist on GitHub yet.`);
      }
      const refData = (await refRes.json()) as { object?: { sha?: string } };
      const baseSha = refData.object?.sha;
      if (!baseSha) {
        throw new Error('Could not resolve base branch commit SHA.');
      }

      const createRefRes = await githubFetch(
        `/repos/${parsed.owner}/${parsed.repo}/git/refs`,
        session.accessToken,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ref: `refs/heads/${branchName}`,
            sha: baseSha,
          }),
        },
      );
      if (!createRefRes.ok) {
        const errBody = (await createRefRes.json().catch(() => ({}))) as { message?: string };
        throw new Error(errBody.message || `Could not create branch "${branchName}".`);
      }

      res.json({
        repoFullName: `${parsed.owner}/${parsed.repo}`,
        branch: branchName,
        sha: baseSha,
        shortSha: baseSha.slice(0, 7),
        fromBranch: sourceBranch,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to create branch on GitHub.',
      });
    }
  });

  // 11. Pull files from a specific GitHub repository branch into workspace
  app.post('/api/github/pull', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const parsed = parseRepoReference(
      typeof req.body?.repoFullName === 'string'
        ? req.body.repoFullName
        : typeof req.body?.repo === 'string'
          ? req.body.repo
          : '',
    );
    if (!parsed) {
      res.status(400).json({ error: 'Valid GitHub repository (owner/repo) is required.' });
      return;
    }

    const branch = typeof req.body?.branch === 'string' ? req.body.branch.trim() : '';
    const targetDir = typeof req.body?.targetDir === 'string' ? req.body.targetDir.trim() : '';

    if (branch && !isValidGitBranchName(branch)) {
      res.status(400).json({ error: 'Invalid Git branch name.' });
      return;
    }
    if (targetDir.includes('..')) {
      res.status(400).json({ error: 'Subfolder path cannot contain "..".' });
      return;
    }

    const session = getSessionFromReq(req);
    try {
      const pulled = await extractWebsiteFilesFromRepo(
        parsed.owner,
        parsed.repo,
        session?.accessToken,
        { branch: branch || undefined, targetDir: targetDir || undefined, allowAnyRepoFiles: true },
      );
      res.json({
        repoFullName: `${parsed.owner}/${parsed.repo}`,
        branch: pulled.branch,
        commitSha: pulled.commitSha,
        shortSha: pulled.shortSha,
        commitMessage: pulled.commitMessage,
        commitDate: pulled.commitDate,
        files: pulled.files,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to pull commits from GitHub.',
      });
    }
  });

  // 12. Compute pre-push diff between workspace files and remote GitHub branch
  app.post('/api/github/diff', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const parsed = parseRepoReference(
      typeof req.body?.repoFullName === 'string' ? req.body.repoFullName : '',
    );
    if (!parsed) {
      res.status(400).json({ error: 'Select a valid repository (owner/repo) to compare.' });
      return;
    }
    const branchInput = typeof req.body?.branch === 'string' ? req.body.branch.trim() : '';
    const targetDirRaw = typeof req.body?.targetDir === 'string' ? req.body.targetDir.trim() : '';
    if (branchInput && !isValidGitBranchName(branchInput)) {
      res.status(400).json({ error: 'Invalid Git branch name.' });
      return;
    }
    if (targetDirRaw.includes('..')) {
      res.status(400).json({ error: 'Target subfolder cannot contain "..".' });
      return;
    }

    const cleanDir = targetDirRaw
      .replace(/^\/+|\/+$/g, '')
      .split('/')
      .filter((seg: string) => Boolean(seg) && seg !== '.' && seg !== '..')
      .join('/');
    const prefix = cleanDir ? `${cleanDir}/` : '';

    const incomingFiles: Array<{
      path: string;
      content: string;
      encoding: 'utf-8' | 'base64';
      gitSha1?: string;
    }> = Array.isArray(req.body?.files)
      ? (req.body.files as Array<{ path?: unknown; content?: unknown; encoding?: unknown; gitSha1?: unknown }>)
          .filter((f): f is { path: string; content?: unknown; encoding?: unknown; gitSha1?: unknown } => typeof f?.path === 'string')
          .map((f) => {
            const encoding: 'utf-8' | 'base64' = f.encoding === 'base64' ? 'base64' : 'utf-8';
            const cleanPath = f.path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
            const maxLen = encoding === 'base64' ? 4_000_000 : 1_200_000;
            return {
              path: cleanPath,
              content: typeof f.content === 'string' ? f.content.slice(0, maxLen) : '',
              encoding,
              gitSha1:
                typeof f.gitSha1 === 'string' && /^[a-f0-9]{40}$/i.test(f.gitSha1)
                  ? f.gitSha1.toLowerCase()
                  : undefined,
            };
          })
          .filter((f) => f.path && !f.path.includes('..') && !f.path.startsWith('.git/'))
          .slice(0, 200)
      : [];

    const session = getSessionFromReq(req);
    try {
      const repoRes = await githubFetch(
        `/repos/${parsed.owner}/${parsed.repo}`,
        session?.accessToken,
      );
      if (!repoRes.ok) {
        res.status(repoRes.status === 404 ? 404 : 400).json({
          error:
            repoRes.status === 404
              ? 'Repository not found or requires authentication.'
              : 'Unable to read target repository.',
        });
        return;
      }
      const repoMeta = (await repoRes.json()) as { default_branch?: string };
      const targetBranch = branchInput || repoMeta.default_branch || 'main';

      const refRes = await githubFetch(
        `/repos/${parsed.owner}/${parsed.repo}/git/ref/heads/${encodeURIComponent(targetBranch)}`,
        session?.accessToken,
      );

      if (!refRes.ok) {
        // New branch or empty repository: all local files will be added
        const entries = incomingFiles.map((f) => ({
          path: f.path,
          status: 'added' as const,
          isBinary: f.encoding === 'base64',
          localContent: f.encoding === 'utf-8' ? f.content : '',
          remoteContent: '',
        }));
        res.json({
          repoFullName: `${parsed.owner}/${parsed.repo}`,
          branch: targetBranch,
          baseSha: '',
          shortSha: '',
          existsOnRemote: false,
          entries,
        });
        return;
      }

      const refData = (await refRes.json()) as { object?: { sha?: string } };
      const baseSha = refData.object?.sha || '';
      const commitRes = await githubFetch(
        `/repos/${parsed.owner}/${parsed.repo}/git/commits/${baseSha}`,
        session?.accessToken,
      );
      const commitJson = commitRes.ok
        ? ((await commitRes.json()) as { tree?: { sha?: string } })
        : {};
      const baseTreeSha = commitJson.tree?.sha || '';

      const treeRes = baseTreeSha
        ? await githubFetch(
            `/repos/${parsed.owner}/${parsed.repo}/git/trees/${baseTreeSha}?recursive=1`,
            session?.accessToken,
          )
        : null;
      const treeJson =
        treeRes && treeRes.ok
          ? ((await treeRes.json()) as { tree?: GitTreeItem[] })
          : { tree: [] as GitTreeItem[] };

      const remoteByRelPath = new Map<string, GitTreeItem>();
      for (const item of treeJson.tree || []) {
        if (item.type !== 'blob' || !item.path) continue;
        if (prefix && !item.path.startsWith(prefix)) continue;
        const rel = prefix ? item.path.slice(prefix.length) : item.path;
        if (!rel || rel.startsWith('.git/') || rel.includes('node_modules/')) continue;
        remoteByRelPath.set(rel, item);
      }

      const computeSha1 = (f: (typeof incomingFiles)[number]): string => {
        if (f.gitSha1) return f.gitSha1;
        const buf =
          f.encoding === 'base64'
            ? Buffer.from(f.content, 'base64')
            : Buffer.from(f.content, 'utf8');
        return crypto
          .createHash('sha1')
          .update(`blob ${buf.length}\0`)
          .update(buf)
          .digest('hex');
      };

      const binaryExtRegex =
        /\.(png|jpe?g|gif|webp|ico|avif|woff2?|ttf|otf|eot|glb|bin|stl|fbx|usdz|ktx2|hdr|exr|wasm|mp3|wav|ogg|m4a|mp4|webm|mov)$/i;

      interface DiffEntry {
        path: string;
        status: 'added' | 'modified' | 'remote_only' | 'unchanged';
        isBinary: boolean;
        localContent: string;
        remoteContent: string;
      }

      const entries: DiffEntry[] = [];
      const remoteFetchQueue: Array<{ idx: number; sha: string; isBinary: boolean }> = [];
      const seenPaths = new Set<string>();

      for (const f of incomingFiles) {
        seenPaths.add(f.path);
        const remoteItem = remoteByRelPath.get(f.path);
        const isBinary = f.encoding === 'base64' || binaryExtRegex.test(f.path);
        if (!remoteItem) {
          entries.push({
            path: f.path,
            status: 'added',
            isBinary,
            localContent: isBinary ? '' : f.content,
            remoteContent: '',
          });
          continue;
        }
        const localSha = computeSha1(f);
        if (remoteItem.sha && localSha === remoteItem.sha) {
          entries.push({
            path: f.path,
            status: 'unchanged',
            isBinary,
            localContent: '',
            remoteContent: '',
          });
          continue;
        }
        const idx = entries.length;
        entries.push({
          path: f.path,
          status: 'modified',
          isBinary,
          localContent: isBinary ? '' : f.content,
          remoteContent: '',
        });
        if (!isBinary && remoteItem.sha && remoteFetchQueue.length < 40) {
          remoteFetchQueue.push({ idx, sha: remoteItem.sha, isBinary });
        }
      }

      // Track remote-only files not present in local workspace
      for (const [relPath, remoteItem] of remoteByRelPath.entries()) {
        if (seenPaths.has(relPath)) continue;
        const isBinary = binaryExtRegex.test(relPath);
        entries.push({
          path: relPath,
          status: 'remote_only',
          isBinary,
          localContent: '',
          remoteContent: '',
        });
        if (
          !isBinary &&
          remoteItem.sha &&
          typeof remoteItem.size === 'number' &&
          remoteItem.size <= 350_000 &&
          remoteFetchQueue.length < 45
        ) {
          remoteFetchQueue.push({ idx: entries.length - 1, sha: remoteItem.sha, isBinary: false });
        }
      }

      // Fetch remote text contents concurrently for changed/remote-only text files only
      let cursor = 0;
      const runDiffFetchWorker = async () => {
        while (cursor < remoteFetchQueue.length) {
          const task = remoteFetchQueue[cursor++];
          try {
            const blobRes = await githubFetch(
              `/repos/${parsed.owner}/${parsed.repo}/git/blobs/${task.sha}`,
              session?.accessToken,
            );
            if (!blobRes.ok) continue;
            const blobData = (await blobRes.json()) as { content?: string; encoding?: string };
            if (blobData.content && blobData.encoding === 'base64') {
              entries[task.idx].remoteContent = Buffer.from(
                blobData.content.replace(/\s+/g, ''),
                'base64',
              )
                .toString('utf8')
                .slice(0, 600_000);
            }
          } catch {
            // Skip unreadable blob cleanly
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(8, Math.max(1, remoteFetchQueue.length)) }, () =>
          runDiffFetchWorker(),
        ),
      );

      res.json({
        repoFullName: `${parsed.owner}/${parsed.repo}`,
        branch: targetBranch,
        baseSha,
        shortSha: baseSha.slice(0, 7),
        existsOnRemote: true,
        entries,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to compute repository diff.',
      });
    }
  });

  // ============================================================================
  // NPM Package Registry Search & Bundle Size Lookup
  // ============================================================================
  const NPM_PACKAGE_NAME_REGEX =
    /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/i;
  const NPM_VERSION_REGEX = /^[a-z0-9._+-]{1,40}$/i;

  const npmSearchCache = new Map<string, { expiresAt: number; payload: unknown }>();
  const npmSizeCache = new Map<string, { expiresAt: number; payload: unknown }>();

  app.get('/api/npm/search', async (req, res) => {
    const rawQuery = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
    if (!rawQuery || rawQuery.length > 120) {
      res.status(400).json({ error: 'Enter a valid npm search query (1-120 characters).' });
      return;
    }

    const cacheKey = rawQuery.toLowerCase();
    const cached = npmSearchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const upstream = await fetch(
        `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(rawQuery)}&size=25&popularity=0.75&quality=0.15&maintenance=0.1`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'Lostatom-IDE' },
          signal: AbortSignal.timeout(7000),
        },
      );
      if (!upstream.ok) {
        res.status(502).json({ error: 'npm registry search is temporarily unavailable.' });
        return;
      }
      const data = (await upstream.json()) as {
        objects?: Array<{
          package?: {
            name?: string;
            version?: string;
            description?: string;
            date?: string;
            links?: { npm?: string; homepage?: string; repository?: string };
            publisher?: { username?: string };
          };
          score?: { final?: number; detail?: { popularity?: number } };
        }>;
      };

      const qLower = rawQuery.toLowerCase();
      const packages = (data.objects || [])
        .map((obj) => {
          const pkg = obj.package;
          if (!pkg?.name || !pkg?.version) return null;
          const nameLower = pkg.name.toLowerCase();
          const rankBoost =
            nameLower === qLower
              ? 10
              : nameLower.startsWith(qLower)
                ? 3
                : nameLower.includes(qLower)
                  ? 1
                  : 0;
          return {
            name: pkg.name,
            version: pkg.version,
            description: pkg.description || '',
            date: pkg.date || '',
            publisherName: pkg.publisher?.username || '',
            npmUrl: pkg.links?.npm || `https://www.npmjs.com/package/${pkg.name}`,
            homepage: pkg.links?.homepage || '',
            popularity: Math.round((obj.score?.detail?.popularity || 0) * 100),
            _sortScore: rankBoost + (obj.score?.final || 0),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => b._sortScore - a._sortScore)
        .map(({ _sortScore: _ignored, ...rest }) => rest);

      const payload = { packages };
      npmSearchCache.set(cacheKey, { expiresAt: Date.now() + 5 * 60 * 1000, payload });
      if (npmSearchCache.size > 100) {
        const oldestKey = npmSearchCache.keys().next().value;
        if (oldestKey) npmSearchCache.delete(oldestKey);
      }
      res.json(payload);
    } catch {
      res.status(504).json({ error: 'Timed out contacting npm registry.' });
    }
  });

  app.get('/api/npm/size', async (req, res) => {
    const rawName = typeof req.query?.name === 'string' ? req.query.name.trim() : '';
    const rawVersion = typeof req.query?.version === 'string' ? req.query.version.trim() : '';

    if (
      !rawName ||
      rawName.length > 120 ||
      rawName.includes('..') ||
      !NPM_PACKAGE_NAME_REGEX.test(rawName)
    ) {
      res.status(400).json({ error: 'Invalid npm package name.' });
      return;
    }
    if (rawVersion && (rawVersion.includes('..') || !NPM_VERSION_REGEX.test(rawVersion))) {
      res.status(400).json({ error: 'Invalid package version.' });
      return;
    }

    const pkgSpec = rawVersion ? `${rawName}@${rawVersion}` : rawName;
    const cacheKey = pkgSpec.toLowerCase();
    const cached = npmSizeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    const encodedName = encodeURIComponent(rawName);
    const versionSegment = rawVersion ? encodeURIComponent(rawVersion) : 'latest';

    try {
      const [bundleRes, registryRes, downloadsRes] = await Promise.all([
        fetch(
          `https://bundlephobia.com/api/size?package=${encodeURIComponent(pkgSpec)}`,
          {
            headers: { Accept: 'application/json', 'User-Agent': 'Lostatom-IDE' },
            signal: AbortSignal.timeout(7000),
          },
        ).catch(() => null),
        fetch(`https://registry.npmjs.org/${encodedName}/${versionSegment}`, {
          headers: { Accept: 'application/json', 'User-Agent': 'Lostatom-IDE' },
          signal: AbortSignal.timeout(5500),
        }).catch(() => null),
        fetch(`https://api.npmjs.org/downloads/point/last-month/${encodedName}`, {
          headers: { Accept: 'application/json', 'User-Agent': 'Lostatom-IDE' },
          signal: AbortSignal.timeout(4500),
        }).catch(() => null),
      ]);

      const regMeta =
        registryRes && registryRes.ok
          ? ((await registryRes.json().catch(() => null)) as {
              name?: string;
              version?: string;
              description?: string;
              license?: string | { type?: string };
              types?: string;
              typings?: string;
              module?: string;
              dependencies?: Record<string, string>;
              dist?: { unpackedSize?: number };
            } | null)
          : null;

      const bundleData =
        bundleRes && bundleRes.ok
          ? ((await bundleRes.json().catch(() => null)) as {
              name?: string;
              version?: string;
              description?: string;
              size?: number;
              gzip?: number;
              dependencyCount?: number;
              hasJSModule?: boolean | string;
              hasSideEffects?: boolean;
            } | null)
          : null;

      const downloadsData =
        downloadsRes && downloadsRes.ok
          ? ((await downloadsRes.json().catch(() => null)) as {
              downloads?: number;
            } | null)
          : null;

      if (!bundleData && !regMeta) {
        res.status(404).json({ error: `Package "${pkgSpec}" metadata could not be loaded.` });
        return;
      }

      const regDepsCount = regMeta?.dependencies ? Object.keys(regMeta.dependencies).length : 0;
      const hasTypes = Boolean(
        regMeta?.types ||
          regMeta?.typings ||
          rawName.startsWith('@types/'),
      );
      const licenseText =
        typeof regMeta?.license === 'string'
          ? regMeta.license
          : regMeta?.license?.type || '';

      const payload = {
        ok: true,
        name: bundleData?.name || regMeta?.name || rawName,
        version: bundleData?.version || regMeta?.version || rawVersion || 'latest',
        description: bundleData?.description || regMeta?.description || '',
        size: typeof bundleData?.size === 'number' ? bundleData.size : null,
        gzip: typeof bundleData?.gzip === 'number' ? bundleData.gzip : null,
        unpackedSize:
          typeof regMeta?.dist?.unpackedSize === 'number' ? regMeta.dist.unpackedSize : null,
        downloads:
          typeof downloadsData?.downloads === 'number' ? downloadsData.downloads : null,
        dependencyCount:
          typeof bundleData?.dependencyCount === 'number'
            ? bundleData.dependencyCount
            : regDepsCount,
        hasJSModule: Boolean(bundleData?.hasJSModule || regMeta?.module),
        hasTypes,
        license: licenseText,
        source: bundleData ? 'bundlephobia' : 'registry',
      };

      npmSizeCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, payload });
      if (npmSizeCache.size > 150) {
        const oldestKey = npmSizeCache.keys().next().value;
        if (oldestKey) npmSizeCache.delete(oldestKey);
      }
      res.json(payload);
    } catch {
      res.status(504).json({ error: 'Timed out checking package bundle size.' });
    }
  });

  const npmBundleCache = new Map<
    string,
    { expiresAt: number; payload: { ok: true; name: string; version: string; filename: string; code: string; sizeBytes: number; sourceUrl: string } }
  >();

  app.get('/api/npm/bundle', async (req, res) => {
    const rawName = typeof req.query?.name === 'string' ? req.query.name.trim() : '';
    const rawVersion = typeof req.query?.version === 'string' ? req.query.version.trim() : '';

    if (
      !rawName ||
      rawName.length > 120 ||
      rawName.includes('..') ||
      !NPM_PACKAGE_NAME_REGEX.test(rawName)
    ) {
      res.status(400).json({ error: 'Invalid npm package name.' });
      return;
    }
    if (rawVersion && (rawVersion.includes('..') || !NPM_VERSION_REGEX.test(rawVersion))) {
      res.status(400).json({ error: 'Invalid package version.' });
      return;
    }

    const pkgSpec = rawVersion ? `${rawName}@${rawVersion}` : rawName;
    const cacheKey = pkgSpec.toLowerCase();
    const cached = npmBundleCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    const safeFileBase =
      rawName
        .replace(/^@/, '')
        .replace(/\//g, '-')
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'module';
    const filename = `${safeFileBase}.mjs`;
    const MAX_BUNDLE_BYTES = 6 * 1024 * 1024;

    const readTextBounded = async (upstream: Response): Promise<string> => {
      const lenHeader = Number(upstream.headers.get('content-length') || 0);
      if (Number.isFinite(lenHeader) && lenHeader > MAX_BUNDLE_BYTES) {
        throw new Error('Module bundle exceeds 6 MB download limit.');
      }
      const text = await upstream.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_BUNDLE_BYTES) {
        throw new Error('Module bundle exceeds 6 MB download limit.');
      }
      return text;
    };

    const rewriteRootRelativeImports = (source: string, origin: string): string =>
      source.replace(
        /(\b(?:from|import)\s*(?:\*\s*from\s*)?|\bimport\s*\(\s*)(["'])\/([^"'\n]+)\2/g,
        (_m, prefix: string, quote: string, relPath: string) =>
          `${prefix}${quote}${origin}/${relPath}${quote}`,
      );

    try {
      const encodedSpec = rawVersion
        ? `${rawName.split('/').map(encodeURIComponent).join('/')}@${encodeURIComponent(rawVersion)}`
        : rawName.split('/').map(encodeURIComponent).join('/');

      let finalCode = '';
      let sourceUrl = `https://esm.sh/${encodedSpec}?standalone&target=es2022`;
      let resolvedVersion = rawVersion || 'latest';

      // Primary: esm.sh standalone ESM bundle
      try {
        const esmRes = await fetch(sourceUrl, {
          headers: { Accept: 'application/javascript, text/javascript, */*', 'User-Agent': 'Lostatom-IDE' },
          signal: AbortSignal.timeout(14000),
        });
        if (esmRes.ok) {
          let code = await readTextBounded(esmRes);
          // esm.sh often returns a tiny entry shim like: export * from "/nanoid@5.0.9/es2022/nanoid.mjs";
          const entryOnlyMatch =
            code.length < 900
              ? code.match(/export\s+\*\s+from\s+["'](\/[^"']+\.mjs(?:\?[^"']*)?)["']\s*;?/)
              : null;
          if (entryOnlyMatch?.[1]) {
            const innerPath = entryOnlyMatch[1];
            const innerUrl = `https://esm.sh${innerPath}${innerPath.includes('?') ? '&' : '?'}standalone&target=es2022`;
            const verMatch = innerPath.match(/@([0-9]+\.[0-9]+\.[0-9]+[^/]*)\//);
            if (verMatch?.[1]) resolvedVersion = verMatch[1];
            const innerRes = await fetch(innerUrl, {
              headers: { Accept: 'application/javascript, text/javascript, */*', 'User-Agent': 'Lostatom-IDE' },
              signal: AbortSignal.timeout(14000),
            });
            if (innerRes.ok) {
              code = await readTextBounded(innerRes);
              sourceUrl = innerUrl;
            }
          }
          if (code.trim()) {
            finalCode = rewriteRootRelativeImports(code, 'https://esm.sh');
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('6 MB')) {
          res.status(413).json({ error: err.message });
          return;
        }
      }

      // Fallback: jsDelivr +esm
      if (!finalCode) {
        const jsdUrl = `https://cdn.jsdelivr.net/npm/${encodedSpec}/+esm`;
        const jsdRes = await fetch(jsdUrl, {
          headers: { Accept: 'application/javascript, text/javascript, */*', 'User-Agent': 'Lostatom-IDE' },
          signal: AbortSignal.timeout(14000),
        });
        if (jsdRes.ok) {
          const code = await readTextBounded(jsdRes);
          if (code.trim()) {
            finalCode = rewriteRootRelativeImports(code, 'https://cdn.jsdelivr.net');
            sourceUrl = jsdUrl;
          }
        }
      }

      if (!finalCode) {
        res.status(404).json({ error: `Could not download ESM bundle for "${pkgSpec}".` });
        return;
      }

      const payload = {
        ok: true as const,
        name: rawName,
        version: resolvedVersion,
        filename,
        code: finalCode,
        sizeBytes: Buffer.byteLength(finalCode, 'utf8'),
        sourceUrl,
      };
      npmBundleCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, payload });
      if (npmBundleCache.size > 40) {
        const oldestKey = npmBundleCache.keys().next().value;
        if (oldestKey) npmBundleCache.delete(oldestKey);
      }
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch standalone module bundle.',
      });
    }
  });

  // ============================================================================
  // Hosting Integrations: Netlify, Vercel, Cloudflare Pages, Firebase Hosting, Hostinger
  // ============================================================================

  // Chunked Large-Asset Staging for Hosting Deploys (up to 150 MB per binary)
  interface StagedDeploySession {
    files: Map<string, Buffer>;
    pendingChunks: Map<string, Buffer[]>;
    updatedAt: number;
  }
  const stagedDeploySessions = new Map<string, StagedDeploySession>();
  const STAGED_DEPLOY_TTL_MS = 20 * 60 * 1000;

  function pruneStagedDeploySessions(): void {
    const now = Date.now();
    for (const [k, s] of stagedDeploySessions.entries()) {
      if (now - s.updatedAt > STAGED_DEPLOY_TTL_MS) {
        stagedDeploySessions.delete(k);
      }
    }
    while (stagedDeploySessions.size > 16) {
      const oldest = stagedDeploySessions.keys().next().value;
      if (!oldest) break;
      stagedDeploySessions.delete(oldest);
    }
  }

  function resolveStagedDeployAssets(rawToken: unknown): Map<string, Buffer> | undefined {
    if (typeof rawToken !== 'string' || !/^[a-f0-9]{24}$/.test(rawToken)) return undefined;
    const session = stagedDeploySessions.get(rawToken);
    if (!session) return undefined;
    session.updatedAt = Date.now();
    return session.files;
  }

  app.post('/api/deploy/stage-init', (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    pruneStagedDeploySessions();
    const stagingToken = crypto.randomBytes(12).toString('hex');
    stagedDeploySessions.set(stagingToken, {
      files: new Map(),
      pendingChunks: new Map(),
      updatedAt: Date.now(),
    });
    res.json({ stagingToken });
  });

  app.post(
    '/api/deploy/upload-chunk',
    express.raw({ type: 'application/octet-stream', limit: '8mb' }),
    (req, res) => {
      if (!validateMutationOrigin(req)) {
        res.status(403).json({ error: 'Invalid request origin.' });
        return;
      }
      const token = typeof req.query.token === 'string' ? req.query.token : '';
      const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
      const chunkIndex = Number(req.query.chunkIndex);
      const totalChunks = Number(req.query.totalChunks);

      if (!/^[a-f0-9]{24}$/.test(token)) {
        res.status(400).json({ error: 'Invalid deploy staging token.' });
        return;
      }
      const session = stagedDeploySessions.get(token);
      if (!session) {
        res.status(404).json({ error: 'Deploy staging session expired.' });
        return;
      }
      const cleanPath = sanitizeDeployRelativePath(rawPath);
      if (!cleanPath || isIgnoredDeployPath(cleanPath)) {
        res.status(400).json({ error: 'Invalid asset path.' });
        return;
      }
      if (
        !Number.isInteger(chunkIndex) ||
        !Number.isInteger(totalChunks) ||
        totalChunks < 1 ||
        totalChunks > 80 ||
        chunkIndex < 0 ||
        chunkIndex >= totalChunks
      ) {
        res.status(400).json({ error: 'Invalid chunk indices.' });
        return;
      }
      const chunkBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const key = cleanPath.toLowerCase();
      session.updatedAt = Date.now();

      if (chunkIndex === 0) {
        session.pendingChunks.set(key, [chunkBuf]);
      } else {
        const list = session.pendingChunks.get(key) || [];
        list[chunkIndex] = chunkBuf;
        session.pendingChunks.set(key, list);
      }

      let complete = false;
      let totalSize = chunkBuf.byteLength;
      if (chunkIndex === totalChunks - 1) {
        const list = session.pendingChunks.get(key) || [chunkBuf];
        session.pendingChunks.delete(key);
        const merged = Buffer.concat(list.map((b) => b || Buffer.alloc(0)));
        if (merged.byteLength > 155_000_000) {
          res.status(413).json({ error: 'Asset exceeds 150 MB binary limit.' });
          return;
        }
        session.files.set(key, merged);
        complete = true;
        totalSize = merged.byteLength;
      }

      res.json({ ok: true, complete, size: totalSize });
    },
  );

  // Unified provider connection status
  app.get('/api/deploy/status', (req, res) => {
    const nf = getNamedSession<NetlifySessionPayload>(req, NETLIFY_COOKIE_NAME);
    const vc = getNamedSession<VercelSessionPayload>(req, VERCEL_COOKIE_NAME);
    const cf = getNamedSession<CloudflareSessionPayload>(req, CF_COOKIE_NAME);
    const fb = getNamedSession<FirebaseSessionPayload>(req, FB_COOKIE_NAME);
    const hg = getNamedSession<HostingerSessionPayload>(req, HOSTINGER_COOKIE_NAME);

    res.json({
      netlify: {
        connected: Boolean(nf?.accessToken),
        oauthConfigured: isNetlifyOAuthConfigured(),
        callbackUrl: getNetlifyRedirectUri(),
        user: nf?.accessToken
          ? { name: nf.name, email: nf.email, avatarUrl: nf.avatarUrl }
          : null,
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
        connected: Boolean(hg?.host && hg?.username && hg?.password),
        host: hg?.host || null,
        username: hg?.username || null,
        remoteDir: hg?.remoteDir || null,
        siteUrl: hg?.siteUrl || null,
      },
    });
  });

  // Disconnect any hosting provider session
  app.post('/api/deploy/:provider/disconnect', (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const provider = req.params.provider;
    if (provider === 'netlify') {
      setNamedCookie(res, NETLIFY_COOKIE_NAME, '', 0);
    } else if (provider === 'vercel') {
      setNamedCookie(res, VERCEL_COOKIE_NAME, '', 0);
    } else if (provider === 'cloudflare') {
      setNamedCookie(res, CF_COOKIE_NAME, '', 0);
    } else if (provider === 'firebase') {
      setNamedCookie(res, FB_COOKIE_NAME, '', 0);
    } else if (provider === 'hostinger') {
      setNamedCookie(res, HOSTINGER_COOKIE_NAME, '', 0);
    } else {
      res.status(400).json({ error: 'Unknown hosting provider.' });
      return;
    }
    res.json({ disconnected: true });
  });

  // --- Netlify OAuth + Personal Access Token + Digest Deploy ---

  app.get('/api/deploy/netlify/auth-url', (_req, res) => {
    if (!isNetlifyOAuthConfigured()) {
      res.status(503).json({
        error: 'Netlify OAuth app credentials are not configured. Connect using a Netlify Personal Access Token instead.',
        callbackUrl: getNetlifyRedirectUri(),
      });
      return;
    }
    const state = createSignedState();
    const params = new URLSearchParams({
      client_id: process.env.NETLIFY_CLIENT_ID!.trim(),
      response_type: 'code',
      redirect_uri: getNetlifyRedirectUri(),
      state,
    });
    res.json({ url: `https://app.netlify.com/authorize?${params.toString()}` });
  });

  const netlifyCallbackHandler = async (req: express.Request, res: express.Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state || !verifySignedState(state)) {
      res.status(400).send('<!doctype html><html><body style="font-family:sans-serif;padding:24px"><p>Netlify sign-in verification failed or expired. Please close this window and retry.</p></body></html>');
      return;
    }
    if (!isNetlifyOAuthConfigured()) {
      res.status(500).send('Netlify OAuth credentials missing on server.');
      return;
    }

    try {
      const tokenRes = await fetch('https://api.netlify.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: process.env.NETLIFY_CLIENT_ID!.trim(),
          client_secret: process.env.NETLIFY_CLIENT_SECRET!.trim(),
          redirect_uri: getNetlifyRedirectUri(),
        }).toString(),
      });

      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenRes.ok || !tokenJson.access_token) {
        res.status(400).send('Unable to complete Netlify authorization.');
        return;
      }

      const userRes = await fetch('https://api.netlify.com/api/v1/user', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (!userRes.ok) {
        res.status(502).send('Failed to verify Netlify profile.');
        return;
      }
      const nfUser = (await userRes.json()) as {
        full_name?: string;
        email?: string;
        avatar_url?: string;
      };

      const encrypted = encryptObject<NetlifySessionPayload>({
        accessToken: tokenJson.access_token,
        name: nfUser.full_name || nfUser.email || 'Netlify User',
        email: nfUser.email || '',
        avatarUrl: nfUser.avatar_url || '',
        issuedAt: Date.now(),
      });
      setNamedCookie(res, NETLIFY_COOKIE_NAME, encrypted, 60 * 60 * 24 * 7);

      res.send(`<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Netlify Connected</title></head>
  <body style="font-family:system-ui,sans-serif;padding:32px;text-align:center;">
    <p>Netlify connected. Returning to Lostatom...</p>
    <script>
      if (window.opener) {
        window.opener.postMessage({ type: 'NETLIFY_OAUTH_SUCCESS' }, '*');
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
  </body>
</html>`);
    } catch {
      res.status(500).send('Unable to complete Netlify sign-in.');
    }
  };

  app.get(['/auth/netlify/callback', '/auth/netlify/callback/'], netlifyCallbackHandler);

  app.post('/api/deploy/netlify/token', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const token = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
    if (!token || token.length < 16 || token.length > 512) {
      res.status(400).json({ error: 'Enter a valid Netlify Personal Access Token.' });
      return;
    }
    try {
      const userRes = await fetch('https://api.netlify.com/api/v1/user', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!userRes.ok) {
        res.status(401).json({ error: 'Netlify rejected that Personal Access Token.' });
        return;
      }
      const nfUser = (await userRes.json()) as {
        full_name?: string;
        email?: string;
        avatar_url?: string;
      };
      const encrypted = encryptObject<NetlifySessionPayload>({
        accessToken: token,
        name: nfUser.full_name || nfUser.email || 'Netlify User',
        email: nfUser.email || '',
        avatarUrl: nfUser.avatar_url || '',
        issuedAt: Date.now(),
      });
      setNamedCookie(res, NETLIFY_COOKIE_NAME, encrypted, 60 * 60 * 24 * 7);
      res.json({ connected: true });
    } catch {
      res.status(502).json({ error: 'Unable to reach Netlify API.' });
    }
  });

  app.get('/api/deploy/netlify/sites', async (req, res) => {
    const nf = getNamedSession<NetlifySessionPayload>(req, NETLIFY_COOKIE_NAME);
    if (!nf?.accessToken) {
      res.status(401).json({ error: 'Connect Netlify first.' });
      return;
    }
    try {
      const sitesRes = await fetch('https://api.netlify.com/api/v1/sites?per_page=30', {
        headers: { Authorization: `Bearer ${nf.accessToken}` },
      });
      if (!sitesRes.ok) {
        res.status(sitesRes.status).json({ error: 'Unable to load Netlify sites.' });
        return;
      }
      const sites = (await sitesRes.json()) as Array<{
        id: string;
        name: string;
        ssl_url?: string;
        url?: string;
        admin_url?: string;
      }>;
      res.json({
        sites: sites.map((s) => ({
          id: s.id,
          name: s.name,
          url: s.ssl_url || s.url || `https://${s.name}.netlify.app`,
          adminUrl: s.admin_url || `https://app.netlify.com/sites/${s.name}`,
        })),
      });
    } catch {
      res.status(502).json({ error: 'Failed to load Netlify sites.' });
    }
  });

  app.post('/api/deploy/netlify/deploy', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const nf = getNamedSession<NetlifySessionPayload>(req, NETLIFY_COOKIE_NAME);
    if (!nf?.accessToken) {
      res.status(401).json({ error: 'Connect your Netlify account first.' });
      return;
    }

    const mode = req.body?.mode === 'new' ? 'new' : 'existing';
    const rawSiteId = typeof req.body?.siteId === 'string' ? req.body.siteId.trim() : '';
    const rawSiteName = typeof req.body?.siteName === 'string' ? req.body.siteName.trim().toLowerCase() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'Website Build';
    const htmlCode = typeof req.body?.htmlCode === 'string' ? req.body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof req.body?.cssCode === 'string' ? req.body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof req.body?.jsCode === 'string' ? req.body.jsCode.slice(0, 100000) : '';

    if (!htmlCode.trim() && (!Array.isArray(req.body?.files) || req.body.files.length === 0)) {
      res.status(400).json({ error: 'HTML code or workspace files are required to deploy.' });
      return;
    }

    try {
      let targetSiteId = rawSiteId;
      let targetSiteName = rawSiteName;
      let siteUrl = '';
      let adminUrl = '';

      if (mode === 'new') {
        if (rawSiteName && !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(rawSiteName)) {
          res.status(400).json({
            error: 'Netlify subdomain must use lowercase letters, numbers, and hyphens (3-63 chars).',
          });
          return;
        }
        const createSiteRes = await fetch('https://api.netlify.com/api/v1/sites', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${nf.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(rawSiteName ? { name: rawSiteName } : {}),
        });
        if (!createSiteRes.ok) {
          const errJson = (await createSiteRes.json().catch(() => ({}))) as { message?: string };
          throw new Error(errJson.message || 'Could not create Netlify site. Subdomain may already be taken.');
        }
        const created = (await createSiteRes.json()) as {
          id: string;
          name: string;
          ssl_url?: string;
          url?: string;
          admin_url?: string;
        };
        targetSiteId = created.id;
        targetSiteName = created.name;
        siteUrl = created.ssl_url || created.url || `https://${created.name}.netlify.app`;
        adminUrl = created.admin_url || `https://app.netlify.com/sites/${created.name}`;
      } else {
        if (!targetSiteId || !/^[a-zA-Z0-9_-]{3,80}$/.test(targetSiteId)) {
          res.status(400).json({ error: 'Select a valid Netlify site.' });
          return;
        }
      }

      const files = await buildStaticDeployFiles({
        htmlCode,
        cssCode,
        jsCode,
        rawFiles: req.body?.files,
        stagedAssets: resolveStagedDeployAssets(req.body?.stagedAssetToken),
        customDomain: req.body?.customDomain,
        includeHostingHeaders: true,
      });

      const fileMap: Record<string, { path: string; buffer: Buffer; sha1: string }> = {};
      const manifest: Record<string, string> = {};

      for (const f of files) {
        const buffer = f.buffer;
        const sha1 = crypto.createHash('sha1').update(buffer).digest('hex');
        const deployPath = `/${f.path}`;
        manifest[deployPath] = sha1;
        fileMap[sha1] = { path: deployPath, buffer, sha1 };
      }

      const deployCreateRes = await fetch(
        `https://api.netlify.com/api/v1/sites/${encodeURIComponent(targetSiteId)}/deploys`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${nf.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: `Lostatom: ${title}`.slice(0, 120),
            files: manifest,
          }),
        },
      );

      if (!deployCreateRes.ok) {
        const errJson = (await deployCreateRes.json().catch(() => ({}))) as { message?: string };
        throw new Error(errJson.message || 'Netlify rejected the deploy manifest.');
      }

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

      const requiredHashes = Array.isArray(deployData.required) ? deployData.required : [];
      for (const hash of requiredHashes) {
        const entry = fileMap[hash];
        if (!entry) continue;
        const encodedSegments = entry.path
          .replace(/^\/+/, '')
          .split('/')
          .map(encodeURIComponent)
          .join('/');
        const uploadRes = await fetch(
          `https://api.netlify.com/api/v1/deploys/${encodeURIComponent(deployData.id)}/files/${encodedSegments}`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${nf.accessToken}`,
              'Content-Type': 'application/octet-stream',
            },
            body: new Uint8Array(entry.buffer),
          },
        );
        if (!uploadRes.ok) {
          throw new Error(`Failed uploading ${entry.path} to Netlify.`);
        }
      }

      const finalLiveUrl =
        deployData.ssl_url ||
        deployData.url ||
        siteUrl ||
        `https://${targetSiteName || deployData.name || targetSiteId}.netlify.app`;

      res.json({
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
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Netlify deployment failed.',
      });
    }
  });

  // --- Cloudflare Pages Credentials + Direct Upload API ---

  app.post('/api/deploy/cloudflare/connect', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim().toLowerCase() : '';
    const apiToken = typeof req.body?.apiToken === 'string' ? req.body.apiToken.trim() : '';

    if (!/^[a-f0-9]{32}$/.test(accountId)) {
      res.status(400).json({ error: 'Cloudflare Account ID must be a 32-character hexadecimal ID.' });
      return;
    }
    if (!apiToken || apiToken.length < 16 || apiToken.length > 512) {
      res.status(400).json({ error: 'Enter a valid Cloudflare API Token with Pages Edit permissions.' });
      return;
    }

    try {
      const checkRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects?per_page=1`,
        {
          headers: { Authorization: `Bearer ${apiToken}` },
        },
      );
      if (!checkRes.ok) {
        res.status(401).json({
          error: 'Cloudflare rejected that Account ID or API Token. Ensure the token includes Cloudflare Pages: Edit.',
        });
        return;
      }

      let accountLabel = `Account ${accountId.slice(0, 8)}...`;
      const accRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}`, {
        headers: { Authorization: `Bearer ${apiToken}` },
      }).catch(() => null);
      if (accRes && accRes.ok) {
        const accJson = (await accRes.json().catch(() => ({}))) as { result?: { name?: string } };
        if (accJson.result?.name) {
          accountLabel = accJson.result.name;
        }
      }

      const encrypted = encryptObject<CloudflareSessionPayload>({
        accountId,
        apiToken,
        accountLabel,
        issuedAt: Date.now(),
      });
      setNamedCookie(res, CF_COOKIE_NAME, encrypted, 60 * 60 * 24 * 7);
      res.json({ connected: true, accountLabel });
    } catch {
      res.status(502).json({ error: 'Unable to reach Cloudflare API.' });
    }
  });

  app.get('/api/deploy/cloudflare/projects', async (req, res) => {
    const cf = getNamedSession<CloudflareSessionPayload>(req, CF_COOKIE_NAME);
    if (!cf?.accountId || !cf?.apiToken) {
      res.status(401).json({ error: 'Connect Cloudflare Pages first.' });
      return;
    }
    try {
      const listRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/pages/projects?per_page=25`,
        {
          headers: { Authorization: `Bearer ${cf.apiToken}` },
        },
      );
      if (!listRes.ok) {
        res.status(listRes.status).json({ error: 'Unable to load Cloudflare Pages projects.' });
        return;
      }
      const listJson = (await listRes.json()) as {
        result?: Array<{ name: string; subdomain?: string }>;
      };
      const projects = (listJson.result || []).map((p) => {
        const sub = p.subdomain || `${p.name}.pages.dev`;
        return {
          name: p.name,
          subdomain: sub,
          url: sub.startsWith('http') ? sub : `https://${sub}`,
        };
      });
      res.json({ projects });
    } catch {
      res.status(502).json({ error: 'Failed to load Cloudflare Pages projects.' });
    }
  });

  app.post('/api/deploy/cloudflare/deploy', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const cf = getNamedSession<CloudflareSessionPayload>(req, CF_COOKIE_NAME);
    if (!cf?.accountId || !cf?.apiToken) {
      res.status(401).json({ error: 'Connect your Cloudflare Pages account first.' });
      return;
    }

    const projectName =
      typeof req.body?.projectName === 'string' ? req.body.projectName.trim().toLowerCase() : '';
    const htmlCode = typeof req.body?.htmlCode === 'string' ? req.body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof req.body?.cssCode === 'string' ? req.body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof req.body?.jsCode === 'string' ? req.body.jsCode.slice(0, 100000) : '';

    if (!/^[a-z0-9][a-z0-9-]{0,56}[a-z0-9]?$/.test(projectName)) {
      res.status(400).json({
        error: 'Cloudflare Pages project name must use lowercase letters, numbers, and hyphens.',
      });
      return;
    }
    if (!htmlCode.trim() && (!Array.isArray(req.body?.files) || req.body.files.length === 0)) {
      res.status(400).json({ error: 'HTML code or workspace files are required to deploy.' });
      return;
    }

    try {
      // 1. Ensure Pages project exists
      const projRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/pages/projects/${encodeURIComponent(projectName)}`,
        {
          headers: { Authorization: `Bearer ${cf.apiToken}` },
        },
      );

      let projectSubdomain = `${projectName}.pages.dev`;
      if (projRes.status === 404) {
        const createProjRes = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/pages/projects`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${cf.apiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              name: projectName,
              production_branch: 'main',
            }),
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
        if (createJson.result?.subdomain) {
          projectSubdomain = createJson.result.subdomain;
        }
      } else if (!projRes.ok) {
        throw new Error('Unable to access Cloudflare Pages project.');
      } else {
        const projJson = (await projRes.json().catch(() => ({}))) as {
          result?: { subdomain?: string };
        };
        if (projJson.result?.subdomain) {
          projectSubdomain = projJson.result.subdomain;
        }
      }

      // 2. Prepare files and compute Cloudflare BLAKE3 content hashes:
      //    blake3(base64Content + extensionWithoutDot).slice(0, 32)
      const files = await buildStaticDeployFiles({
        htmlCode,
        cssCode,
        jsCode,
        rawFiles: req.body?.files,
        stagedAssets: resolveStagedDeployAssets(req.body?.stagedAssetToken),
        customDomain: req.body?.customDomain,
        includeHostingHeaders: true,
      });

      const preparedAssets = files.map((file) => {
        const base64Value = file.buffer.toString('base64');
        const ext = path.extname(file.path).replace(/^\./, '');
        const hashInput = Buffer.from(base64Value + ext, 'utf8');
        const key = bytesToHex(blake3(hashInput)).slice(0, 32);
        return {
          deployPath: `/${file.path}`,
          filePath: file.path,
          key,
          base64Value,
          contentType: file.contentType || getContentTypeForFile(file.path),
        };
      });

      const allHashes = preparedAssets.map((a) => a.key);
      const manifest: Record<string, string> = {};
      for (const asset of preparedAssets) {
        manifest[asset.deployPath] = asset.key;
      }

      // 3. Get short-lived Pages direct upload JWT
      const jwtRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/pages/projects/${encodeURIComponent(projectName)}/upload-token`,
        {
          headers: { Authorization: `Bearer ${cf.apiToken}` },
        },
      );
      const jwtJson = (await jwtRes.json().catch(() => ({}))) as {
        success?: boolean;
        result?: { jwt?: string };
        errors?: Array<{ message?: string }>;
      };
      const uploadJwt = jwtJson.result?.jwt;
      if (!jwtRes.ok || !uploadJwt) {
        throw new Error(jwtJson.errors?.[0]?.message || 'Could not obtain Cloudflare upload token.');
      }

      // 4. Check missing asset hashes
      const checkRes = await fetch('https://api.cloudflare.com/client/v4/pages/assets/check-missing', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${uploadJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ hashes: allHashes }),
      });
      const checkJson = (await checkRes.json().catch(() => ({}))) as {
        success?: boolean;
        result?: string[];
      };
      const missingHashes = new Set(
        Array.isArray(checkJson.result) ? checkJson.result : allHashes,
      );

      // 5. Upload missing assets
      const assetsToUpload = preparedAssets.filter((a) => missingHashes.has(a.key));
      if (assetsToUpload.length > 0) {
        const uploadAssetsRes = await fetch(
          'https://api.cloudflare.com/client/v4/pages/assets/upload',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${uploadJwt}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(
              assetsToUpload.map((a) => ({
                key: a.key,
                value: a.base64Value,
                metadata: { contentType: a.contentType },
                base64: true,
              })),
            ),
          },
        );
        const uploadAssetsJson = (await uploadAssetsRes.json().catch(() => ({}))) as {
          success?: boolean;
          errors?: Array<{ message?: string }>;
        };
        if (!uploadAssetsRes.ok || uploadAssetsJson.success === false) {
          throw new Error(
            uploadAssetsJson.errors?.[0]?.message || 'Failed uploading assets to Cloudflare Pages.',
          );
        }
      }

      // 6. Upsert hashes
      const upsertRes = await fetch('https://api.cloudflare.com/client/v4/pages/assets/upsert-hashes', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${uploadJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ hashes: allHashes }),
      });
      const upsertJson = (await upsertRes.json().catch(() => ({}))) as {
        success?: boolean;
        errors?: Array<{ message?: string }>;
      };
      if (!upsertRes.ok || upsertJson.success === false) {
        throw new Error(upsertJson.errors?.[0]?.message || 'Failed finalizing Cloudflare asset hashes.');
      }

      // 7. Create deployment with manifest multipart form
      const formData = new FormData();
      formData.append('manifest', JSON.stringify(manifest));
      formData.append('branch', 'main');

      const deployRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/pages/projects/${encodeURIComponent(projectName)}/deployments`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${cf.apiToken}` },
          body: formData,
        },
      );
      const deployJson = (await deployRes.json().catch(() => ({}))) as {
        success?: boolean;
        errors?: Array<{ message?: string }>;
        result?: { id?: string; url?: string };
      };
      if (!deployRes.ok || deployJson.success === false || !deployJson.result) {
        throw new Error(
          deployJson.errors?.[0]?.message || 'Failed to publish Cloudflare Pages deployment.',
        );
      }

      const liveUrl = projectSubdomain.startsWith('http')
        ? projectSubdomain
        : `https://${projectSubdomain}`;

      res.json({
        provider: 'cloudflare',
        liveUrl,
        deployUrl: deployJson.result.url || liveUrl,
        dashboardUrl: `https://dash.cloudflare.com/${cf.accountId}/pages/view/${encodeURIComponent(projectName)}`,
        targetName: projectName,
        deployedFiles: files.map((f) => f.path),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Cloudflare Pages deployment failed.',
      });
    }
  });

  // --- Firebase Hosting OAuth Token + v1beta1 REST Deploy ---

  app.post('/api/deploy/firebase/connect', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const accessToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
    const hintEmail = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 120) : '';

    if (!accessToken || accessToken.length < 20 || accessToken.length > 4096) {
      res.status(400).json({ error: 'Valid Google OAuth access token for Firebase Hosting is required.' });
      return;
    }

    try {
      const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      let verifiedEmail = hintEmail;
      if (infoRes.ok) {
        const info = (await infoRes.json()) as { email?: string };
        if (info.email) verifiedEmail = info.email;
      } else {
        // Fallback: validate against Firebase Projects endpoint in case userinfo scope was omitted
        const fbCheck = await fetch('https://firebase.googleapis.com/v1beta1/projects?pageSize=1', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!fbCheck.ok) {
          res.status(401).json({ error: 'Google rejected that Firebase Hosting access token.' });
          return;
        }
      }

      const encrypted = encryptObject<FirebaseSessionPayload>({
        accessToken,
        email: verifiedEmail || 'Connected Google Account',
        issuedAt: Date.now(),
      });
      // Google OAuth access tokens are typically valid for ~1 hour
      setNamedCookie(res, FB_COOKIE_NAME, encrypted, 60 * 55);
      res.json({ connected: true, email: verifiedEmail || 'Connected Google Account' });
    } catch {
      res.status(502).json({ error: 'Unable to verify Firebase Hosting token.' });
    }
  });

  app.get('/api/deploy/firebase/sites', async (req, res) => {
    const fb = getNamedSession<FirebaseSessionPayload>(req, FB_COOKIE_NAME);
    if (!fb?.accessToken) {
      res.status(401).json({ error: 'Connect Firebase Hosting first.' });
      return;
    }
    try {
      const projRes = await fetch('https://firebase.googleapis.com/v1beta1/projects?pageSize=12', {
        headers: { Authorization: `Bearer ${fb.accessToken}` },
      });
      if (!projRes.ok) {
        // Even if project listing scope wasn't granted, user can enter Site ID manually
        res.json({ sites: [] });
        return;
      }
      const projJson = (await projRes.json()) as {
        results?: Array<{ projectId?: string }>;
      };
      const projectIds = (projJson.results || [])
        .map((p) => p.projectId)
        .filter((id): id is string => Boolean(id))
        .slice(0, 8);

      const sites: Array<{
        siteId: string;
        projectId: string;
        defaultUrl: string;
        type?: string;
      }> = [];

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
            if (!siteId) continue;
            sites.push({
              siteId,
              projectId,
              defaultUrl: s.defaultUrl || `https://${siteId}.web.app`,
              type: s.type,
            });
          }
        }),
      );

      res.json({ sites });
    } catch {
      res.json({ sites: [] });
    }
  });

  app.post('/api/deploy/firebase/deploy', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const fb = getNamedSession<FirebaseSessionPayload>(req, FB_COOKIE_NAME);
    if (!fb?.accessToken) {
      res.status(401).json({ error: 'Connect Firebase Hosting first.' });
      return;
    }

    const siteId = typeof req.body?.siteId === 'string' ? req.body.siteId.trim().toLowerCase() : '';
    const htmlCode = typeof req.body?.htmlCode === 'string' ? req.body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof req.body?.cssCode === 'string' ? req.body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof req.body?.jsCode === 'string' ? req.body.jsCode.slice(0, 100000) : '';

    if (!/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(siteId)) {
      res.status(400).json({
        error: 'Firebase Hosting Site ID must use lowercase letters, numbers, and hyphens (e.g. my-site).',
      });
      return;
    }
    if (!htmlCode.trim() && (!Array.isArray(req.body?.files) || req.body.files.length === 0)) {
      res.status(400).json({ error: 'HTML code or workspace files are required to deploy.' });
      return;
    }

    try {
      const fbHeaders = {
        Authorization: `Bearer ${fb.accessToken}`,
        'Content-Type': 'application/json',
      };

      // 1. Create a new Firebase Hosting version
      const createVerRes = await fetch(
        `https://firebasehosting.googleapis.com/v1beta1/sites/${encodeURIComponent(siteId)}/versions`,
        {
          method: 'POST',
          headers: fbHeaders,
          body: JSON.stringify({
            config: {
              cleanUrls: true,
              headers: [
                {
                  glob: '**',
                  headers: {
                    'X-Content-Type-Options': 'nosniff',
                    'Referrer-Policy': 'strict-origin-when-cross-origin',
                  },
                },
              ],
            },
          }),
        },
      );
      const verJson = (await createVerRes.json().catch(() => ({}))) as {
        name?: string;
        error?: { message?: string };
      };
      if (!createVerRes.ok || !verJson.name) {
        if (createVerRes.status === 401) {
          throw new Error('Firebase Hosting session expired. Please reconnect your Google account.');
        }
        throw new Error(
          verJson.error?.message ||
            `Could not create Firebase Hosting version on site "${siteId}". Verify the Site ID exists in your Firebase project.`,
        );
      }

      const versionName = verJson.name;
      const files = await buildStaticDeployFiles({
        htmlCode,
        cssCode,
        jsCode,
        rawFiles: req.body?.files,
        stagedAssets: resolveStagedDeployAssets(req.body?.stagedAssetToken),
        customDomain: req.body?.customDomain,
        includeHostingHeaders: false,
      });

      // 2. Gzip each file & compute SHA-256 hex digest of gzipped bytes
      const populateMap: Record<string, string> = {};
      const hashToGzip: Record<string, Buffer> = {};

      for (const file of files) {
        const gzipped = zlib.gzipSync(file.buffer);
        const sha256 = crypto.createHash('sha256').update(gzipped).digest('hex');
        const hostingPath = `/${file.path}`;
        populateMap[hostingPath] = sha256;
        hashToGzip[sha256] = gzipped;
      }

      // 3. Populate files manifest
      const popRes = await fetch(
        `https://firebasehosting.googleapis.com/v1beta1/${versionName}:populateFiles`,
        {
          method: 'POST',
          headers: fbHeaders,
          body: JSON.stringify({ files: populateMap }),
        },
      );
      const popJson = (await popRes.json().catch(() => ({}))) as {
        uploadRequiredHashes?: string[];
        uploadUrl?: string;
        error?: { message?: string };
      };
      if (!popRes.ok) {
        throw new Error(popJson.error?.message || 'Failed registering files with Firebase Hosting.');
      }

      // 4. Upload required gzipped blobs
      const required = Array.isArray(popJson.uploadRequiredHashes)
        ? popJson.uploadRequiredHashes
        : [];
      if (required.length > 0 && popJson.uploadUrl) {
        const baseUploadUrl = popJson.uploadUrl.replace(/\/+$/, '');
        for (const hash of required) {
          const gzipBody = hashToGzip[hash];
          if (!gzipBody) continue;
          const upRes = await fetch(`${baseUploadUrl}/${encodeURIComponent(hash)}`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${fb.accessToken}`,
              'Content-Type': 'application/octet-stream',
            },
            body: new Uint8Array(gzipBody),
          });
          if (!upRes.ok) {
            throw new Error('Failed uploading static asset to Firebase Hosting.');
          }
        }
      }

      // 5. Finalize version
      const finalizeRes = await fetch(
        `https://firebasehosting.googleapis.com/v1beta1/${versionName}?updateMask=status`,
        {
          method: 'PATCH',
          headers: fbHeaders,
          body: JSON.stringify({ status: 'FINALIZED' }),
        },
      );
      if (!finalizeRes.ok) {
        const finErr = (await finalizeRes.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(finErr.error?.message || 'Failed finalizing Firebase Hosting version.');
      }

      // 6. Release version to live channel
      const releaseRes = await fetch(
        `https://firebasehosting.googleapis.com/v1beta1/sites/${encodeURIComponent(siteId)}/channels/live/releases?versionName=${encodeURIComponent(versionName)}`,
        {
          method: 'POST',
          headers: fbHeaders,
          body: JSON.stringify({ message: 'Deployed from Lostatom Workbench' }),
        },
      );
      if (!releaseRes.ok) {
        const relErr = (await releaseRes.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(relErr.error?.message || 'Failed releasing version to Firebase Hosting live channel.');
      }

      const liveUrl = `https://${siteId}.web.app`;
      res.json({
        provider: 'firebase',
        liveUrl,
        deployUrl: liveUrl,
        dashboardUrl: `https://console.firebase.google.com/project/${encodeURIComponent(siteId)}/hosting/sites/${encodeURIComponent(siteId)}`,
        targetName: siteId,
        deployedFiles: files.map((f) => f.path),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Firebase Hosting deployment failed.',
      });
    }
  });

  // --- Vercel Access Token + v13 Inline Files Deploy ---

  app.post('/api/deploy/vercel/token', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const token = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
    if (!token || token.length < 16 || token.length > 512) {
      res.status(400).json({ error: 'Enter a valid Vercel Access Token.' });
      return;
    }
    try {
      const userRes = await fetch('https://api.vercel.com/v2/user', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!userRes.ok) {
        res.status(401).json({ error: 'Vercel rejected that Access Token.' });
        return;
      }
      const vcJson = (await userRes.json()) as {
        user?: { username?: string; name?: string; email?: string };
      };
      const username = vcJson.user?.username || vcJson.user?.name || 'Vercel User';
      const email = vcJson.user?.email || '';

      const encrypted = encryptObject<VercelSessionPayload>({
        accessToken: token,
        username,
        email,
        issuedAt: Date.now(),
      });
      setNamedCookie(res, VERCEL_COOKIE_NAME, encrypted, 60 * 60 * 24 * 7);
      res.json({ connected: true, username });
    } catch {
      res.status(502).json({ error: 'Unable to reach Vercel API.' });
    }
  });

  app.get('/api/deploy/vercel/projects', async (req, res) => {
    const vc = getNamedSession<VercelSessionPayload>(req, VERCEL_COOKIE_NAME);
    if (!vc?.accessToken) {
      res.status(401).json({ error: 'Connect Vercel first.' });
      return;
    }
    try {
      const listRes = await fetch('https://api.vercel.com/v9/projects?limit=25', {
        headers: { Authorization: `Bearer ${vc.accessToken}` },
      });
      if (!listRes.ok) {
        res.status(listRes.status).json({ error: 'Unable to load Vercel projects.' });
        return;
      }
      const listJson = (await listRes.json()) as {
        projects?: Array<{
          id: string;
          name: string;
          targets?: { production?: { url?: string } };
        }>;
      };
      res.json({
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
    } catch {
      res.status(502).json({ error: 'Failed to load Vercel projects.' });
    }
  });

  app.post('/api/deploy/vercel/deploy', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const vc = getNamedSession<VercelSessionPayload>(req, VERCEL_COOKIE_NAME);
    if (!vc?.accessToken) {
      res.status(401).json({ error: 'Connect your Vercel account first.' });
      return;
    }

    const projectName =
      typeof req.body?.projectName === 'string' ? req.body.projectName.trim().toLowerCase() : '';
    const htmlCode = typeof req.body?.htmlCode === 'string' ? req.body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof req.body?.cssCode === 'string' ? req.body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof req.body?.jsCode === 'string' ? req.body.jsCode.slice(0, 100000) : '';

    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(projectName)) {
      res.status(400).json({
        error: 'Vercel project name must use lowercase letters, numbers, and hyphens.',
      });
      return;
    }
    if (!htmlCode.trim() && (!Array.isArray(req.body?.files) || req.body.files.length === 0)) {
      res.status(400).json({ error: 'HTML code or workspace files are required to deploy.' });
      return;
    }

    try {
      const allFiles = await buildStaticDeployFiles({
        htmlCode,
        cssCode,
        jsCode,
        rawFiles: req.body?.files,
        stagedAssets: resolveStagedDeployAssets(req.body?.stagedAssetToken),
        customDomain: req.body?.customDomain,
        includeHostingHeaders: false,
        includeVercelConfig: true,
      });

      const deployRes = await fetch('https://api.vercel.com/v13/deployments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${vc.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: projectName,
          target: 'production',
          projectSettings: {
            framework: null,
            outputDirectory: '.',
          },
          files: allFiles.map((f) => ({
            file: f.path,
            data: f.buffer.toString('base64'),
            encoding: 'base64',
          })),
        }),
      });

      const deployJson = (await deployRes.json().catch(() => ({}))) as {
        id?: string;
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
      const deployUrl = deployJson.url.startsWith('http')
        ? deployJson.url
        : `https://${deployJson.url}`;

      res.json({
        provider: 'vercel',
        liveUrl,
        deployUrl,
        dashboardUrl:
          deployJson.inspectorUrl || `https://vercel.com/${encodeURIComponent(vc.username)}/${encodeURIComponent(projectName)}`,
        targetName: projectName,
        deployedFiles: allFiles.map((f) => f.path),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Vercel deployment failed.',
      });
    }
  });

  // --- Hostinger Direct FTPS / FTP Upload ---

  app.post('/api/deploy/hostinger/connect', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const rawHost = typeof req.body?.host === 'string' ? req.body.host : '';
    const portNum = Number(req.body?.port || 21);
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rawRemoteDir = typeof req.body?.remoteDir === 'string' ? req.body.remoteDir : 'public_html';
    const rawSiteUrl = typeof req.body?.siteUrl === 'string' ? req.body.siteUrl.trim() : '';

    if (portNum !== 21 && portNum !== 990) {
      res.status(400).json({ error: 'FTP port must be 21 (FTPS/FTP) or 990 (Implicit FTPS).' });
      return;
    }
    if (!username || username.length > 120 || !password || password.length > 256) {
      res.status(400).json({ error: 'Enter your Hostinger FTP username and password.' });
      return;
    }

    let safeSiteUrl = '';
    if (rawSiteUrl) {
      try {
        const parsed = new URL(/^https?:\/\//i.test(rawSiteUrl) ? rawSiteUrl : `https://${rawSiteUrl}`);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('Invalid site URL');
        }
        safeSiteUrl = parsed.toString().replace(/\/+$/, '');
      } catch {
        res.status(400).json({ error: 'Enter a valid domain URL (e.g. https://yourdomain.com).' });
        return;
      }
    }

    const client = new FtpClient(12000);
    try {
      const safeHost = await assertSafePublicFtpHost(rawHost);
      const safeRemoteDir = sanitizeFtpRemoteDir(rawRemoteDir);

      try {
        await client.access({
          host: safeHost,
          port: portNum,
          user: username,
          password,
          secure: true,
        });
      } catch {
        // Retry explicit FTP if Hostinger endpoint rejects implicit/strict TLS cert hostname
        await client.access({
          host: safeHost,
          port: portNum,
          user: username,
          password,
          secure: false,
        });
      }

      await client.ensureDir(safeRemoteDir);

      const encrypted = encryptObject<HostingerSessionPayload>({
        host: safeHost,
        port: portNum,
        username,
        password,
        remoteDir: safeRemoteDir,
        siteUrl: safeSiteUrl,
        issuedAt: Date.now(),
      });
      setNamedCookie(res, HOSTINGER_COOKIE_NAME, encrypted, 60 * 60 * 24 * 7);
      res.json({ connected: true, host: safeHost, remoteDir: safeRemoteDir });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to connect to Hostinger FTP server.',
      });
    } finally {
      client.close();
    }
  });

  app.post('/api/deploy/hostinger/deploy', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const hg = getNamedSession<HostingerSessionPayload>(req, HOSTINGER_COOKIE_NAME);
    if (!hg?.host || !hg?.username || !hg?.password) {
      res.status(401).json({ error: 'Connect your Hostinger FTP credentials first.' });
      return;
    }

    const htmlCode = typeof req.body?.htmlCode === 'string' ? req.body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof req.body?.cssCode === 'string' ? req.body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof req.body?.jsCode === 'string' ? req.body.jsCode.slice(0, 100000) : '';
    const rawRemoteDir = typeof req.body?.remoteDir === 'string' ? req.body.remoteDir : hg.remoteDir;
    const rawSiteUrl = typeof req.body?.siteUrl === 'string' ? req.body.siteUrl.trim() : hg.siteUrl;

    if (!htmlCode.trim() && (!Array.isArray(req.body?.files) || req.body.files.length === 0)) {
      res.status(400).json({ error: 'HTML code or workspace files are required to deploy.' });
      return;
    }

    const client = new FtpClient(20000);
    try {
      const safeHost = await assertSafePublicFtpHost(hg.host);
      const safeRemoteDir = sanitizeFtpRemoteDir(rawRemoteDir);

      try {
        await client.access({
          host: safeHost,
          port: hg.port,
          user: hg.username,
          password: hg.password,
          secure: true,
        });
      } catch {
        await client.access({
          host: safeHost,
          port: hg.port,
          user: hg.username,
          password: hg.password,
          secure: false,
        });
      }

      await client.ensureDir(safeRemoteDir);
      const basePwd = await client.pwd();

      const filesToUpload = await buildStaticDeployFiles({
        htmlCode,
        cssCode,
        jsCode,
        rawFiles: req.body?.files,
        stagedAssets: resolveStagedDeployAssets(req.body?.stagedAssetToken),
        customDomain: req.body?.customDomain,
        includeHostingHeaders: false,
        includeHtaccess: true,
      });

      for (const file of filesToUpload) {
        const subDir = path.posix.dirname(file.path);
        const baseName = path.posix.basename(file.path);
        await client.cd(basePwd);
        if (subDir && subDir !== '.') {
          await client.ensureDir(subDir);
          await client.uploadFrom(Readable.from([file.buffer]), baseName);
        } else {
          await client.uploadFrom(Readable.from([file.buffer]), file.path);
        }
      }

      const normalizedSiteUrl = rawSiteUrl
        ? (/^https?:\/\//i.test(rawSiteUrl) ? rawSiteUrl : `https://${rawSiteUrl}`).replace(/\/+$/, '')
        : 'https://hpanel.hostinger.com';

      res.json({
        provider: 'hostinger',
        liveUrl: normalizedSiteUrl,
        deployUrl: normalizedSiteUrl,
        dashboardUrl: 'https://hpanel.hostinger.com',
        targetName: `${safeHost}/${safeRemoteDir}`,
        deployedFiles: filesToUpload.map((f) => f.path),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Hostinger upload failed.',
      });
    } finally {
      client.close();
    }
  });

  const LINUX_IMAGE_SOURCES: Record<string, string> = {
    'buildroot-bzimage.bin': 'https://i.copy.sh/buildroot-bzimage.bin',
    'buildroot-bzimage68.bin': 'https://i.copy.sh/buildroot-bzimage68.bin',
    'linux4.iso': 'https://i.copy.sh/linux4.iso',
  };
  const linuxImageDownloads = new Map<string, Promise<string>>();

  app.get('/api/linux/image/:imageId', async (req, res) => {
    const imageId = String(req.params.imageId || '').trim();
    const upstreamUrl = LINUX_IMAGE_SOURCES[imageId];
    if (!upstreamUrl) {
      res.status(404).json({ error: 'Unknown Linux image.' });
      return;
    }

    try {
      const cacheDir = path.join(os.tmpdir(), 'lostatom-v86-images');
      const cachedPath = path.join(cacheDir, imageId);
      if (!fs.existsSync(cachedPath)) {
        let inflight = linuxImageDownloads.get(imageId);
        if (!inflight) {
          inflight = (async () => {
            fs.mkdirSync(cacheDir, { recursive: true });
            const upstream = await fetch(upstreamUrl, {
              headers: { 'User-Agent': 'LostAtom-Linux-Runner/1.0' },
              signal: AbortSignal.timeout(120000),
            });
            if (!upstream.ok) {
              throw new Error(`Upstream image fetch failed (${upstream.status})`);
            }
            const buf = Buffer.from(await upstream.arrayBuffer());
            if (buf.byteLength < 1024 * 1024) {
              throw new Error('Downloaded Linux image appears incomplete.');
            }
            const tmpPath = `${cachedPath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
            fs.writeFileSync(tmpPath, buf);
            fs.renameSync(tmpPath, cachedPath);
            return cachedPath;
          })().finally(() => {
            linuxImageDownloads.delete(imageId);
          });
          linuxImageDownloads.set(imageId, inflight);
        }
        await inflight;
      }

      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(cachedPath);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch Linux OS image.',
      });
    }
  });

  registerOtpRoutes(app, {
    sessionKey: SESSION_KEY,
    getNamedSession,
    encryptObject,
    setNamedCookie,
  });

  app.use(
    '/api',
    (
      err: { status?: number; type?: string; message?: string },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({
          error: 'Project payload exceeds the 50 MB upload limit. Exclude large binary assets and try again.',
        });
        return;
      }
      if (err?.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      next(err);
    },
  );

  const resolvePublicBaseUrl = (req: express.Request): string => {
    const envUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envUrl && /^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(envUrl)) {
      return envUrl;
    }
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = rawProto === 'http' ? 'http' : 'https';
    const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
      .split(',')[0]
      .trim();
    const safeHost = /^[a-zA-Z0-9.-]+(?::\d+)?$/.test(rawHost) ? rawHost : `localhost:${PORT}`;
    return `${proto}://${safeHost}`;
  };

  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(`User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const xmlEscape = (val: string) =>
      val.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const lastMod = new Date().toISOString().split('T')[0];
    const routes = [
      { path: '/', priority: '1.0', changefreq: 'weekly' },
      { path: '/workspace', priority: '0.9', changefreq: 'weekly' },
      { path: '/linux', priority: '0.9', changefreq: 'weekly' },
      { path: '/community', priority: '0.8', changefreq: 'daily' },
      { path: '/about', priority: '0.7', changefreq: 'monthly' },
    ];
    const urlEntries = routes
      .map(
        (route) =>
          `  <url>\n` +
          `    <loc>${xmlEscape(`${baseUrl}${route.path}`)}</loc>\n` +
          `    <lastmod>${lastMod}</lastmod>\n` +
          `    <changefreq>${route.changefreq}</changefreq>\n` +
          `    <priority>${route.priority}</priority>\n` +
          `  </url>`,
      )
      .join('\n');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        `${urlEntries}\n` +
        `</urlset>\n`,
    );
  });

  // Mount Vite middleware in dev, or serve static dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          setHeaders(res, filePath) {
            if (filePath.endsWith(`${path.sep}index.html`)) {
              res.setHeader('Cache-Control', 'no-cache');
            } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
            }
          },
        }),
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    warmUpServerBundler();
  });
}

startServer();
