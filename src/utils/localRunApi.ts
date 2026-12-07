import { WorkspaceFile } from '../types';
import { getBrowserEsbuild } from './clientPreviewBundler';
import { sanitizeVirtualPath, type VirtualEsbuildBuild } from './virtualPreviewBundler';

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

export function shouldAutoStartLocalServerForFiles(files: WorkspaceFile[]): boolean {
  if (files.length === 0) return false;
  const textFiles = files.filter((f) => !f.isBinary);

  const usesBrowserOAuth = textFiles.some(
    (f) =>
      /\.(tsx?|jsx?|mjs|html?)$/i.test(f.path) &&
      /\b(?:signInWithPopup|signInWithRedirect|GoogleAuthProvider|OAuthProvider)\b/.test(
        f.content,
      ),
  );
  if (usesBrowserOAuth) return true;

  const htmlFiles = textFiles.filter((f) => /\.html?$/i.test(f.path));
  if (htmlFiles.length > 1) return true;

  const hasCrossFileReference = textFiles.some((f) => {
    if (/\.html?$/i.test(f.path)) {
      const tagRefs = f.content.matchAll(
        /\b(?:href|src|poster|action)\s*=\s*["']([^"']+)["']/gi,
      );
      for (const m of tagRefs) {
        const ref = (m[1] || '').trim();
        if (
          ref &&
          !ref.startsWith('#') &&
          !/^(?:https?:|data:|mailto:|tel:|javascript:|blob:)/i.test(ref)
        ) {
          return true;
        }
      }
      return /\bfetch\s*\(\s*["'](?!https?:|data:|blob:)/i.test(f.content);
    }
    if (/\.(tsx?|jsx?|m?js|cjs)$/i.test(f.path)) {
      return (
        /\b(?:import|export)\b[^;\n]*['"]\.\.?\/[^'"]+['"]/.test(f.content) ||
        /\brequire\s*\(\s*['"]\.\.?\/[^'"]+['"]\s*\)/.test(f.content) ||
        /\bfetch\s*\(\s*['"](?!https?:|data:|blob:)[^'"]+['"]/.test(f.content)
      );
    }
    if (/\.css$/i.test(f.path)) {
      return (
        /@import\s+(?:url\()?['"]?(?!https?:|data:)[^'")\s]+/i.test(f.content) ||
        /\burl\(\s*['"]?(?!https?:|data:)[^)'"\s]+/i.test(f.content)
      );
    }
    return false;
  });

  return htmlFiles.length >= 1 && (files.length > 1 || hasCrossFileReference);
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

interface PyodideInstance {
  FS: {
    mkdirTree: (path: string) => void;
    writeFile: (path: string, data: string) => void;
  };
  globals: {
    get: (name: string) => unknown;
    set: (name: string, value: unknown) => void;
  };
  setStdout: (options: { batched?: (text: string) => void }) => void;
  setStderr: (options: { batched?: (text: string) => void }) => void;
  runPythonAsync: (code: string) => Promise<unknown>;
}

declare global {
  interface Window {
    loadPyodide?: (options: { indexURL: string }) => Promise<PyodideInstance>;
  }
}

let pyodidePromise: Promise<PyodideInstance> | null = null;
const activeBrowserWorkers = new Map<string, () => void>();

async function getBrowserPyodide(onLog?: (msg: string) => void): Promise<PyodideInstance> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      onLog?.('Loading in-browser Python runtime (WebAssembly)...');
      if (!window.loadPyodide) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/pyodide.js';
          script.async = true;
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Failed to load WebAssembly Python runtime.'));
          document.head.appendChild(script);
        });
      }
      if (!window.loadPyodide) {
        throw new Error('WebAssembly Python runtime unavailable in this browser.');
      }
      return window.loadPyodide({
        indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/',
      });
    })().catch((err) => {
      pyodidePromise = null;
      throw err;
    });
  }
  return pyodidePromise;
}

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
    try {
      const pyodide = await getBrowserPyodide((msg) =>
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

const INLINE_BINARY_DATAURL_THRESHOLD = 6_000_000;
const CHUNK_UPLOAD_BYTES = 4 * 1024 * 1024;

function computeDataUrlSignature(dataUrl: string): string {
  return `${dataUrl.length}:${dataUrl.slice(0, 48)}:${dataUrl.slice(-48)}`;
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx !== -1 && dataUrl.slice(0, commaIdx).includes(';base64')) {
    const res = await fetch(dataUrl);
    return res.blob();
  }
  return new Blob([dataUrl], { type: 'application/octet-stream' });
}

export async function serveWorkspaceLocally(params: {
  files: WorkspaceFile[];
  entryPath?: string | null;
  token?: string | null;
}): Promise<LocalServeResponse> {
  const deferredFilesByKey = new Map<string, { file: WorkspaceFile; signature: string }>();

  const payloadFiles = params.files.map((f) => {
    const isLargeBinary =
      Boolean(f.isBinary) && Boolean(f.dataUrl) && (f.dataUrl?.length || 0) > INLINE_BINARY_DATAURL_THRESHOLD;
    if (isLargeBinary && f.dataUrl) {
      const sig = computeDataUrlSignature(f.dataUrl);
      deferredFilesByKey.set(f.path.toLowerCase(), { file: f, signature: sig });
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
      content: f.isBinary ? '' : f.content,
      isBinary: Boolean(f.isBinary),
      dataUrl: f.dataUrl,
    };
  });

  let res: Response;
  try {
    res = await fetch('/api/local-run/serve', {
      method: 'POST',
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
  } catch {
    throw new LocalServerUnavailableError();
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
    throw new LocalServerUnavailableError();
  }

  const data = (await res.json().catch(() => ({}))) as Partial<LocalServeResponse> & {
    error?: string;
  };
  if (!res.ok || !data.token || !data.previewUrl) {
    throw new Error(data.error || 'Failed to start local Node.js file server.');
  }

  const missingPaths = Array.isArray(data.missingBinaryPaths) ? data.missingBinaryPaths : [];
  for (const relPath of missingPaths) {
    const entry = deferredFilesByKey.get(relPath.toLowerCase());
    if (!entry?.file.dataUrl) continue;
    const blob = await dataUrlToBlob(entry.file.dataUrl);
    const totalChunks = Math.max(1, Math.ceil(blob.size / CHUNK_UPLOAD_BYTES));
    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
      const start = chunkIndex * CHUNK_UPLOAD_BYTES;
      const end = Math.min(blob.size, start + CHUNK_UPLOAD_BYTES);
      const sliceBuf = await blob.slice(start, end).arrayBuffer();
      const qs = new URLSearchParams({
        token: data.token,
        path: entry.file.path,
        signature: entry.signature,
        chunkIndex: String(chunkIndex),
        totalChunks: String(totalChunks),
      });
      const chunkRes = await fetch(`/api/local-run/upload-chunk?${qs.toString()}`, {
        method: 'POST',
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
    }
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
  if (sessionId.startsWith('browser-')) return;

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

