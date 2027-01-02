import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import { sanitizeWorkspaceRelPath } from './serverTerminal.ts';

export type RealPreviewPhase =
  | 'idle'
  | 'writing'
  | 'installing'
  | 'building'
  | 'starting'
  | 'ready'
  | 'error';

export type RealPreviewMode = 'auto' | 'build' | 'dev';

export interface RealPreviewFileInput {
  path: string;
  content?: string;
  isBinary?: boolean;
  dataUrl?: string;
}

export interface RealPreviewBuildStatus {
  token: string;
  phase: RealPreviewPhase;
  strategy: 'build' | 'dev';
  framework: string;
  message: string;
  logs: string[];
  error?: string;
  outputDir?: string;
  devPort?: number;
  updatedAt: number;
  startedAt: number;
  durationMs?: number;
}

interface RealPreviewWorkspace {
  token: string;
  rootDir: string;
  sourceHash: string;
  pkgJsonHash: string;
  status: RealPreviewBuildStatus;
  child: ChildProcess | null;
  devPort: number | null;
  outputDir: string | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  aborted: boolean;
}

const MAX_REAL_WORKSPACES = 4;
const MAX_ACTIVE_DEV_SERVERS = 2;
const REAL_IDLE_TTL_MS = 20 * 60 * 1000;
const INSTALL_TIMEOUT_MS = 180_000;
const BUILD_TIMEOUT_MS = 120_000;
const DEV_READY_TIMEOUT_MS = 90_000;
const MAX_LOG_LINES = 140;
const MAX_FILES = 400;
const MAX_TOTAL_SOURCE_BYTES = 80 * 1024 * 1024;
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.npm',
  '.cache',
  '.next',
  '.nuxt',
  '.astro',
  '.svelte-kit',
  'dist',
  '.output',
  '__macosx',
]);

const SHARED_NPM_CACHE_DIR = path.join(os.tmpdir(), 'draftline-real-npm-cache');
const realWorkspaces = new Map<string, RealPreviewWorkspace>();

function ensureDirSafe(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function buildSanitizedEnv(rootDir: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  ensureDirSafe(SHARED_NPM_CACHE_DIR);
  const tmpDir = path.join(rootDir, '.draftline-tmp');
  ensureDirSafe(tmpDir);
  return {
    PATH: process.env.PATH || '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    HOME: rootDir,
    TMPDIR: tmpDir,
    TEMP: tmpDir,
    TMP: tmpDir,
    LANG: 'C.UTF-8',
    CI: 'true',
    BROWSER: 'none',
    FORCE_COLOR: '0',
    NO_COLOR: '1',
    npm_config_cache: SHARED_NPM_CACHE_DIR,
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
    npm_config_loglevel: 'warn',
    ...extra,
  };
}

function killChildTree(child: ChildProcess | null): void {
  if (!child) return;
  try {
    if (child.pid) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // ignore
  }
  const timer = setTimeout(() => {
    try {
      if (child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      } else {
        child.kill('SIGKILL');
      }
    } catch {
      // ignore
    }
  }, 800);
  if (typeof timer.unref === 'function') timer.unref();
}

function destroyWorkspace(token: string): void {
  const ws = realWorkspaces.get(token);
  if (!ws) return;
  ws.aborted = true;
  if (ws.idleTimer) {
    clearTimeout(ws.idleTimer);
    ws.idleTimer = null;
  }
  killChildTree(ws.child);
  ws.child = null;
  ws.devPort = null;
  realWorkspaces.delete(token);
  try {
    fs.rmSync(ws.rootDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
}

function pruneRealWorkspaces(excludeToken?: string): void {
  const now = Date.now();
  for (const [tok, ws] of realWorkspaces.entries()) {
    if (tok === excludeToken) continue;
    if (now - ws.status.updatedAt > REAL_IDLE_TTL_MS) {
      destroyWorkspace(tok);
    }
  }
  while (realWorkspaces.size > MAX_REAL_WORKSPACES) {
    let oldestTok: string | null = null;
    let oldestTs = Infinity;
    for (const [tok, ws] of realWorkspaces.entries()) {
      if (tok === excludeToken) continue;
      if (ws.status.updatedAt < oldestTs) {
        oldestTs = ws.status.updatedAt;
        oldestTok = tok;
      }
    }
    if (!oldestTok) break;
    destroyWorkspace(oldestTok);
  }
}

function evictOldestDevServer(excludeToken: string): void {
  const active: RealPreviewWorkspace[] = [];
  for (const [tok, ws] of realWorkspaces.entries()) {
    if (tok === excludeToken) continue;
    if (ws.child && ws.devPort) active.push(ws);
  }
  if (active.length < MAX_ACTIVE_DEV_SERVERS) return;
  active.sort((a, b) => a.status.updatedAt - b.status.updatedAt);
  for (let i = 0; i <= active.length - MAX_ACTIVE_DEV_SERVERS; i++) {
    const victim = active[i];
    killChildTree(victim.child);
    victim.child = null;
    victim.devPort = null;
    if (victim.status.phase === 'ready' || victim.status.phase === 'starting') {
      victim.status.phase = 'idle';
      victim.status.message = 'Dev server paused to free memory. Click Reload to restart.';
      victim.status.devPort = undefined;
      victim.status.updatedAt = Date.now();
    }
  }
}

function appendLog(ws: RealPreviewWorkspace, chunk: string): void {
  const cleaned = chunk.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').replace(/\r/g, '\n');
  const lines = cleaned.split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line) continue;
    ws.status.logs.push(line.slice(0, 400));
    if (ws.status.logs.length > MAX_LOG_LINES) {
      ws.status.logs.splice(0, ws.status.logs.length - MAX_LOG_LINES);
    }
  }
  ws.status.updatedAt = Date.now();
}

function getFreeLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error('Could not allocate free port.')));
      }
    });
  });
}

function waitForPortOpen(port: number, timeoutMs: number, ws: RealPreviewWorkspace): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const attempt = () => {
      if (ws.aborted || !ws.child) {
        resolve(false);
        return;
      }
      if (Date.now() > deadline) {
        resolve(false);
        return;
      }
      const sock = net.connect({ host: '127.0.0.1', port });
      sock.once('connect', () => {
        sock.destroy();
        resolve(true);
      });
      sock.once('error', () => {
        sock.destroy();
        setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

function hashText(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 24);
}

function readPkgJson(rootDir: string): {
  raw: string;
  deps: Record<string, string>;
  scripts: Record<string, string>;
} {
  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(pkgPath)) return { raw: '', deps: {}, scripts: {} };
  try {
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const parsed = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      scripts?: Record<string, string>;
    };
    return {
      raw,
      deps: { ...(parsed.dependencies || {}), ...(parsed.devDependencies || {}) },
      scripts: parsed.scripts || {},
    };
  } catch {
    return { raw: '', deps: {}, scripts: {} };
  }
}

export function detectProjectFramework(files: Array<{ path: string; content?: string }>): {
  framework: string;
  hasCustomConfig: boolean;
  needsRealBuild: boolean;
  preferredStrategy: 'build' | 'dev';
} {
  const paths = new Set(files.map((f) => f.path.replace(/\\/g, '/').toLowerCase()));
  const pkgFile = files.find((f) => f.path.toLowerCase() === 'package.json');
  let deps: Record<string, string> = {};
  let scripts: Record<string, string> = {};
  if (pkgFile?.content) {
    try {
      const p = JSON.parse(pkgFile.content) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        scripts?: Record<string, string>;
      };
      deps = { ...(p.dependencies || {}), ...(p.devDependencies || {}) };
      scripts = p.scripts || {};
    } catch {
      // ignore
    }
  }

  const hasViteConfig =
    paths.has('vite.config.ts') ||
    paths.has('vite.config.js') ||
    paths.has('vite.config.mjs') ||
    paths.has('vite.config.mts');
  const hasNextConfig =
    paths.has('next.config.js') ||
    paths.has('next.config.mjs') ||
    paths.has('next.config.ts');
  const hasAstroConfig =
    paths.has('astro.config.mjs') ||
    paths.has('astro.config.ts') ||
    paths.has('astro.config.js');
  const hasNuxtConfig =
    paths.has('nuxt.config.ts') || paths.has('nuxt.config.js');
  const hasSvelteConfig =
    paths.has('svelte.config.js') || paths.has('svelte.config.ts');
  const hasWebpackConfig =
    paths.has('webpack.config.js') || paths.has('webpack.config.ts');

  if (deps.next || hasNextConfig) {
    const nextCfg = files.find((f) => /^next\.config\.(js|mjs|ts)$/i.test(f.path));
    const isStaticExport = Boolean(nextCfg?.content && /output\s*:\s*['"]export['"]/.test(nextCfg.content));
    return {
      framework: 'Next.js',
      hasCustomConfig: true,
      needsRealBuild: true,
      preferredStrategy: isStaticExport ? 'build' : 'dev',
    };
  }
  if (deps.nuxt || hasNuxtConfig) {
    return {
      framework: 'Nuxt',
      hasCustomConfig: true,
      needsRealBuild: true,
      preferredStrategy: 'dev',
    };
  }
  if (deps.astro || hasAstroConfig) {
    return {
      framework: 'Astro',
      hasCustomConfig: true,
      needsRealBuild: true,
      preferredStrategy: 'build',
    };
  }
  if (deps['@sveltejs/kit'] || hasSvelteConfig) {
    return {
      framework: 'SvelteKit',
      hasCustomConfig: true,
      needsRealBuild: true,
      preferredStrategy: 'dev',
    };
  }
  if (deps.vite || hasViteConfig) {
    const viteCfg = files.find((f) => /^vite\.config\.(ts|js|mjs|mts)$/i.test(f.path));
    const cfgTxt = viteCfg?.content || '';
    const hasCustomPlugin =
      /function\s+\w+\s*\(\s*\)\s*:\s*Plugin|load\s*\(|resolveId\s*\(|transform\s*\(|virtual:/.test(
        cfgTxt,
      );
    return {
      framework: 'Vite',
      hasCustomConfig: hasCustomPlugin,
      needsRealBuild: hasCustomPlugin,
      preferredStrategy: 'build',
    };
  }
  if (deps.webpack || hasWebpackConfig) {
    return {
      framework: 'Webpack',
      hasCustomConfig: true,
      needsRealBuild: true,
      preferredStrategy: 'build',
    };
  }
  if (deps['react-scripts']) {
    return {
      framework: 'Create React App',
      hasCustomConfig: false,
      needsRealBuild: false,
      preferredStrategy: 'build',
    };
  }
  if (scripts.build || scripts.dev) {
    return {
      framework: 'Node Web App',
      hasCustomConfig: false,
      needsRealBuild: false,
      preferredStrategy: scripts.build ? 'build' : 'dev',
    };
  }
  return {
    framework: 'Static Site',
    hasCustomConfig: false,
    needsRealBuild: false,
    preferredStrategy: 'build',
  };
}

function runProcess(
  ws: RealPreviewWorkspace,
  command: string,
  args: string[],
  timeoutMs: number,
  extraEnv?: Record<string, string>,
): Promise<{ exitCode: number; timedOut: boolean }> {
  return new Promise((resolve) => {
    if (ws.aborted) {
      resolve({ exitCode: 130, timedOut: false });
      return;
    }
    let finished = false;
    let timedOut = false;
    const child = spawn(command, args, {
      cwd: ws.rootDir,
      env: buildSanitizedEnv(ws.rootDir, extraEnv),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
      shell: false,
    });
    ws.child = child;

    const timer = setTimeout(() => {
      timedOut = true;
      killChildTree(child);
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      appendLog(ws, chunk.toString('utf8'));
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      appendLog(ws, chunk.toString('utf8'));
    });
    child.on('error', (err) => {
      appendLog(ws, err.message);
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (ws.child === child) ws.child = null;
      resolve({ exitCode: 1, timedOut });
    });
    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (ws.child === child) ws.child = null;
      resolve({ exitCode: typeof code === 'number' ? code : 1, timedOut });
    });
  });
}

function findStaticOutputDir(rootDir: string): string | null {
  const candidates = ['dist', 'build', 'out', '.output/public'];
  for (const rel of candidates) {
    const abs = path.join(rootDir, rel);
    const indexHtml = path.join(abs, 'index.html');
    if (fs.existsSync(indexHtml) && fs.statSync(indexHtml).isFile()) {
      return abs;
    }
  }
  return null;
}

function resetIdleTimer(ws: RealPreviewWorkspace): void {
  if (ws.idleTimer) clearTimeout(ws.idleTimer);
  ws.idleTimer = setTimeout(() => {
    destroyWorkspace(ws.token);
  }, REAL_IDLE_TTL_MS);
  if (typeof ws.idleTimer.unref === 'function') ws.idleTimer.unref();
}

export function getRealPreviewStatus(token: string): RealPreviewBuildStatus | null {
  const ws = realWorkspaces.get(token);
  if (!ws) return null;
  ws.status.updatedAt = Date.now();
  resetIdleTimer(ws);
  return { ...ws.status, logs: [...ws.status.logs] };
}

export function getRealPreviewWorkspaceInfo(token: string): {
  outputDir: string | null;
  devPort: number | null;
  phase: RealPreviewPhase;
  status: RealPreviewBuildStatus;
} | null {
  const ws = realWorkspaces.get(token);
  if (!ws) return null;
  ws.status.updatedAt = Date.now();
  resetIdleTimer(ws);
  return {
    outputDir: ws.outputDir,
    devPort: ws.devPort,
    phase: ws.status.phase,
    status: { ...ws.status, logs: [...ws.status.logs] },
  };
}

export function stopRealPreview(token: string): boolean {
  if (!realWorkspaces.has(token)) return false;
  destroyWorkspace(token);
  return true;
}

export function resolveRealStaticFile(
  token: string,
  relPath: string,
): { filePath: string; contentType: string } | null {
  const ws = realWorkspaces.get(token);
  if (!ws || !ws.outputDir) return null;
  const baseDir = path.resolve(ws.outputDir);
  if (!fs.existsSync(baseDir)) return null;

  const cleaned = sanitizeWorkspaceRelPath(relPath || '') || 'index.html';
  const tryResolve = (candidateRel: string): string | null => {
    const abs = path.resolve(baseDir, candidateRel);
    if (abs !== baseDir && !abs.startsWith(baseDir + path.sep)) return null;
    if (!fs.existsSync(abs)) return null;
    try {
      const lstat = fs.lstatSync(abs);
      if (lstat.isSymbolicLink() || !lstat.isFile()) return null;
      const realAbs = fs.realpathSync(abs);
      if (!realAbs.startsWith(fs.realpathSync(baseDir) + path.sep)) return null;
      return realAbs;
    } catch {
      return null;
    }
  };

  let hit = tryResolve(cleaned);
  if (!hit && !path.extname(cleaned)) {
    hit = tryResolve(path.join(cleaned, 'index.html'));
  }
  if (!hit && !path.extname(cleaned)) {
    hit = tryResolve('index.html');
  }
  if (!hit) return null;
  return { filePath: hit, contentType: inferMimeType(hit) };
}

function inferMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.cjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.eot': 'application/vnd.ms-fontobject',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.wasm': 'application/wasm',
    '.xml': 'application/xml; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
  };
  return map[ext] || 'application/octet-stream';
}

export function proxyToRealDevServer(
  token: string,
  subPath: string,
  req: http.IncomingMessage & { originalUrl?: string; url?: string },
  res: http.ServerResponse,
): boolean {
  const ws = realWorkspaces.get(token);
  if (!ws || !ws.devPort) return false;
  ws.status.updatedAt = Date.now();
  resetIdleTimer(ws);

  const port = ws.devPort;
  const queryIdx = (req.url || '').indexOf('?');
  const search = queryIdx >= 0 ? (req.url || '').slice(queryIdx) : '';
  const targetPath = `/${subPath.replace(/^\/+/, '')}${search}`;

  const proxyHeaders: Record<string, string | string[] | undefined> = { ...req.headers };
  proxyHeaders.host = `127.0.0.1:${port}`;
  delete proxyHeaders.origin;
  delete proxyHeaders.referer;
  delete proxyHeaders['accept-encoding'];

  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port,
      path: targetPath,
      method: req.method || 'GET',
      headers: proxyHeaders,
      timeout: 30_000,
    },
    (proxyRes) => {
      const ct = String(proxyRes.headers['content-type'] || '');
      const status = proxyRes.statusCode || 502;
      const outHeaders: Record<string, string | string[] | undefined> = { ...proxyRes.headers };
      delete outHeaders['x-frame-options'];
      delete outHeaders['content-security-policy'];
      delete outHeaders['content-length'];
      if (typeof outHeaders.location === 'string' && outHeaders.location.startsWith('/')) {
        if (!outHeaders.location.startsWith(`/local-preview/${token}/`)) {
          outHeaders.location = `/local-preview/${token}${outHeaders.location}`;
        }
      }
      if (ct.startsWith('text/html')) {
        const chunks: Buffer[] = [];
        proxyRes.on('data', (c: Buffer) => chunks.push(c));
        proxyRes.on('end', () => {
          const prefix = `/local-preview/${token}/`;
          let html = Buffer.concat(chunks)
            .toString('utf8')
            .replace(/<base\b[^>]*>/gi, '')
            .replace(
              /(\b(?:href|src|action|poster|data-src)\s*=\s*["'])\/(?!\/|local-preview\/)([^"']*)(["'])/gi,
              `$1${prefix}$2$3`,
            );
          const outHtmlHeaders: Record<string, string | string[] | undefined> = {
            ...outHeaders,
            'cache-control': 'no-store',
          };
          delete outHtmlHeaders['transfer-encoding'];
          res.writeHead(status, outHtmlHeaders);
          res.end(html);
        });
        return;
      }
      res.writeHead(status, outHeaders);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`Real dev server proxy error: ${err.message}`);
    }
  });
  req.pipe(proxyReq);
  return true;
}

export function startRealPreviewBuild(params: {
  token?: string;
  files: RealPreviewFileInput[];
  mode?: RealPreviewMode;
}): RealPreviewBuildStatus {
  const token =
    typeof params.token === 'string' && /^[a-f0-9]{24}$/.test(params.token)
      ? params.token
      : crypto.randomBytes(12).toString('hex');

  const safeFiles = params.files.slice(0, MAX_FILES);
  const detection = detectProjectFramework(safeFiles);
  const strategy: 'build' | 'dev' =
    params.mode === 'build'
      ? 'build'
      : params.mode === 'dev'
        ? 'dev'
        : detection.preferredStrategy;

  const sourceHashObj = crypto.createHash('sha256');
  sourceHashObj.update(strategy);
  sourceHashObj.update('\0');
  const sortedForHash = [...safeFiles].sort((a, b) => a.path.localeCompare(b.path));
  let pkgJsonHash = '';
  for (const f of sortedForHash) {
    const rel = sanitizeWorkspaceRelPath(f.path);
    if (!rel) continue;
    const top = rel.split('/')[0];
    if (SKIP_DIRS.has(top)) continue;
    sourceHashObj.update(rel);
    sourceHashObj.update('\0');
    if (f.isBinary && f.dataUrl) {
      sourceHashObj.update(String(f.dataUrl.length));
      sourceHashObj.update(f.dataUrl.slice(0, 64));
    } else {
      sourceHashObj.update(f.content || '');
    }
    sourceHashObj.update('\n');
    if (rel.toLowerCase() === 'package.json') {
      pkgJsonHash = hashText(f.content || '');
    }
  }
  const sourceHash = sourceHashObj.digest('hex').slice(0, 24);

  const existing = realWorkspaces.get(token);
  if (
    existing &&
    !existing.aborted &&
    existing.sourceHash === sourceHash &&
    (existing.status.phase === 'ready' ||
      existing.status.phase === 'installing' ||
      existing.status.phase === 'building' ||
      existing.status.phase === 'starting')
  ) {
    existing.status.updatedAt = Date.now();
    resetIdleTimer(existing);
    return { ...existing.status, logs: [...existing.status.logs] };
  }

  let rootDir: string;
  let needsInstall = true;
  if (existing && fs.existsSync(existing.rootDir)) {
    killChildTree(existing.child);
    existing.child = null;
    existing.devPort = null;
    existing.aborted = true;
    rootDir = existing.rootDir;
    needsInstall =
      existing.pkgJsonHash !== pkgJsonHash ||
      !fs.existsSync(path.join(rootDir, 'node_modules'));
  } else {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'draftline-real-'));
  }

  const ws: RealPreviewWorkspace = {
    token,
    rootDir,
    sourceHash,
    pkgJsonHash,
    child: null,
    devPort: null,
    outputDir: null,
    idleTimer: null,
    aborted: false,
    status: {
      token,
      phase: 'writing',
      strategy,
      framework: detection.framework,
      message: `Preparing ${detection.framework} workspace...`,
      logs: [],
      startedAt: Date.now(),
      updatedAt: Date.now(),
    },
  };
  realWorkspaces.set(token, ws);
  pruneRealWorkspaces(token);
  resetIdleTimer(ws);

  void (async () => {
    try {
      let totalBytes = 0;
      const keepFiles = new Set<string>();
      for (const f of safeFiles) {
        if (ws.aborted) return;
        const rel = sanitizeWorkspaceRelPath(f.path);
        if (!rel) continue;
        const top = rel.split('/')[0];
        if (SKIP_DIRS.has(top)) continue;
        const abs = path.resolve(rootDir, rel);
        if (!abs.startsWith(rootDir + path.sep)) continue;
        ensureDirSafe(path.dirname(abs));
        if (f.isBinary && typeof f.dataUrl === 'string' && f.dataUrl.includes(';base64,')) {
          const b64 = f.dataUrl.split(';base64,')[1] || '';
          const buf = Buffer.from(b64, 'base64');
          totalBytes += buf.byteLength;
          if (totalBytes > MAX_TOTAL_SOURCE_BYTES) break;
          fs.writeFileSync(abs, buf);
        } else if (!f.isBinary) {
          const buf = Buffer.from(f.content || '', 'utf8');
          totalBytes += buf.byteLength;
          if (totalBytes > MAX_TOTAL_SOURCE_BYTES) break;
          fs.writeFileSync(abs, buf);
        }
        keepFiles.add(rel);
      }

      const pkg = readPkgJson(rootDir);
      if (!pkg.raw) {
        ws.status.phase = 'error';
        ws.status.error = 'No package.json found. Use Instant Preview for static HTML/CSS/JS sites.';
        ws.status.message = 'Missing package.json';
        ws.status.updatedAt = Date.now();
        return;
      }

      if (needsInstall) {
        ws.status.phase = 'installing';
        ws.status.message = 'Installing packages with npm...';
        appendLog(ws, '$ npm install --no-audit --no-fund --prefer-offline --ignore-scripts --legacy-peer-deps');
        const installRes = await runProcess(
          ws,
          'npm',
          [
            'install',
            '--no-audit',
            '--no-fund',
            '--prefer-offline',
            '--ignore-scripts',
            '--legacy-peer-deps',
          ],
          INSTALL_TIMEOUT_MS,
        );
        if (ws.aborted) return;
        if (installRes.exitCode !== 0) {
          ws.status.phase = 'error';
          ws.status.error = installRes.timedOut
            ? 'npm install timed out after 3 minutes.'
            : `npm install failed (exit code ${installRes.exitCode}).`;
          ws.status.message = 'Package install failed';
          ws.status.updatedAt = Date.now();
          return;
        }
      } else {
        appendLog(ws, 'Reusing existing node_modules (package.json unchanged).');
      }

      const basePrefix = `/local-preview/${token}/`;
      const viteBin = path.join(rootDir, 'node_modules', '.bin', 'vite');
      const astroBin = path.join(rootDir, 'node_modules', '.bin', 'astro');
      const nextBin = path.join(rootDir, 'node_modules', '.bin', 'next');

      if (strategy === 'build') {
        ws.status.phase = 'building';
        ws.status.message = `Building ${detection.framework} for real preview...`;

        let buildRes: { exitCode: number; timedOut: boolean };
        if (detection.framework === 'Vite' && fs.existsSync(viteBin)) {
          appendLog(ws, `$ vite build --base=${basePrefix}`);
          buildRes = await runProcess(
            ws,
            viteBin,
            ['build', `--base=${basePrefix}`],
            BUILD_TIMEOUT_MS,
          );
        } else if (detection.framework === 'Astro' && fs.existsSync(astroBin)) {
          appendLog(ws, `$ astro build --base=${basePrefix}`);
          buildRes = await runProcess(
            ws,
            astroBin,
            ['build', `--base=${basePrefix}`],
            BUILD_TIMEOUT_MS,
          );
        } else if (pkg.scripts.build) {
          appendLog(ws, '$ npm run build');
          buildRes = await runProcess(
            ws,
            'npm',
            ['run', 'build'],
            BUILD_TIMEOUT_MS,
            { PUBLIC_URL: basePrefix, VITE_BASE: basePrefix },
          );
        } else {
          buildRes = { exitCode: 1, timedOut: false };
          appendLog(ws, 'No build script found in package.json.');
        }

        if (ws.aborted) return;
        const outDir = findStaticOutputDir(rootDir);
        if (buildRes.exitCode === 0 && outDir) {
          ws.outputDir = outDir;
          ws.status.outputDir = path.relative(rootDir, outDir);
          ws.status.phase = 'ready';
          ws.status.durationMs = Date.now() - ws.status.startedAt;
          ws.status.message = `${detection.framework} built cleanly in ${(ws.status.durationMs / 1000).toFixed(1)}s`;
          ws.status.updatedAt = Date.now();
          return;
        }

        if (buildRes.exitCode !== 0) {
          ws.status.phase = 'error';
          ws.status.error = buildRes.timedOut
            ? 'Project build timed out after 2 minutes.'
            : `Project build failed (exit code ${buildRes.exitCode}). Check the build logs below.`;
          ws.status.message = 'Build failed';
          ws.status.updatedAt = Date.now();
          return;
        }

        ws.status.phase = 'error';
        ws.status.error =
          'Build succeeded, but no static index.html was found in dist/, build/, out/, or .output/public/. Try Dev Server mode for SSR apps.';
        ws.status.message = 'No static output found';
        ws.status.updatedAt = Date.now();
        return;
      }

      // Dev server strategy (for SSR/Next/Nuxt/SvelteKit or explicit dev mode)
      evictOldestDevServer(token);
      const port = await getFreeLoopbackPort();
      if (ws.aborted) return;

      ws.status.phase = 'starting';
      ws.status.message = `Starting real ${detection.framework} dev server...`;
      let devCmd = 'npm';
      let devArgs: string[] = ['run', 'dev', '--', '--port', String(port), '--host', '127.0.0.1'];

      if (detection.framework === 'Vite' && fs.existsSync(viteBin)) {
        devCmd = viteBin;
        devArgs = ['--port', String(port), '--host', '127.0.0.1', '--strictPort', `--base=${basePrefix}`];
      } else if (detection.framework === 'Next.js' && fs.existsSync(nextBin)) {
        devCmd = nextBin;
        devArgs = ['dev', '-H', '127.0.0.1', '-p', String(port)];
      } else if (detection.framework === 'Astro' && fs.existsSync(astroBin)) {
        devCmd = astroBin;
        devArgs = ['dev', '--host', '127.0.0.1', '--port', String(port)];
      } else if (!pkg.scripts.dev && pkg.scripts.start) {
        devArgs = ['run', 'start'];
      }

      appendLog(ws, `$ ${path.basename(devCmd)} ${devArgs.join(' ')}`);
      const child = spawn(devCmd, devArgs, {
        cwd: ws.rootDir,
        env: buildSanitizedEnv(ws.rootDir, { PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'development' }),
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: true,
        shell: false,
      });
      ws.child = child;
      child.stdout?.on('data', (chunk: Buffer) => appendLog(ws, chunk.toString('utf8')));
      child.stderr?.on('data', (chunk: Buffer) => appendLog(ws, chunk.toString('utf8')));
      child.on('close', (code) => {
        if (ws.child === child) {
          ws.child = null;
          ws.devPort = null;
        }
        if (!ws.aborted && ws.status.phase !== 'error') {
          ws.status.phase = 'error';
          ws.status.error = `Dev server exited unexpectedly (code ${code ?? 1}).`;
          ws.status.message = 'Dev server stopped';
          ws.status.updatedAt = Date.now();
        }
      });

      const ready = await waitForPortOpen(port, DEV_READY_TIMEOUT_MS, ws);
      if (ws.aborted) return;
      if (!ready) {
        killChildTree(ws.child);
        ws.child = null;
        ws.status.phase = 'error';
        ws.status.error = `Dev server did not open port ${port} within ${DEV_READY_TIMEOUT_MS / 1000}s.`;
        ws.status.message = 'Dev server failed to start';
        ws.status.updatedAt = Date.now();
        return;
      }

      ws.devPort = port;
      ws.status.devPort = port;
      ws.status.phase = 'ready';
      ws.status.durationMs = Date.now() - ws.status.startedAt;
      ws.status.message = `${detection.framework} dev server live (${(ws.status.durationMs / 1000).toFixed(1)}s)`;
      ws.status.updatedAt = Date.now();
    } catch (err) {
      if (ws.aborted) return;
      ws.status.phase = 'error';
      ws.status.error = err instanceof Error ? err.message : 'Real build failed unexpectedly.';
      ws.status.message = 'Real build error';
      ws.status.updatedAt = Date.now();
    }
  })();

  return { ...ws.status, logs: [...ws.status.logs] };
}
