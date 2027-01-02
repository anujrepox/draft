import { WorkspaceFile } from '../types';
import { getBrowserEsbuild } from './clientPreviewBundler';
import { sanitizeVirtualPath, type VirtualEsbuildBuild } from './virtualPreviewBundler';
import { getSharedPyodide } from './pyodideLoader';
import {
  getActiveVisionController,
  isVisionPythonScript,
  runVisionPythonSession,
  type VisionRuntimeSessionHooks,
} from './visionPythonRuntime';

let registeredVisionHooks: VisionRuntimeSessionHooks | null = null;

export function registerVisionRuntimeHooks(hooks: VisionRuntimeSessionHooks | null): void {
  registeredVisionHooks = hooks;
}

export interface LocalServeResponse {
  token: string;
  previewUrl: string;
  fileCount: number;
  entryHtmlPath: string;
  missingBinaryPaths?: string[];
  buildError?: string;
}

export class LocalServerUnavailableError extends Error {
  constructor(message = 'Local Node.js file server is unavailable on this host.') {
    super(message);
    this.name = 'LocalServerUnavailableError';
  }
}

const LOCAL_SERVER_REQUIRED_ASSET_RE =
  /\.(?:wasm|glb|gltf|mp4|webm|mov|mp3|wav|ogg|m4a|pdf)$/i;

let localServerHostUnavailable = false;

export function isLocalServerHostUnavailable(): boolean {
  return localServerHostUnavailable;
}

export function shouldAutoStartLocalServerForFiles(files: WorkspaceFile[]): boolean {
  if (localServerHostUnavailable || files.length === 0) return false;
  return true;
}

export function shouldPreferLocalServerForLargeAssets(files: WorkspaceFile[]): boolean {
  return files.some((f) => {
    if (!f.isBinary) return false;
    if (LOCAL_SERVER_REQUIRED_ASSET_RE.test(f.path)) return true;
    return Boolean(f.dataUrl && f.dataUrl.length > 128 * 1024);
  });
}

export type ExecutableLanguage = 'node' | 'typescript' | 'python' | 'c' | 'cpp' | 'java';

export interface LocalExecuteResponse {
  ok: boolean;
  language?: ExecutableLanguage;
  compileFailed?: boolean;
  compileMs?: number;
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  durationMs: number;
  entryPath: string;
}

export type RunStreamEvent =
  | {
      type: 'session';
      sessionId: string;
      language: ExecutableLanguage;
      compiling?: boolean;
    }
  | {
      type: 'status';
      phase: 'compiling' | 'running';
      compileMs?: number;
    }
  | {
      type: 'stdout' | 'stderr' | 'warn' | 'error';
      text: string;
    }
  | {
      type: 'exit';
      ok: boolean;
      compileFailed?: boolean;
      compileMs?: number;
      exitCode: number | null;
      timedOut?: boolean;
      durationMs: number;
    };

export function detectExecutableLanguage(filePath: string): {
  language: ExecutableLanguage;
  label: string;
  command: string;
} | null {
  if (/\.d\.ts$/i.test(filePath)) return null;
  if (/\.(js|mjs|cjs)$/i.test(filePath)) {
    return { language: 'node', label: 'Node.js', command: 'node' };
  }
  if (/\.ts$/i.test(filePath)) {
    return { language: 'typescript', label: 'TypeScript', command: 'tsx' };
  }
  if (/\.pyw?$/i.test(filePath)) {
    return { language: 'python', label: 'Python', command: 'python3' };
  }
  if (/\.c$/i.test(filePath)) {
    return { language: 'c', label: 'C', command: 'gcc' };
  }
  if (/\.(cpp|cc|cxx|c\+\+)$/i.test(filePath)) {
    return { language: 'cpp', label: 'C++', command: 'g++' };
  }
  if (/\.java$/i.test(filePath)) {
    return { language: 'java', label: 'Java', command: 'javac' };
  }
  return null;
}

const activeBrowserWorkers = new Map<string, () => void>();

async function runBrowserFallbackSession(params: {
  files: WorkspaceFile[];
  entryPath: string;
  initialStdin?: string;
  signal?: AbortSignal;
  onEvent: (event: RunStreamEvent) => void;
}): Promise<void> {
  const langInfo = detectExecutableLanguage(params.entryPath);
  const startMs = Date.now();
  const sessionId = `browser-${Math.random().toString(36).slice(2, 10)}`;

  if (!langInfo) {
    params.onEvent({
      type: 'error',
      text: 'Unsupported file extension for execution.',
    });
    params.onEvent({
      type: 'exit',
      ok: false,
      exitCode: 1,
      durationMs: Date.now() - startMs,
    });
    return;
  }

  params.onEvent({
    type: 'session',
    sessionId,
    language: langInfo.language,
    compiling: langInfo.language === 'typescript',
  });

  if (langInfo.language === 'c' || langInfo.language === 'cpp' || langInfo.language === 'java') {
    params.onEvent({
      type: 'stderr',
      text: `${langInfo.label} requires the Node.js backend server (server.ts) and cannot compile on static-only hosting (such as Cloudflare Pages). JavaScript, TypeScript, and Python can run directly in the browser.`,
    });
    params.onEvent({
      type: 'exit',
      ok: false,
      compileFailed: true,
      exitCode: 1,
      durationMs: Date.now() - startMs,
    });
    return;
  }

  if (langInfo.language === 'python') {
    if (isVisionPythonScript(params.files, params.entryPath)) {
      const hooks =
        registeredVisionHooks ?? {
          onFrame: () => {},
          onDestroyWindow: () => {},
        };
      await runVisionPythonSession({
        files: params.files,
        entryPath: params.entryPath,
        initialStdin: params.initialStdin,
        signal: params.signal,
        onEvent: params.onEvent,
        visionHooks: hooks,
      });
      return;
    }
    try {
      const pyodide = await getSharedPyodide((msg) =>
        params.onEvent({ type: 'warn', text: `${msg}\n` }),
      );
      if (params.signal?.aborted) return;

      const textFiles = params.files.filter((f) => !f.isBinary);
      const rootDir = '/workspace_run';
      for (const f of textFiles) {
        const clean = sanitizeVirtualPath(f.path);
        if (!clean) continue;
        const full = `${rootDir}/${clean}`;
        const slashIdx = full.lastIndexOf('/');
        if (slashIdx > 0) {
          pyodide.FS.mkdirTree(full.slice(0, slashIdx));
        }
        pyodide.FS.writeFile(full, f.content);
      }

      const cleanEntry = sanitizeVirtualPath(params.entryPath);
      const entryFull = `${rootDir}/${cleanEntry}`;
      const entryDir = entryFull.slice(0, entryFull.lastIndexOf('/')) || rootDir;

      let stdoutBuf = '';
      let stderrBuf = '';
      pyodide.setStdout({
        batched: (text: string) => {
          stdoutBuf += `${text}\n`;
        },
      });
      pyodide.setStderr({
        batched: (text: string) => {
          stderrBuf += `${text}\n`;
        },
      });

      params.onEvent({ type: 'status', phase: 'running' });
      pyodide.globals.set('__dl_stdin_text', params.initialStdin || '');
      pyodide.globals.set('__dl_entry_path', entryFull);
      pyodide.globals.set('__dl_entry_dir', entryDir);
      pyodide.globals.set('__dl_root_dir', rootDir);

      await pyodide.runPythonAsync(`
import io, os, runpy, sys
sys.stdin = io.StringIO(__dl_stdin_text)
for _p in (__dl_entry_dir, __dl_root_dir):
    if _p not in sys.path:
        sys.path.insert(0, _p)
os.chdir(__dl_entry_dir)
runpy.run_path(__dl_entry_path, run_name='__main__')
`);

      if (stdoutBuf) params.onEvent({ type: 'stdout', text: stdoutBuf });
      if (stderrBuf) params.onEvent({ type: 'stderr', text: stderrBuf });
      params.onEvent({
        type: 'exit',
        ok: true,
        exitCode: 0,
        durationMs: Date.now() - startMs,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const hint = /EOFError/i.test(msg)
        ? `${msg}\nTip: Pre-fill inputs in the terminal "stdin" box before clicking Run in static browser mode.`
        : msg;
      params.onEvent({ type: 'stderr', text: `${hint}\n` });
      params.onEvent({
        type: 'exit',
        ok: false,
        exitCode: 1,
        durationMs: Date.now() - startMs,
      });
    }
    return;
  }

  // Browser Web Worker execution for JS / TS on static-only hosts
  try {
    const esbuild = await getBrowserEsbuild();
    const fileMap = new Map<string, string>();
    for (const f of params.files) {
      if (f.isBinary) continue;
      const clean = sanitizeVirtualPath(f.path);
      if (clean) fileMap.set(clean, f.content);
    }
    const cleanEntry = sanitizeVirtualPath(params.entryPath);
    if (!fileMap.has(cleanEntry)) {
      throw new Error(`Entry file "${params.entryPath}" not found.`);
    }

    const compileStart = Date.now();
    const res = await esbuild.build({
      entryPoints: [cleanEntry],
      bundle: true,
      write: false,
      format: 'iife',
      platform: 'browser',
      target: ['es2022'],
      plugins: [
        {
          name: 'browser-runner-fs',
          setup(build: VirtualEsbuildBuild) {
            build.onResolve({ filter: /.*/ }, (args: { path: string; importer: string; kind: string }) => {
              if (!args.importer) {
                return { path: sanitizeVirtualPath(args.path), namespace: 'vfile' };
              }
              if (args.path.startsWith('.')) {
                const baseParts = args.importer.split('/').slice(0, -1);
                for (const seg of args.path.split('/')) {
                  if (!seg || seg === '.') continue;
                  if (seg === '..') baseParts.pop();
                  else baseParts.push(seg);
                }
                const candidate = baseParts.join('/');
                const candidates = [
                  candidate,
                  `${candidate}.ts`,
                  `${candidate}.js`,
                  `${candidate}.mjs`,
                  `${candidate}/index.ts`,
                  `${candidate}/index.js`,
                ];
                for (const c of candidates) {
                  if (fileMap.has(c)) return { path: c, namespace: 'vfile' };
                }
              }
              return { external: true };
            });
            build.onLoad({ filter: /.*/, namespace: 'vfile' }, (args: { path: string }) => {
              const code = fileMap.get(args.path) ?? '';
              const loader = /\.ts$/i.test(args.path) ? 'ts' : /\.json$/i.test(args.path) ? 'json' : 'js';
              return { contents: code, loader };
            });
          },
        },
      ],
    });
    const compileMs = Date.now() - compileStart;
    const bundledCode = res.outputFiles[0]?.text || '';
    params.onEvent({ type: 'status', phase: 'running', compileMs });

    const stdinLines = (params.initialStdin || '').split(/\r?\n/);
    const workerBootstrap = `
      const __stdinLines = ${JSON.stringify(stdinLines)};
      let __stdinIdx = 0;
      const __fmt = (args) => args.map((a) => {
        if (typeof a === 'string') return a;
        try { return JSON.stringify(a); } catch { return String(a); }
      }).join(' ');
      self.console = {
        log: (...a) => self.postMessage({ type: 'stdout', text: __fmt(a) + '\\n' }),
        info: (...a) => self.postMessage({ type: 'stdout', text: __fmt(a) + '\\n' }),
        warn: (...a) => self.postMessage({ type: 'warn', text: __fmt(a) + '\\n' }),
        error: (...a) => self.postMessage({ type: 'stderr', text: __fmt(a) + '\\n' }),
      };
      self.prompt = () => (__stdinIdx < __stdinLines.length ? __stdinLines[__stdinIdx++] : '');
      try {
        ${bundledCode}
        self.postMessage({ type: 'done', ok: true });
      } catch (err) {
        self.postMessage({ type: 'stderr', text: (err && err.stack ? err.stack : String(err)) + '\\n' });
        self.postMessage({ type: 'done', ok: false });
      }
    `;

    const blobUrl = URL.createObjectURL(new Blob([workerBootstrap], { type: 'text/javascript' }));
    await new Promise<void>((resolve) => {
      const worker = new Worker(blobUrl);
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        activeBrowserWorkers.delete(sessionId);
        try {
          worker.terminate();
        } catch {
          // ignore
        }
        URL.revokeObjectURL(blobUrl);
        params.onEvent({
          type: 'exit',
          ok,
          compileMs,
          exitCode: ok ? 0 : 1,
          durationMs: Date.now() - startMs,
        });
        resolve();
      };

      activeBrowserWorkers.set(sessionId, () => finish(false));
      params.signal?.addEventListener('abort', () => finish(false), { once: true });

      const timer = window.setTimeout(() => {
        params.onEvent({ type: 'warn', text: 'Execution timed out after 8s.\n' });
        finish(false);
      }, 8000);

      worker.onmessage = (ev: MessageEvent<{ type: string; text?: string; ok?: boolean }>) => {
        const msg = ev.data;
        if (msg.type === 'stdout' && msg.text) {
          params.onEvent({ type: 'stdout', text: msg.text });
        } else if (msg.type === 'stderr' && msg.text) {
          params.onEvent({ type: 'stderr', text: msg.text });
        } else if (msg.type === 'warn' && msg.text) {
          params.onEvent({ type: 'warn', text: msg.text });
        } else if (msg.type === 'done') {
          finish(Boolean(msg.ok));
        }
      };

      worker.onerror = (ev) => {
        params.onEvent({ type: 'stderr', text: `${ev.message || 'Worker error'}\n` });
        finish(false);
      };
    });
  } catch (err) {
    params.onEvent({
      type: 'stderr',
      text: `${err instanceof Error ? err.message : String(err)}\n`,
    });
    params.onEvent({
      type: 'exit',
      ok: false,
      compileFailed: langInfo.language === 'typescript',
      exitCode: 1,
      durationMs: Date.now() - startMs,
    });
  }
}

const INITIAL_INLINE_BINARY_THRESHOLD = 128_000;
const REPEAT_INLINE_BINARY_THRESHOLD = 2_048;
const CHUNK_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_CONCURRENT_ASSET_UPLOADS = 8;
const LOCAL_SERVE_TIMEOUT_MS = 30_000;
const CHUNK_UPLOAD_TIMEOUT_MS = 20_000;
const EARLY_READY_WAIT_MS = 40;

const WEB_RENDERABLE_BINARY_RE =
  /\.(png|jpe?g|gif|webp|svg|avif|ico|bmp|woff2?|ttf|otf|eot|mp4|webm|ogg|mov|mp3|wav|m4a|aac|flac|glb|gltf|bin|hdr|exr|wasm)$/i;

function computeFastSignature(raw: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const len = raw.length;
  if (len <= 16_384) {
    for (let i = 0; i < len; i++) {
      const c = raw.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= c + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
  } else {
    // Sample head, middle, tail, and evenly-spaced points so multi-MB assets hash in <0.05ms
    const mix = (start: number, end: number) => {
      for (let i = start; i < end; i++) {
        const c = raw.charCodeAt(i);
        h1 ^= c;
        h1 = Math.imul(h1, 0x01000193);
        h2 ^= c + i;
        h2 = Math.imul(h2, 0x85ebca6b);
      }
    };
    mix(0, 2048);
    const mid = Math.floor(len / 2);
    mix(mid - 1024, mid + 1024);
    mix(len - 2048, len);
    const step = Math.max(1, Math.floor(len / 256));
    for (let i = 0; i < len; i += step) {
      const c = raw.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= c + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
  }
  return `${len}:${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`;
}

function dataUrlToBlobSync(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return new Blob([dataUrl], { type: 'application/octet-stream' });
  }
  const meta = dataUrl.slice(5, commaIdx);
  const mime = meta.split(';')[0] || 'application/octet-stream';
  const payload = dataUrl.slice(commaIdx + 1);
  if (meta.includes(';base64')) {
    const cleanB64 = payload.replace(/\s+/g, '');
    const binary = atob(cleanB64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
  try {
    return new Blob([decodeURIComponent(payload)], { type: mime });
  } catch {
    return new Blob([payload], { type: mime });
  }
}

function createLinkedTimeoutSignal(
  parentSignal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void; timedOut: () => boolean } {
  const controller = new AbortController();
  let didTimeout = false;
  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);
  return {
    signal: controller.signal,
    timedOut: () => didTimeout,
    cleanup: () => {
      window.clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
}

export async function serveWorkspaceLocally(params: {
  files: WorkspaceFile[];
  entryPath?: string | null;
  token?: string | null;
  signal?: AbortSignal;
  knownSignatures?: Map<string, string>;
  onServerReady?: (res: LocalServeResponse) => void;
  onAssetsSynced?: () => void;
  retriedMissingText?: boolean;
}): Promise<LocalServeResponse> {
  const deferredFilesByKey = new Map<string, { file: WorkspaceFile; signature: string }>();
  const currentSignatures = new Map<string, string>();
  const inlineThreshold = params.token
    ? REPEAT_INLINE_BINARY_THRESHOLD
    : INITIAL_INLINE_BINARY_THRESHOLD;

  const filteredFiles = params.files.filter((f) => {
    const low = f.path.replace(/\\/g, '/').toLowerCase();
    return !(
      low.startsWith('node_modules/') ||
      low.includes('/node_modules/') ||
      low.startsWith('.git/') ||
      low.includes('/.git/') ||
      low.startsWith('__macosx/') ||
      low === '.ds_store' ||
      low.endsWith('/.ds_store')
    );
  });

  const payloadFiles = filteredFiles.map((f) => {
    const key = f.path.toLowerCase();
    if (f.isBinary) {
      if (f.dataUrl) {
        const sig = computeFastSignature(f.dataUrl);
        currentSignatures.set(key, sig);
        const isLargeBinary = (f.dataUrl.length || 0) > inlineThreshold;
        const alreadyKnown = Boolean(params.token && params.knownSignatures?.get(key) === sig);
        if (isLargeBinary || alreadyKnown) {
          deferredFilesByKey.set(key, { file: f, signature: sig });
          return {
            path: f.path,
            content: '',
            isBinary: true,
            deferredBinary: true,
            assetSignature: sig,
          };
        }
        return {
          path: f.path,
          content: '',
          isBinary: true,
          dataUrl: f.dataUrl,
          assetSignature: sig,
        };
      }
      return {
        path: f.path,
        content: '',
        isBinary: true,
      };
    }

    const sig = computeFastSignature(f.content);
    currentSignatures.set(key, sig);
    if (params.token && f.content.length > 256 && params.knownSignatures?.get(key) === sig) {
      return {
        path: f.path,
        content: '',
        isBinary: false,
        deferredText: true,
        assetSignature: sig,
      };
    }
    return {
      path: f.path,
      content: f.content,
      isBinary: false,
      assetSignature: sig,
    };
  });

  let res: Response;
  const serveReq = createLinkedTimeoutSignal(params.signal, LOCAL_SERVE_TIMEOUT_MS);
  try {
    res = await fetch('/api/local-run/serve', {
      method: 'POST',
      signal: serveReq.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify({
        token: params.token || undefined,
        entryPath: params.entryPath || undefined,
        files: payloadFiles,
      }),
    });
  } catch (err) {
    if (serveReq.timedOut()) {
      throw new Error('Local Node.js file server request timed out.');
    }
    if (params.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }
    localServerHostUnavailable = true;
    throw new LocalServerUnavailableError();
  } finally {
    serveReq.cleanup();
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
    localServerHostUnavailable = true;
    throw new LocalServerUnavailableError();
  }

  const data = (await res.json().catch(() => ({}))) as Partial<LocalServeResponse> & {
    error?: string;
    missingTextPaths?: string[];
  };
  if (!res.ok || !data.token || !data.previewUrl) {
    throw new Error(data.error || 'Failed to start local Node.js file server.');
  }

  // If server lost any deferred text files (e.g. after server restart), fall back to full sync once
  if (Array.isArray(data.missingTextPaths) && data.missingTextPaths.length > 0) {
    params.knownSignatures?.clear();
    if (params.retriedMissingText) {
      throw new Error('Local Node.js file server could not sync workspace files.');
    }
    return serveWorkspaceLocally({
      files: params.files,
      entryPath: params.entryPath,
      token: undefined,
      signal: params.signal,
      knownSignatures: params.knownSignatures,
      onServerReady: params.onServerReady,
      onAssetsSynced: params.onAssetsSynced,
      retriedMissingText: true,
    });
  }

  const missingPaths = Array.isArray(data.missingBinaryPaths) ? data.missingBinaryPaths : [];
  const webMissingPaths = missingPaths.filter((p) => WEB_RENDERABLE_BINARY_RE.test(p));
  const otherMissingPaths = missingPaths.filter((p) => !WEB_RENDERABLE_BINARY_RE.test(p));

  if (params.knownSignatures) {
    const missingSet = new Set(missingPaths.map((p) => p.toLowerCase()));
    params.knownSignatures.clear();
    for (const [k, v] of currentSignatures.entries()) {
      if (!missingSet.has(k)) {
        params.knownSignatures.set(k, v);
      }
    }
  }

  let notifiedReady = false;
  const emitReady = () => {
    if (notifiedReady || params.signal?.aborted) return;
    notifiedReady = true;
    params.onServerReady?.(data as LocalServeResponse);
  };

  if (webMissingPaths.length === 0) {
    emitReady();
  }

  const uploadBatch = async (pathsToUpload: string[], ignoreErrors: boolean) => {
    if (pathsToUpload.length === 0 || params.signal?.aborted) return;
    const uploadAsset = async (relPath: string) => {
      if (params.signal?.aborted) return;
      const key = relPath.toLowerCase();
      const entry = deferredFilesByKey.get(key);
      if (!entry?.file.dataUrl) return;
      const blob = dataUrlToBlobSync(entry.file.dataUrl);
      const totalChunks = Math.max(1, Math.ceil(blob.size / CHUNK_UPLOAD_BYTES));
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        if (params.signal?.aborted) return;
        const start = chunkIndex * CHUNK_UPLOAD_BYTES;
        const end = Math.min(blob.size, start + CHUNK_UPLOAD_BYTES);
        const sliceBuf = await blob.slice(start, end).arrayBuffer();
        const qs = new URLSearchParams({
          token: data.token!,
          path: entry.file.path,
          signature: entry.signature,
          chunkIndex: String(chunkIndex),
          totalChunks: String(totalChunks),
        });
        const chunkReq = createLinkedTimeoutSignal(params.signal, CHUNK_UPLOAD_TIMEOUT_MS);
        try {
          const chunkRes = await fetch(`/api/local-run/upload-chunk?${qs.toString()}`, {
            method: 'POST',
            signal: chunkReq.signal,
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-Requested-With': 'Draftline',
            },
            body: sliceBuf,
          });
          if (!chunkRes.ok) {
            const chunkErr = (await chunkRes.json().catch(() => ({}))) as { error?: string };
            throw new Error(chunkErr.error || `Failed to upload binary asset "${entry.file.path}".`);
          }
        } catch (err) {
          if (ignoreErrors) return;
          throw err;
        } finally {
          chunkReq.cleanup();
        }
      }
      params.knownSignatures?.set(key, entry.signature);
    };

    let nextIdx = 0;
    const workerCount = Math.min(MAX_CONCURRENT_ASSET_UPLOADS, pathsToUpload.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (nextIdx < pathsToUpload.length && !params.signal?.aborted) {
          const idx = nextIdx++;
          try {
            await uploadAsset(pathsToUpload[idx]);
          } catch (err) {
            if (!ignoreErrors) throw err;
          }
        }
      }),
    );
  };

  if (webMissingPaths.length > 0 && !params.signal?.aborted) {
    const earlyTimer = window.setTimeout(() => {
      emitReady();
    }, EARLY_READY_WAIT_MS);
    try {
      await uploadBatch(webMissingPaths, true);
    } finally {
      window.clearTimeout(earlyTimer);
    }
    const hadNotifiedEarly = notifiedReady;
    emitReady();
    if (hadNotifiedEarly && !params.signal?.aborted) {
      params.onAssetsSynced?.();
    }
  }

  if (otherMissingPaths.length > 0 && !params.signal?.aborted) {
    void uploadBatch(otherMissingPaths, true);
  }

  return data as LocalServeResponse;
}

export async function executeWorkspaceFile(params: {
  files: WorkspaceFile[];
  entryPath: string;
  stdin?: string;
  signal?: AbortSignal;
}): Promise<LocalExecuteResponse> {
  const res = await fetch('/api/local-run/execute', {
    method: 'POST',
    signal: params.signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({
      entryPath: params.entryPath,
      stdin: params.stdin || '',
      files: params.files
        .filter((f) => !f.isBinary)
        .map((f) => ({
          path: f.path,
          content: f.content,
          isBinary: false,
        })),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<LocalExecuteResponse> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to execute file on server.');
  }
  return data as LocalExecuteResponse;
}

export async function startInteractiveRunSession(params: {
  files: WorkspaceFile[];
  entryPath: string;
  initialStdin?: string;
  signal?: AbortSignal;
  onEvent: (event: RunStreamEvent) => void;
}): Promise<void> {
  if (isVisionPythonScript(params.files, params.entryPath)) {
    const hooks =
      registeredVisionHooks ?? {
        onFrame: () => {},
        onDestroyWindow: () => {},
      };
    await runVisionPythonSession({
      files: params.files,
      entryPath: params.entryPath,
      initialStdin: params.initialStdin,
      signal: params.signal,
      onEvent: params.onEvent,
      visionHooks: hooks,
    });
    return;
  }

  let res: Response;
  try {
    res = await fetch('/api/local-run/session/start', {
      method: 'POST',
      signal: params.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify({
        entryPath: params.entryPath,
        initialStdin: params.initialStdin || '',
        files: params.files
          .filter((f) => !f.isBinary)
          .map((f) => ({
            path: f.path,
            content: f.content,
            isBinary: false,
          })),
      }),
    });
  } catch (networkErr) {
    if (params.signal?.aborted) throw networkErr;
    await runBrowserFallbackSession(params);
    return;
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (
    res.status === 404 ||
    res.status === 405 ||
    (res.ok && !contentType.includes('ndjson'))
  ) {
    await runBrowserFallbackSession(params);
    return;
  }

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Failed to start interactive run session.');
  }

  if (!res.body) {
    throw new Error('Streaming output is unavailable in this browser.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        if (line) {
          try {
            params.onEvent(JSON.parse(line) as RunStreamEvent);
          } catch {
            // ignore malformed line
          }
        }
        newlineIdx = buffer.indexOf('\n');
      }
    }

    const tail = buffer.trim();
    if (tail) {
      try {
        params.onEvent(JSON.parse(tail) as RunStreamEvent);
      } catch {
        // ignore trailing partial data
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}

export async function sendInteractiveRunInput(
  sessionId: string,
  text: string,
): Promise<void> {
  if (sessionId.startsWith('vision-')) {
    if (text.length > 0) {
      getActiveVisionController()?.sendKey(text.charCodeAt(0));
    }
    return;
  }
  if (sessionId.startsWith('browser-')) {
    throw new Error('Live mid-run stdin is only available with the Node.js backend; use the pre-run "stdin" box on static hosting.');
  }

  const res = await fetch(`/api/local-run/session/${encodeURIComponent(sessionId)}/input`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({ text }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Failed to send input.');
  }
}

export async function sendInteractiveRunEof(sessionId: string): Promise<void> {
  if (sessionId.startsWith('browser-') || sessionId.startsWith('vision-')) return;

  const res = await fetch(`/api/local-run/session/${encodeURIComponent(sessionId)}/input`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({ eof: true }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Failed to send EOF.');
  }
}

export async function stopInteractiveRunSession(sessionId: string): Promise<void> {
  if (sessionId.startsWith('vision-')) {
    getActiveVisionController()?.stop();
    return;
  }
  if (sessionId.startsWith('browser-')) {
    activeBrowserWorkers.get(sessionId)?.();
    return;
  }

  await fetch(`/api/local-run/session/${encodeURIComponent(sessionId)}/stop`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
  }).catch(() => {});
}

export const executeWorkspaceNodeFile = executeWorkspaceFile;

export interface TerminalSyncPayload {
  updatedFiles: Array<{ path: string; content: string; isBinary: false }>;
  deletedPaths: string[];
  folders: string[];
}

export type TerminalCommandStreamEvent =
  | {
      type: 'session';
      sessionId: string;
      workspaceId: string;
      cwd: string;
    }
  | {
      type: 'cwd';
      cwd: string;
    }
  | {
      type: 'clear';
    }
  | ({
      type: 'sync';
    } & TerminalSyncPayload)
  | {
      type: 'stdout' | 'stderr' | 'warn' | 'error';
      text: string;
    }
  | {
      type: 'exit';
      ok: boolean;
      exitCode: number | null;
      durationMs: number;
    };

interface ClientParsedStep {
  args: string[];
  redirectOut?: { path: string; append: boolean };
  connectorAfter?: '&&' | '||' | ';';
}

function parseClientShellLine(input: string): { steps: ClientParsedStep[]; error?: string } {
  const tokens: Array<{ type: 'word' | 'op'; value: string }> = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    while (i < len && /\s/.test(input[i])) i++;
    if (i >= len) break;

    if (input.startsWith('&&', i) || input.startsWith('||', i) || input.startsWith('>>', i)) {
      tokens.push({ type: 'op', value: input.slice(i, i + 2) });
      i += 2;
      continue;
    }
    if (input[i] === ';' || input[i] === '>') {
      tokens.push({ type: 'op', value: input[i] });
      i += 1;
      continue;
    }
    if (input[i] === '|' || input[i] === '`' || input.startsWith('$(', i)) {
      return {
        steps: [],
        error: 'Shell pipes and subshells are not supported; chain commands with && or ; instead.',
      };
    }

    let word = '';
    while (i < len) {
      const ch = input[i];
      if (/\s/.test(ch)) break;
      if (
        input.startsWith('&&', i) ||
        input.startsWith('||', i) ||
        input.startsWith('>>', i) ||
        ch === ';' ||
        ch === '>'
      ) {
        break;
      }
      if (ch === '|' || ch === '`' || input.startsWith('$(', i)) {
        return {
          steps: [],
          error: 'Shell pipes and subshells are not supported; chain commands with && or ; instead.',
        };
      }
      if (ch === "'") {
        i++;
        while (i < len && input[i] !== "'") word += input[i++];
        if (i >= len) return { steps: [], error: 'Unterminated single quote.' };
        i++;
        continue;
      }
      if (ch === '"') {
        i++;
        while (i < len && input[i] !== '"') {
          if (input[i] === '\\' && i + 1 < len) i++;
          word += input[i++];
        }
        if (i >= len) return { steps: [], error: 'Unterminated double quote.' };
        i++;
        continue;
      }
      if (ch === '\\' && i + 1 < len) {
        i++;
        word += input[i++];
        continue;
      }
      word += ch;
      i++;
    }
    if (word.length > 0) {
      tokens.push({ type: 'word', value: word });
    }
  }

  const steps: ClientParsedStep[] = [];
  let currentArgs: string[] = [];
  let redirectOut: { path: string; append: boolean } | undefined;

  for (let t = 0; t < tokens.length; t++) {
    const tok = tokens[t];
    if (tok.type === 'word') {
      currentArgs.push(tok.value);
      continue;
    }
    if (tok.value === '>' || tok.value === '>>') {
      const nextTok = tokens[t + 1];
      if (!nextTok || nextTok.type !== 'word') {
        return { steps: [], error: `Expected filename after "${tok.value}".` };
      }
      redirectOut = { path: nextTok.value, append: tok.value === '>>' };
      t++;
      continue;
    }
    if (tok.value === '&&' || tok.value === '||' || tok.value === ';') {
      if (currentArgs.length === 0) {
        return { steps: [], error: `Unexpected "${tok.value}".` };
      }
      steps.push({ args: currentArgs, redirectOut, connectorAfter: tok.value });
      currentArgs = [];
      redirectOut = undefined;
    }
  }

  if (currentArgs.length > 0) {
    steps.push({ args: currentArgs, redirectOut });
  }

  return { steps };
}

function resolveVirtualShellPath(cwdRel: string, target: string): string | null {
  const trimmed = target.trim();
  if (!trimmed || trimmed.includes('\0')) return null;
  let parts: string[];
  if (trimmed === '~' || trimmed === '/') {
    return '';
  } else if (trimmed.startsWith('~/')) {
    parts = trimmed.slice(2).split('/');
  } else if (trimmed.startsWith('/')) {
    parts = trimmed.slice(1).split('/');
  } else {
    parts = [...(cwdRel ? cwdRel.split('/') : []), ...trimmed.split('/')];
  }
  const stack: string[] = [];
  for (const seg of parts) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (stack.length === 0) return null;
      stack.pop();
    } else {
      stack.push(seg);
    }
  }
  return stack.join('/');
}

async function runBrowserShellFallback(params: {
  workspaceId?: string | null;
  files: WorkspaceFile[];
  folders?: string[];
  command: string;
  cwd?: string;
  signal?: AbortSignal;
  onEvent: (event: TerminalCommandStreamEvent) => void;
}): Promise<void> {
  const startMs = Date.now();
  const sessionId = `browser-term-${Math.random().toString(36).slice(2, 10)}`;
  const workspaceId = params.workspaceId || `browser-ws-${Math.random().toString(36).slice(2, 10)}`;
  let cwdRel = (params.cwd || '~').replace(/^~\/?/, '').replace(/^\/+|\/+$/g, '');

  const formatCwd = (rel: string) => (rel ? `~/${rel}` : '~');

  params.onEvent({
    type: 'session',
    sessionId,
    workspaceId,
    cwd: formatCwd(cwdRel),
  });

  const parsed = parseClientShellLine(params.command.trim());
  if (parsed.error) {
    params.onEvent({ type: 'stderr', text: `${parsed.error}\n` });
    params.onEvent({ type: 'exit', ok: false, exitCode: 2, durationMs: Date.now() - startMs });
    return;
  }

  const fileMap = new Map<string, string>();
  const beforeMap = new Map<string, string>();
  const folderSet = new Set<string>(params.folders || []);

  for (const f of params.files) {
    if (f.isBinary) continue;
    const clean = sanitizeVirtualPath(f.path);
    if (!clean) continue;
    fileMap.set(clean, f.content);
    beforeMap.set(clean, f.content);
    const segs = clean.split('/').slice(0, -1);
    let acc = '';
    for (const s of segs) {
      acc = acc ? `${acc}/${s}` : s;
      folderSet.add(acc);
    }
  }

  const folderExists = (rel: string) => {
    if (!rel) return true;
    if (folderSet.has(rel)) return true;
    const prefix = `${rel}/`;
    for (const k of fileMap.keys()) {
      if (k.startsWith(prefix)) return true;
    }
    return false;
  };

  let lastExitCode = 0;

  for (let i = 0; i < parsed.steps.length; i++) {
    if (params.signal?.aborted) break;
    const step = parsed.steps[i];
    if (i > 0) {
      const prevConn = parsed.steps[i - 1].connectorAfter;
      if (prevConn === '&&' && lastExitCode !== 0) continue;
      if (prevConn === '||' && lastExitCode === 0) continue;
    }

    const [rawCmd, ...args] = step.args;
    const cmd = rawCmd.split('/').pop() || rawCmd;
    let redirBuf = '';
    const emit = (stream: 'stdout' | 'stderr', text: string) => {
      if (stream === 'stdout' && step.redirectOut) {
        redirBuf += text;
        return;
      }
      params.onEvent({ type: stream, text });
    };
    const commitRedir = () => {
      if (!step.redirectOut) return true;
      const target = resolveVirtualShellPath(cwdRel, step.redirectOut.path);
      if (!target) {
        params.onEvent({
          type: 'stderr',
          text: `Permission denied: "${step.redirectOut.path}" is outside workspace.\n`,
        });
        return false;
      }
      const prev = step.redirectOut.append ? fileMap.get(target) ?? '' : '';
      fileMap.set(target, prev + redirBuf);
      return true;
    };

    if (cmd === 'clear') {
      params.onEvent({ type: 'clear' });
      lastExitCode = 0;
      continue;
    }
    if (cmd === 'help') {
      emit(
        'stdout',
        [
          'Terminal Commands (Browser Mode):',
          '  Files:   ls [-la], cd <dir>, pwd, cat <file>, head/tail <file>, mkdir, touch, rm [-r], mv, cp, echo',
          '  Run:     node <file>, tsx <file>, python3 <file>',
          '  Note:    npm / vite / tsc / gcc require the full Node.js backend server.',
          '',
        ].join('\n'),
      );
      lastExitCode = commitRedir() ? 0 : 1;
      continue;
    }
    if (cmd === 'pwd') {
      emit('stdout', `${formatCwd(cwdRel)}\n`);
      lastExitCode = commitRedir() ? 0 : 1;
      continue;
    }
    if (cmd === 'echo') {
      emit('stdout', `${args.join(' ')}\n`);
      lastExitCode = commitRedir() ? 0 : 1;
      continue;
    }
    if (cmd === 'cd') {
      const target = args[0] || '~';
      const resolved = resolveVirtualShellPath(cwdRel, target);
      if (resolved === null || !folderExists(resolved)) {
        emit('stderr', `cd: no such directory: ${target}\n`);
        lastExitCode = 1;
        continue;
      }
      cwdRel = resolved;
      lastExitCode = 0;
      continue;
    }
    if (cmd === 'ls' || cmd === 'll' || cmd === 'dir') {
      const pathArg = args.find((a) => !a.startsWith('-')) || '.';
      const resolved = resolveVirtualShellPath(cwdRel, pathArg);
      if (resolved === null || (!folderExists(resolved) && !fileMap.has(resolved))) {
        emit('stderr', `ls: cannot access '${pathArg}': No such file or directory\n`);
        lastExitCode = 1;
        continue;
      }
      if (fileMap.has(resolved)) {
        emit('stdout', `${resolved.split('/').pop()}\n`);
        lastExitCode = commitRedir() ? 0 : 1;
        continue;
      }
      const prefix = resolved ? `${resolved}/` : '';
      const childDirs = new Set<string>();
      const childFiles: string[] = [];
      for (const f of folderSet) {
        if (!f.startsWith(prefix)) continue;
        const rest = f.slice(prefix.length);
        if (rest) childDirs.add(rest.split('/')[0]);
      }
      for (const k of fileMap.keys()) {
        if (!k.startsWith(prefix)) continue;
        const rest = k.slice(prefix.length);
        if (!rest.includes('/')) childFiles.push(rest);
        else childDirs.add(rest.split('/')[0]);
      }
      const entries = [
        ...Array.from(childDirs).sort().map((d) => `${d}/`),
        ...childFiles.sort(),
      ];
      emit('stdout', entries.length ? `${entries.join('  ')}\n` : '');
      lastExitCode = commitRedir() ? 0 : 1;
      continue;
    }
    if (cmd === 'cat' || cmd === 'head' || cmd === 'tail') {
      const targetArg = args.find((a) => !a.startsWith('-'));
      const resolved = targetArg ? resolveVirtualShellPath(cwdRel, targetArg) : null;
      if (!resolved || !fileMap.has(resolved)) {
        emit('stderr', `${cmd}: ${targetArg || ''}: No such file\n`);
        lastExitCode = 1;
        continue;
      }
      const text = fileMap.get(resolved) ?? '';
      if (cmd === 'cat') {
        emit('stdout', text.endsWith('\n') ? text : `${text}\n`);
      } else {
        const lines = text.split(/\r?\n/);
        const nArg = args.find((a) => /^-\d+$/.test(a));
        const count = nArg ? Math.max(1, Math.min(200, Number(nArg.slice(1)))) : 15;
        const sliced = cmd === 'head' ? lines.slice(0, count) : lines.slice(-count);
        emit('stdout', `${sliced.join('\n')}\n`);
      }
      lastExitCode = commitRedir() ? 0 : 1;
      continue;
    }
    if (cmd === 'mkdir') {
      const targets = args.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) {
        emit('stderr', 'mkdir: missing operand\n');
        lastExitCode = 1;
        continue;
      }
      for (const t of targets) {
        const resolved = resolveVirtualShellPath(cwdRel, t);
        if (!resolved) {
          emit('stderr', `mkdir: invalid path "${t}"\n`);
          lastExitCode = 1;
          break;
        }
        const parts = resolved.split('/');
        let acc = '';
        for (const p of parts) {
          acc = acc ? `${acc}/${p}` : p;
          folderSet.add(acc);
        }
      }
      lastExitCode = 0;
      continue;
    }
    if (cmd === 'touch') {
      const targets = args.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) {
        emit('stderr', 'touch: missing file operand\n');
        lastExitCode = 1;
        continue;
      }
      for (const t of targets) {
        const resolved = resolveVirtualShellPath(cwdRel, t);
        if (!resolved) {
          emit('stderr', `touch: invalid path "${t}"\n`);
          lastExitCode = 1;
          break;
        }
        if (!fileMap.has(resolved)) fileMap.set(resolved, '');
      }
      lastExitCode = 0;
      continue;
    }
    if (cmd === 'rm') {
      const recursive = args.some((a) => a.startsWith('-') && (a.includes('r') || a.includes('R')));
      const force = args.some((a) => a.startsWith('-') && a.includes('f'));
      const targets = args.filter((a) => !a.startsWith('-'));
      let failed = false;
      for (const t of targets) {
        const resolved = resolveVirtualShellPath(cwdRel, t);
        if (!resolved) {
          emit('stderr', `rm: cannot remove "${t}"\n`);
          failed = true;
          break;
        }
        if (fileMap.has(resolved)) {
          fileMap.delete(resolved);
          continue;
        }
        if (folderExists(resolved)) {
          if (!recursive) {
            emit('stderr', `rm: cannot remove '${t}': Is a directory (use -r)\n`);
            failed = true;
            break;
          }
          const prefix = `${resolved}/`;
          for (const k of Array.from(fileMap.keys())) {
            if (k.startsWith(prefix)) fileMap.delete(k);
          }
          folderSet.delete(resolved);
          for (const f of Array.from(folderSet)) {
            if (f.startsWith(prefix)) folderSet.delete(f);
          }
          continue;
        }
        if (!force) {
          emit('stderr', `rm: cannot remove '${t}': No such file or directory\n`);
          failed = true;
          break;
        }
      }
      lastExitCode = failed ? 1 : 0;
      continue;
    }
    if (cmd === 'node' || cmd === 'tsx' || cmd === 'python3' || cmd === 'python') {
      const scriptArg = args.find((a) => !a.startsWith('-'));
      const resolved = scriptArg ? resolveVirtualShellPath(cwdRel, scriptArg) : null;
      if (!resolved || !fileMap.has(resolved)) {
        emit('stderr', `${cmd}: file not found: ${scriptArg || '(none)'}\n`);
        lastExitCode = 1;
        continue;
      }
      const snapshotFiles: WorkspaceFile[] = Array.from(fileMap.entries()).map(([p, content]) => ({
        path: p,
        content,
        isBinary: false,
      }));
      let exitCodeFromRun = 0;
      await runBrowserFallbackSession({
        files: snapshotFiles,
        entryPath: resolved,
        signal: params.signal,
        onEvent: (ev) => {
          if (ev.type === 'stdout' || ev.type === 'stderr' || ev.type === 'warn' || ev.type === 'error') {
            params.onEvent(ev);
          } else if (ev.type === 'exit') {
            exitCodeFromRun = ev.exitCode ?? (ev.ok ? 0 : 1);
          }
        },
      });
      lastExitCode = exitCodeFromRun;
      continue;
    }

    emit(
      'stderr',
      `${cmd}: requires the Node.js backend server (server.ts) to run external CLI tools.\n`,
    );
    lastExitCode = 127;
  }

  const updatedFiles: Array<{ path: string; content: string; isBinary: false }> = [];
  const deletedPaths: string[] = [];
  for (const [p, c] of fileMap.entries()) {
    if (beforeMap.get(p) !== c) {
      updatedFiles.push({ path: p, content: c, isBinary: false });
    }
  }
  for (const p of beforeMap.keys()) {
    if (!fileMap.has(p)) deletedPaths.push(p);
  }

  params.onEvent({ type: 'cwd', cwd: formatCwd(cwdRel) });
  params.onEvent({
    type: 'sync',
    updatedFiles,
    deletedPaths,
    folders: Array.from(folderSet).sort(),
  });
  params.onEvent({
    type: 'exit',
    ok: lastExitCode === 0,
    exitCode: lastExitCode,
    durationMs: Date.now() - startMs,
  });
}

export async function runTerminalCommandSession(params: {
  workspaceId?: string | null;
  files: WorkspaceFile[];
  folders?: string[];
  command: string;
  cwd?: string;
  signal?: AbortSignal;
  onEvent: (event: TerminalCommandStreamEvent) => void;
}): Promise<void> {
  const parsedQuick = parseClientShellLine(params.command.trim());
  if (!parsedQuick.error && parsedQuick.steps.length === 1) {
    const [rawCmd, ...args] = parsedQuick.steps[0].args;
    const baseCmd = (rawCmd || '').split('/').pop() || rawCmd;
    if (baseCmd === 'python3' || baseCmd === 'python') {
      const scriptArg = args.find((a) => !a.startsWith('-'));
      const cwdRel = (params.cwd || '~').replace(/^~\/?/, '').replace(/^\/+|\/+$/g, '');
      const resolved = scriptArg ? resolveVirtualShellPath(cwdRel, scriptArg) : null;
      if (resolved && isVisionPythonScript(params.files, resolved)) {
        const hooks =
          registeredVisionHooks ?? {
            onFrame: () => {},
            onDestroyWindow: () => {},
          };
        await runVisionPythonSession({
          files: params.files,
          entryPath: resolved,
          signal: params.signal,
          visionHooks: hooks,
          onEvent: (ev) => {
            if (ev.type === 'session') {
              params.onEvent({
                type: 'session',
                sessionId: ev.sessionId,
                workspaceId: params.workspaceId || 'vision-ws',
                cwd: params.cwd || '~',
              });
            } else if (
              ev.type === 'stdout' ||
              ev.type === 'stderr' ||
              ev.type === 'warn' ||
              ev.type === 'error'
            ) {
              params.onEvent(ev);
            } else if (ev.type === 'exit') {
              params.onEvent({
                type: 'exit',
                ok: ev.ok,
                exitCode: ev.exitCode,
                durationMs: ev.durationMs,
              });
            }
          },
        });
        return;
      }
    }
  }

  let res: Response;
  try {
    res = await fetch('/api/local-run/terminal/exec', {
      method: 'POST',
      signal: params.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: JSON.stringify({
        workspaceId: params.workspaceId || undefined,
        command: params.command,
        folders: params.folders || [],
        files: params.files.map((f) => ({
          path: f.path,
          content: f.isBinary ? '' : f.content,
          isBinary: Boolean(f.isBinary),
          dataUrl: f.isBinary ? f.dataUrl : undefined,
        })),
      }),
    });
  } catch (networkErr) {
    if (params.signal?.aborted) throw networkErr;
    await runBrowserShellFallback(params);
    return;
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (
    res.status === 404 ||
    res.status === 405 ||
    (res.ok && !contentType.includes('ndjson'))
  ) {
    await runBrowserShellFallback(params);
    return;
  }

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Failed to execute terminal command.');
  }

  if (!res.body) {
    throw new Error('Streaming output is unavailable in this browser.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        if (line) {
          try {
            params.onEvent(JSON.parse(line) as TerminalCommandStreamEvent);
          } catch {
            // ignore malformed line
          }
        }
        newlineIdx = buffer.indexOf('\n');
      }
    }

    const tail = buffer.trim();
    if (tail) {
      try {
        params.onEvent(JSON.parse(tail) as TerminalCommandStreamEvent);
      } catch {
        // ignore trailing partial data
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}

export async function resetTerminalWorkspaceSession(workspaceId: string): Promise<void> {
  if (!workspaceId || workspaceId.startsWith('browser-')) return;
  await fetch('/api/local-run/terminal/reset', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({ workspaceId }),
  }).catch(() => {});
}

export type RealPreviewPhase =
  | 'idle'
  | 'writing'
  | 'installing'
  | 'building'
  | 'starting'
  | 'ready'
  | 'error';

export type RealPreviewMode = 'auto' | 'build' | 'dev';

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

export interface RealPreviewApiResponse {
  token: string;
  previewUrl: string;
  status: RealPreviewBuildStatus;
}

export function workspaceHasPackageJson(files: WorkspaceFile[]): boolean {
  return files.some(
    (f) => !f.isBinary && f.path.replace(/\\/g, '/').toLowerCase() === 'package.json',
  );
}

export async function startRealPreviewBuildApi(params: {
  files: WorkspaceFile[];
  token?: string | null;
  mode?: RealPreviewMode;
  signal?: AbortSignal;
}): Promise<RealPreviewApiResponse> {
  const filtered = params.files.filter((f) => {
    const low = f.path.replace(/\\/g, '/').toLowerCase();
    return !(
      low.startsWith('node_modules/') ||
      low.includes('/node_modules/') ||
      low.startsWith('.git/') ||
      low.includes('/.git/') ||
      low.startsWith('__macosx/') ||
      low === '.ds_store' ||
      low.endsWith('/.ds_store')
    );
  });

  const res = await fetch('/api/local-run/real-build/start', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({
      token: params.token || undefined,
      mode: params.mode || 'auto',
      files: filtered.slice(0, 400).map((f) => ({
        path: f.path,
        content: f.isBinary ? '' : f.content,
        isBinary: Boolean(f.isBinary),
        dataUrl: f.isBinary ? f.dataUrl : undefined,
      })),
    }),
    signal: params.signal,
  });

  if (res.status === 404 || res.status === 405) {
    throw new LocalServerUnavailableError();
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let msg = `Full Build failed to start (HTTP ${res.status}).`;
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed.error) msg = parsed.error;
    } catch {
      // keep default
    }
    throw new Error(msg);
  }
  return (await res.json()) as RealPreviewApiResponse;
}

export async function getRealPreviewStatusApi(
  token: string,
  signal?: AbortSignal,
): Promise<RealPreviewApiResponse> {
  const res = await fetch(`/api/local-run/real-build/status/${encodeURIComponent(token)}`, {
    method: 'GET',
    headers: { 'X-Requested-With': 'Draftline' },
    signal,
  });
  if (!res.ok) {
    throw new Error(`Unable to read build status (HTTP ${res.status}).`);
  }
  return (await res.json()) as RealPreviewApiResponse;
}

export async function stopRealPreviewApi(token: string): Promise<void> {
  if (!token) return;
  await fetch('/api/local-run/real-build/stop', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({ token }),
  }).catch(() => {});
}
