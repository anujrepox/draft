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
import { bundleWorkspaceForPreview } from './serverPreviewBundler.ts';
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
  if (nonBinary.some((f) => /\.(tsx|ts|jsx)$/i.test(f.path) && !/\.d\.ts$/i.test(f.path))) {
    return true;
  }
  return nonBinary.some(
    (f) => /\.html?$/i.test(f.path) && /<script\b[^>]*type=["']module["'][^>]*src=/i.test(f.content),
  );
}

function buildProductionHtmlFromBundle(
  rawHtml: string,
  bundle: {
    importMap: Record<string, string>;
    usesTailwind: boolean;
    inlinedEntrySrcs: string[];
    cssCode: string;
  },
  cssAssetPath: string | null,
  jsAssetPath: string,
): string {
  let doc =
    rawHtml ||
    '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>Deployed Site</title>\n</head>\n<body>\n  <div id="root"></div>\n</body>\n</html>';

  if (!/<head\b/i.test(doc)) {
    doc = doc.replace(/<html\b[^>]*>/i, (m) => `${m}\n<head></head>`);
  }
  if (!/<body\b/i.test(doc)) {
    doc = doc.replace(/<\/head>/i, '</head>\n<body><div id="root"></div></body>');
  }

  doc = doc.replace(/<script\b[^>]*type=["']importmap["'][^>]*>[\s\S]*?<\/script>/gi, '');

  doc = doc.replace(
    /<script\b([^>]*)src=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (full, pre: string, src: string, post: string) => {
      if (/^(https?:)?\/\//i.test(src.trim())) return full;
      const attrs = `${pre} ${post}`;
      if (
        /\btype\s*=\s*["']module["']/i.test(attrs) ||
        /\.(tsx?|jsx|mjs)$/i.test(src) ||
        bundle.inlinedEntrySrcs.includes(src)
      ) {
        return '';
      }
      return full;
    },
  );

  doc = doc.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
    (full, href: string) => (/^(https?:)?\/\//i.test(href.trim()) ? full : ''),
  );
  doc = doc.replace(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']stylesheet["'][^>]*\/?>/gi,
    (full, href: string) => (/^(https?:)?\/\//i.test(href.trim()) ? full : ''),
  );

  const importMapTag = `<script type="importmap">\n${JSON.stringify({ imports: bundle.importMap }, null, 2)}\n</script>`;
  const tailwindTag =
    bundle.usesTailwind && !/cdn\.tailwindcss\.com/i.test(doc)
      ? `<script src="https://cdn.tailwindcss.com"></script>`
      : '';
  const cssTag = cssAssetPath ? `<link rel="stylesheet" href="${cssAssetPath}" />` : '';

  const headInject = [importMapTag, tailwindTag, cssTag].filter(Boolean).join('\n  ');
  doc = doc.replace(/<head\b[^>]*>/i, (m) => `${m}\n  ${headInject}`);

  const jsTag = `<script type="module" src="${jsAssetPath}"></script>`;
  doc = /<\/body>/i.test(doc)
    ? doc.replace(/<\/body>/i, `  ${jsTag}\n</body>`)
    : `${doc}\n${jsTag}`;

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
    const cssPath = hasCss ? 'assets/app.bundle.css' : null;
    const jsPath = 'assets/app.bundle.js';
    const prodHtml = buildProductionHtmlFromBundle(
      htmlSource?.content || params.htmlCode,
      bundleRes,
      cssPath ? `/${cssPath}` : null,
      `/${jsPath}`,
    );

    outputFiles.push({
      path: 'index.html',
      buffer: Buffer.from(prodHtml, 'utf8'),
      contentType: 'text/html; charset=utf-8',
    });
    outputFiles.push({
      path: jsPath,
      buffer: Buffer.from(bundleRes.jsCode, 'utf8'),
      contentType: 'application/javascript; charset=utf-8',
    });
    if (hasCss && cssPath) {
      outputFiles.push({
        path: cssPath,
        buffer: Buffer.from(bundleRes.cssCode, 'utf8'),
        contentType: 'text/css; charset=utf-8',
      });
    }

    // Preserve static assets (images, favicons, robots, fonts, extra html) excluding raw TS/JSX sources
    for (const f of incomingList) {
      if (f.path.toLowerCase() === 'index.html') continue;
      if (/\.(tsx?|jsx|scss|sass|less)$/i.test(f.path) || f.path.toLowerCase() === 'package.json') {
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

function parseRepoReference(input: string): { owner: string; repo: string } | null {
  const trimmed = input.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  let pathPart = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
        return null;
      }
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

async function extractWebsiteFilesFromRepo(
  owner: string,
  repo: string,
  accessToken?: string,
): Promise<{
  repoName: string;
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
  const repoRes = await githubFetch(`/repos/${owner}/${repo}`, accessToken);
  if (!repoRes.ok) {
    const errText = repoRes.status === 404 ? 'Repository not found or private.' : 'Unable to read GitHub repository.';
    throw new Error(errText);
  }
  const repoMeta = (await repoRes.json()) as {
    name: string;
    description: string | null;
    default_branch: string;
  };
  const branch = encodeURIComponent(repoMeta.default_branch || 'main');

  const treeRes = await githubFetch(
    `/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`,
    accessToken,
  );
  if (!treeRes.ok) {
    throw new Error('Could not inspect repository file tree.');
  }
  const treeJson = (await treeRes.json()) as { tree?: GitTreeItem[] };
  const binaryExtRegex = /\.(png|jpe?g|gif|webp|ico|avif|woff2?|ttf|otf|eot|glb|bin|stl|fbx|usdz|ktx2|hdr|exr|wasm|mp3|wav|ogg|m4a|mp4|webm|mov)$/i;
  const textExtRegex = /\.(html?|css|scss|sass|less|m?js|cjs|jsx|tsx?|json|jsonc|gltf|obj|mtl|dae|svg|md|txt|xml|toml|ya?ml)$/i;

  const blobs = (treeJson.tree || []).filter((item) => {
    if (item.type !== 'blob' || typeof item.size !== 'number') return false;
    if (item.path.includes('node_modules/') || item.path.startsWith('.')) return false;
    if (binaryExtRegex.test(item.path)) {
      return item.size <= 8_000_000;
    }
    return item.size <= 1_500_000;
  });

  // Pick primary HTML, CSS, and JS files (prefer root or src/ or public/)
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
    throw new Error('No .html, .css, .js, or .tsx/.jsx website files found in that repository.');
  }

  const readBlobBase64 = async (item: GitTreeItem): Promise<string> => {
    if (item.sha) {
      const blobRes = await githubFetch(`/repos/${owner}/${repo}/git/blobs/${item.sha}`, accessToken);
      if (blobRes.ok) {
        const blobData = (await blobRes.json()) as { content?: string; encoding?: string };
        if (blobData.content && blobData.encoding === 'base64') {
          return blobData.content.replace(/\s+/g, '');
        }
      }
    }
    const encodedPath = item.path.split('/').map(encodeURIComponent).join('/');
    const contentRes = await githubFetch(
      `/repos/${owner}/${repo}/contents/${encodedPath}?ref=${branch}`,
      accessToken,
    );
    if (!contentRes.ok) return '';
    const data = (await contentRes.json()) as { content?: string; encoding?: string };
    if (data.content && data.encoding === 'base64') {
      return data.content.replace(/\s+/g, '');
    }
    return '';
  };

  const candidateBlobs = blobs
    .filter(
      (b) =>
        textExtRegex.test(b.path) ||
        binaryExtRegex.test(b.path) ||
        b.path.endsWith('.htaccess') ||
        b.path.endsWith('_headers'),
    )
    .sort((a, b) => {
      const score = (p: string): number => {
        const lower = p.toLowerCase();
        if (lower === 'index.html' || lower === 'package.json') return 0;
        if (/(^|\/)(main|index|app)\.(tsx?|jsx?)$/i.test(lower)) return 1;
        if (lower.endsWith('.css') || lower.endsWith('.html')) return 2;
        return 3 + p.split('/').length;
      };
      return score(a.path) - score(b.path);
    })
    .slice(0, 150);

  const primarySet = new Set(
    [htmlFile?.path, cssFile?.path, jsFile?.path].filter((p): p is string => Boolean(p)),
  );
  for (const p of primarySet) {
    if (!candidateBlobs.some((b) => b.path === p)) {
      const match = blobs.find((b) => b.path === p);
      if (match) candidateBlobs.unshift(match);
    }
  }

  const fetchedFiles = (
    await Promise.all(
      candidateBlobs.slice(0, 150).map(async (item) => {
        const base64Raw = await readBlobBase64(item);
        if (binaryExtRegex.test(item.path)) {
          if (!base64Raw) return null;
          const mimeType = getContentTypeForFile(item.path).split(';')[0] || 'application/octet-stream';
          return {
            path: item.path,
            content: '',
            isBinary: true,
            mimeType,
            dataUrl: `data:${mimeType};base64,${base64Raw}`,
          };
        }
        return {
          path: item.path,
          content: base64Raw ? Buffer.from(base64Raw, 'base64').toString('utf8').slice(0, 1000000) : '',
          isBinary: false,
        };
      }),
    )
  ).filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const htmlRaw = (htmlFile ? fetchedFiles.find((f) => f.path === htmlFile.path)?.content : '') || '';
  const cssRaw = (cssFile ? fetchedFiles.find((f) => f.path === cssFile.path)?.content : '') || '';
  const jsRaw = (jsFile ? fetchedFiles.find((f) => f.path === jsFile.path)?.content : '') || '';

  const detectedFiles = fetchedFiles.map((f) => f.path);

  const fallbackHtml =
    htmlRaw ||
    `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <title>${repoMeta.name}</title>\n</head>\n<body>\n  <main style="padding:40px;font-family:system-ui,sans-serif">\n    <h1>${repoMeta.name}</h1>\n    <p>Imported from GitHub (${owner}/${repo}).</p>\n  </main>\n</body>\n</html>`;

  return {
    repoName: repoMeta.name,
    description: repoMeta.description || `Website project imported from ${owner}/${repo}.`,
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
  interface LocalPreviewSession {
    files: Map<string, { buffer: Buffer; contentType: string }>;
    assetSignatures: Map<string, string>;
    pendingChunks: Map<string, Buffer[]>;
    entryHtmlPath: string;
    updatedAt: number;
  }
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

    const incomingList: IncomingDeployFile[] = [];
    for (const item of rawFiles) {
      if (!item || typeof item.path !== 'string') continue;
      const cleanPath = sanitizeDeployRelativePath(item.path);
      if (!cleanPath || isIgnoredDeployPath(cleanPath)) continue;
      incomingList.push({
        path: cleanPath,
        content: typeof item.content === 'string' ? item.content.slice(0, 1500000) : '',
        isBinary: Boolean(item.isBinary),
        dataUrl: typeof item.dataUrl === 'string' ? item.dataUrl.slice(0, 210000000) : undefined,
        deferredBinary: Boolean(item.deferredBinary),
        assetSignature:
          typeof item.assetSignature === 'string' ? item.assetSignature.slice(0, 200) : undefined,
      });
    }

    if (incomingList.length === 0) {
      res.status(400).json({ error: 'No servable files found in workspace.' });
      return;
    }

    const requestedToken =
      typeof req.body?.token === 'string' && /^[a-f0-9]{24}$/.test(req.body.token)
        ? req.body.token
        : null;
    const requestedEntry =
      typeof req.body?.entryPath === 'string' ? sanitizeDeployRelativePath(req.body.entryPath) : '';
    const existingSession = requestedToken ? localPreviewSessions.get(requestedToken) : undefined;

    try {
      const fileMap = new Map<string, { buffer: Buffer; contentType: string }>();
      const nextSignatures = new Map<string, string>();
      const missingBinaryPaths: string[] = [];
      let entryHtmlPath = 'index.html';

      let buildError: string | undefined;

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
          fileMap.set(key, {
            buffer: Buffer.from(base64Part, 'base64'),
            contentType: getContentTypeForFile(f.path),
          });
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

          fileMap.set(entryHtmlPath, {
            buffer: Buffer.from(
              `<!doctype html><html><head><meta charset="utf-8"><title>Build Error</title></head><body style="margin:0;padding:24px;background:#fef2f2;font-family:system-ui,sans-serif;color:#18181b"><div style="max-width:760px;margin:0 auto"><h2 style="margin:0 0 12px;font-size:15px;color:#991b1b">Preview Build Error</h2>${errCards}</div></body></html>`,
              'utf8',
            ),
            contentType: 'text/html; charset=utf-8',
          });
        } else {
          const targetHtmlKey = (bundleRes.bundledFromHtml || 'index.html').toLowerCase();
          const htmlSource =
            incomingList.find(
              (f) => !f.isBinary && f.path.toLowerCase() === targetHtmlKey,
            ) || incomingList.find((f) => !f.isBinary && f.path.toLowerCase() === 'index.html');

          const hasCss = Boolean(bundleRes.cssCode.trim());
          const cssPath = hasCss ? 'assets/app.bundle.css' : null;
          const jsPath = 'assets/app.bundle.js';
          const prodHtml = buildProductionHtmlFromBundle(
            htmlSource?.content || '',
            bundleRes,
            cssPath ? `/${cssPath}` : null,
            `/${jsPath}`,
          );

          fileMap.set(targetHtmlKey, {
            buffer: Buffer.from(prodHtml, 'utf8'),
            contentType: 'text/html; charset=utf-8',
          });
          fileMap.set(jsPath, {
            buffer: Buffer.from(bundleRes.jsCode, 'utf8'),
            contentType: 'application/javascript; charset=utf-8',
          });
          if (hasCss && cssPath) {
            fileMap.set(cssPath, {
              buffer: Buffer.from(bundleRes.cssCode, 'utf8'),
              contentType: 'text/css; charset=utf-8',
            });
          }

          for (const f of incomingList) {
            if (f.path.toLowerCase() === targetHtmlKey) continue;
            if (/\.(tsx?|jsx|scss|sass|less)$/i.test(f.path) || f.path.toLowerCase() === 'package.json') {
              continue;
            }
            if (f.isBinary) {
              handleBinaryEntry(f);
            } else {
              fileMap.set(f.path.toLowerCase(), {
                buffer: Buffer.from(f.content, 'utf8'),
                contentType: getContentTypeForFile(f.path),
              });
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
            fileMap.set(f.path.toLowerCase(), {
              buffer: Buffer.from(f.content, 'utf8'),
              contentType: getContentTypeForFile(f.path),
            });
          }
        }

        if (requestedEntry && fileMap.has(requestedEntry.toLowerCase()) && /\.html?$/i.test(requestedEntry)) {
          entryHtmlPath = requestedEntry.toLowerCase();
        } else if (fileMap.has('index.html')) {
          entryHtmlPath = 'index.html';
        } else {
          const firstHtml = incomingList.find((f) => !f.isBinary && /\.html?$/i.test(f.path));
          if (firstHtml) {
            entryHtmlPath = firstHtml.path.toLowerCase();
          } else {
            const summaryItems = incomingList
              .slice(0, 40)
              .map((f) => `<li><a href="./${encodeURI(f.path)}">${f.path.replace(/</g, '&lt;')}</a></li>`)
              .join('');
            const indexDoc = `<!doctype html><html><head><meta charset="utf-8" /><title>Local Node.js Files</title><style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;color:#18181b}a{color:#1d4ed8}</style></head><body><h2>Local Node.js File Server</h2><p>Files served over HTTP:</p><ul>${summaryItems}</ul></body></html>`;
            fileMap.set('index.html', {
              buffer: Buffer.from(indexDoc, 'utf8'),
              contentType: 'text/html; charset=utf-8',
            });
            entryHtmlPath = 'index.html';
          }
        }
      }

      pruneLocalPreviewSessions();
      const token = requestedToken || crypto.randomBytes(12).toString('hex');
      localPreviewSessions.set(token, {
        files: fileMap,
        assetSignatures: nextSignatures,
        pendingChunks: new Map(),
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
        });
        if (signature) {
          session.assetSignatures.set(key, signature);
        }
      }

      res.json({ ok: true, chunkIndex, totalChunks });
    },
  );

  const serveLocalPreviewAsset = (req: express.Request, res: express.Response) => {
    const token = typeof req.params.token === 'string' ? req.params.token : '';
    if (!/^[a-f0-9]{24}$/.test(token)) {
      res.status(404).send('Local preview session not found.');
      return;
    }

    const session = localPreviewSessions.get(token);
    if (!session) {
      res.status(404).send('Local preview session expired. Click Reload Local Server to refresh.');
      return;
    }
    session.updatedAt = Date.now();

    const rawRel = typeof req.params[0] === 'string' ? req.params[0] : '';
    const cleanRel = sanitizeDeployRelativePath(rawRel).toLowerCase();
    const entryDir = session.entryHtmlPath.includes('/')
      ? session.entryHtmlPath.slice(0, session.entryHtmlPath.lastIndexOf('/') + 1)
      : '';

    let refererDir = '';
    const referer = req.get('referer') || '';
    const refMarker = `/local-preview/${token}/`;
    const refIdx = referer.indexOf(refMarker);
    if (refIdx >= 0) {
      const refRel = sanitizeDeployRelativePath(
        referer.slice(refIdx + refMarker.length).split('?')[0].split('#')[0],
      ).toLowerCase();
      if (refRel.includes('/')) {
        refererDir = refRel.slice(0, refRel.lastIndexOf('/') + 1);
      }
    }

    const buildCandidates = (rel: string): string[] => [
      rel,
      `${rel}.html`,
      `${rel}.htm`,
      `${rel}/index.html`,
      `${rel}/index.htm`,
    ];

    const candidates: string[] = [];
    if (!cleanRel) {
      candidates.push(session.entryHtmlPath, 'index.html', 'index.htm');
    } else {
      candidates.push(...buildCandidates(cleanRel));
      if (refererDir) candidates.push(...buildCandidates(`${refererDir}${cleanRel}`));
      if (entryDir) candidates.push(...buildCandidates(`${entryDir}${cleanRel}`));
    }

    let matched: { buffer: Buffer; contentType: string } | undefined;
    for (const candidate of candidates) {
      const hit = session.files.get(candidate);
      if (hit) {
        matched = hit;
        break;
      }
    }

    // Suffix fallback across nested workspace folders (e.g. Frontend/about.html)
    if (!matched && cleanRel) {
      const suffixCandidates = buildCandidates(cleanRel);
      for (const suffix of suffixCandidates) {
        const dotSlashSuffix = `/${suffix}`;
        for (const [fileKey, fileVal] of session.files.entries()) {
          if (fileKey === suffix || fileKey.endsWith(dotSlashSuffix)) {
            matched = fileVal;
            break;
          }
        }
        if (matched) break;
      }
    }

    if (!matched) {
      res.status(404).type('text/plain').send('File not found in local workspace.');
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (matched.contentType.startsWith('text/html')) {
      res.setHeader(
        'Content-Security-Policy',
        'sandbox allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox',
      );
      const bridgeScript =
        '<script>(function(){if(!window.parent||window.parent===window)return;var s=function(l,a){try{var m=[].slice.call(a).map(function(x){if(typeof x==="string")return x;try{return JSON.stringify(x)}catch(e){return String(x)}}).join(" ");window.parent.postMessage({type:"draftline-preview-console",level:l,message:m},"*")}catch(e){}};["log","info","warn","error"].forEach(function(l){var o=console[l];if(typeof o==="function")console[l]=function(){s(l,arguments);return o.apply(console,arguments)}});window.addEventListener("error",function(ev){s("error",[ev.message||(ev.error&&ev.error.message)||"Runtime error"])});window.addEventListener("unhandledrejection",function(ev){s("error",[ev.reason&&ev.reason.message?ev.reason.message:String(ev.reason)])})})();</script>';
      let htmlStr = matched.buffer
        .toString('utf8')
        .replace(
          /(\b(?:href|src|action|poster)\s*=\s*["'])\/(?!\/|local-preview\/)([^"']*)(["'])/gi,
          `$1/local-preview/${token}/$2$3`,
        );
      if (/<head\b[^>]*>/i.test(htmlStr)) {
        htmlStr = htmlStr.replace(/<head\b[^>]*>/i, (m) => `${m}\n${bridgeScript}`);
      } else {
        htmlStr = `${bridgeScript}\n${htmlStr}`;
      }
      res.type(matched.contentType).send(htmlStr);
      return;
    }
    res.type(matched.contentType).send(matched.buffer);
  };

  app.get('/local-preview/:token', serveLocalPreviewAsset);
  app.get('/local-preview/:token/*', serveLocalPreviewAsset);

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
      });

      const thirtyDaysSec = 60 * 60 * 24 * 30;
      setSessionCookie(res, encrypted, thirtyDaysSec);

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

  // 3c. Connect GitHub via Personal Access Token (works immediately without OAuth App setup)
  app.post('/api/github/token', async (req, res) => {
    if (!validateMutationOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const token = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
    if (!token || token.length < 16 || token.length > 512) {
      res.status(400).json({ error: 'Enter a valid GitHub Personal Access Token.' });
      return;
    }

    try {
      const userRes = await githubFetch('/user', token);
      if (!userRes.ok) {
        res.status(401).json({
          error:
            userRes.status === 401
              ? 'GitHub rejected that Personal Access Token. Check that it has not expired.'
              : 'Unable to verify GitHub Personal Access Token.',
        });
        return;
      }

      const rawScopes = userRes.headers.get('x-oauth-scopes');
      if (rawScopes !== null) {
        const scopes = rawScopes
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        if (!scopes.includes('repo') && !scopes.includes('public_repo')) {
          res.status(400).json({
            error:
              "Your GitHub token is missing the 'repo' scope. Create a classic token with 'repo' checked so Lostatom can create and push repositories.",
          });
          return;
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
      });

      const thirtyDaysSec = 60 * 60 * 24 * 30;
      setSessionCookie(res, encrypted, thirtyDaysSec);
      res.json({ connected: true, user: userSummary });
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
      );
      res.json(imported);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to import repository.',
      });
    }
  });

  // 7. Push project files (original or modified Workbench build) to a GitHub repository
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
      // Check if repo exists under user's account; if not, create it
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
          const msg = errBody.message || 'Could not create GitHub repository.';
          if (createRes.status === 404 || createRes.status === 403 || /not found|resource not accessible/i.test(msg)) {
            throw new Error(
              "GitHub denied repository creation. Reconnect GitHub with a Classic Personal Access Token that has the 'repo' scope (or create the repo on GitHub first).",
            );
          }
          throw new Error(msg);
        }
        const created = (await createRes.json()) as { html_url: string };
        targetRepoUrl = created.html_url;
        // Brief wait for GitHub auto_init commit propagation
        await new Promise((resolve) => setTimeout(resolve, 600));
      } else if (!checkRes.ok) {
        throw new Error('Unable to access target GitHub repository.');
      }

      // Prepare export index.html linking styles.css and script.js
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

      for (const file of filesToCommit) {
        const encodedPath = file.path.split('/').map(encodeURIComponent).join('/');
        const existingRes = await githubFetch(
          `/repos/${session.login}/${rawName}/contents/${encodedPath}`,
          session.accessToken,
        );
        let sha: string | undefined;
        if (existingRes.ok) {
          const existingJson = (await existingRes.json()) as { sha?: string };
          sha = existingJson.sha;
        }

        const putRes = await githubFetch(
          `/repos/${session.login}/${rawName}/contents/${encodedPath}`,
          session.accessToken,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: `Update ${file.path} from Lostatom`,
              content: Buffer.from(file.content, 'utf8').toString('base64'),
              ...(sha ? { sha } : {}),
            }),
          },
        );
        if (!putRes.ok) {
          const errBody = (await putRes.json().catch(() => ({}))) as { message?: string };
          throw new Error(errBody.message || `Failed to commit ${file.path}.`);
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
    const htmlCode = typeof req.body?.htmlCode === 'string' ? req.body.htmlCode.slice(0, 200000) : '';
    const cssCode = typeof req.body?.cssCode === 'string' ? req.body.cssCode.slice(0, 100000) : '';
    const jsCode = typeof req.body?.jsCode === 'string' ? req.body.jsCode.slice(0, 100000) : '';
    const rawFiles = Array.isArray(req.body?.files)
      ? (req.body.files as Array<{ path?: unknown; content?: unknown; encoding?: unknown }>)
          .filter(
            (f): f is { path: string; content: string; encoding?: unknown } =>
              typeof f?.path === 'string' && typeof f?.content === 'string',
          )
          .map((f) => {
            const encoding: 'utf-8' | 'base64' = f.encoding === 'base64' ? 'base64' : 'utf-8';
            const maxLen = encoding === 'base64' ? 4_000_000 : 1_500_000;
            return {
              path: f.path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''),
              content: f.content.slice(0, maxLen),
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
          if (createRes.status === 404 || createRes.status === 403 || /not found|resource not accessible/i.test(msg)) {
            throw new Error(
              "GitHub denied repository creation (token lacks repo permission). Update your connection using a Classic Personal Access Token with the 'repo' scope, or create the repository on GitHub first and choose 'Existing Repository'.",
            );
          }
          throw new Error(msg);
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

        const repoRes = await githubFetch(`/repos/${owner}/${repo}`, session.accessToken);
        if (!repoRes.ok) {
          throw new Error(
            repoRes.status === 404
              ? 'Repository not found or missing permissions.'
              : 'Unable to access the selected GitHub repository.',
          );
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
      let filesToSync: Array<{ path: string; content: string; encoding: 'utf-8' | 'base64' }> = [];

      if (rawFiles.length > 0) {
        filesToSync = rawFiles.map((f) => ({
          path: `${prefix}${f.path}`,
          content: f.content,
          encoding: f.encoding,
        }));
      } else {
        // Link styles.css and script.js into index.html if needed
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

      // Try atomic Git Trees + Commit flow against targetBranch or defaultBranch
      // When a repository was just created with auto_init: true, retry briefly for GitHub's async initial commit.
      let branchExists = false;
      let baseCommitSha: string | null = null;
      const retryDelays = createdNewRepo ? [0, 400, 700] : [0];

      for (const delayMs of retryDelays) {
        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }

        const targetRefRes = await githubFetch(
          `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(targetBranch)}`,
          session.accessToken,
        );

        if (targetRefRes.ok) {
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

      let commitSha = '';
      let remainingFiles = filesToSync;
      let changedFilePaths: string[] = [];
      let alreadyUpToDate = false;

      // If the repository is completely empty (no commits yet), seed ONE bootstrap file via Contents API
      // so GitHub initializes the Git database, then push all remaining files in a single atomic tree commit.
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
          // auto_init may have finished just before PUT; re-read default branch ref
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
          if (putRes.status === 404 || putRes.status === 403 || /not found|resource not accessible/i.test(msg)) {
            throw new Error(
              `GitHub could not write "${bootstrapFile.path}" to ${owner}/${repo} (${msg}). Make sure your GitHub token has repository write permission ('repo' scope on classic PAT, or Contents: Read & write on fine-grained PAT).`,
            );
          }
          throw new Error(msg);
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
                const rawBuf =
                  file.encoding === 'base64'
                    ? Buffer.from(file.content, 'base64')
                    : Buffer.from(file.content, 'utf8');
                const localSha = crypto
                  .createHash('sha1')
                  .update(`blob ${rawBuf.length}\0`)
                  .update(rawBuf)
                  .digest('hex');
                return localSha !== remoteSha;
              });
            }
          }
        }

        if (filesToUpload.length > 0) {
          changedFilePaths.push(...filesToUpload.map((f) => f.path));

          type TreeEntry =
            | { path: string; mode: '100644'; type: 'blob'; sha: string }
            | { path: string; mode: '100644'; type: 'blob'; content: string };

          let inlineByteBudget = 750_000;
          const filesNeedingBlob: Array<{ index: number; file: (typeof filesToUpload)[number] }> = [];
          const treeEntries: Array<TreeEntry | null> = filesToUpload.map((file, index) => {
            const byteLen = Buffer.byteLength(file.content, 'utf8');
            if (file.encoding === 'base64' || byteLen > 65_536 || byteLen > inlineByteBudget) {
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

          const BLOB_CONCURRENCY = 8;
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
                  throw new Error(errBody.message || `Failed to upload ${file.path} to GitHub.`);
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
            throw new Error(errBody.message || 'Failed to build GitHub file tree.');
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
            throw new Error(errBody.message || 'Failed to create Git commit.');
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
              throw new Error(errBody.message || `Failed to update branch ${targetBranch}.`);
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
            throw new Error(errBody.message || `Failed to create branch ${targetBranch}.`);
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
        const existingPagesRes = await githubFetch(
          `/repos/${owner}/${repo}/pages`,
          session.accessToken,
          {},
          8000,
        ).catch(() => null);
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
      });
    } catch (err) {
      const isTimeout =
        err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
      res.status(isTimeout ? 504 : 400).json({
        error: isTimeout
          ? 'GitHub API request timed out while pushing. Please try again.'
          : err instanceof Error
            ? err.message
            : 'Unable to sync modifications to GitHub.',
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
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
