import {
  buildTailwindCdnTag,
  bundleWorkspaceWithEsbuild,
  sanitizeVirtualPath,
  type PreviewBundleResult,
  type TailwindDarkModeStrategy,
  type VirtualBundleFile,
  type VirtualEsbuildLike,
} from './virtualPreviewBundler';
import {
  buildBundledErrorPreviewHtml,
  buildBundledPreviewHtml,
  buildPreviewFromFiles,
  needsPreviewBundle,
  type PreviewBundleErrorItem,
} from './zipDownload';
import type { WorkspaceFile } from '../types';

const CLIENT_BUNDLE_CACHE_MAX = 24;
const clientBundleCache = new Map<string, PreviewBundleResult>();

function hashQuickStr(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${(h >>> 0).toString(36)}:${input.length}`;
}

function computeClientBundleCacheKey(
  files: WorkspaceFile[],
  requestedEntryPath?: string | null,
): string {
  const parts: string[] = [requestedEntryPath || ''];
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const f of sorted) {
    if (f.isBinary) {
      parts.push(`B:${f.path}:${f.dataUrl ? f.dataUrl.length : 0}`);
    } else {
      parts.push(`T:${f.path}:${hashQuickStr(f.content)}`);
    }
  }
  return hashQuickStr(parts.join('\n'));
}

let esbuildInitPromise: Promise<VirtualEsbuildLike> | null = null;
let esbuildFailedInBrowser = false;

export async function getBrowserEsbuild(): Promise<VirtualEsbuildLike> {
  if (!esbuildInitPromise) {
    esbuildInitPromise = (async () => {
      const esbuildMod = await import('esbuild-wasm');
      const esbuild = (esbuildMod.default ?? esbuildMod) as {
        initialize: (opts: { wasmURL: string; worker?: boolean }) => Promise<void>;
        build: VirtualEsbuildLike['build'];
        transform?: (input: string, opts?: Record<string, unknown>) => Promise<unknown>;
      };

      let localWasmUrl = '';
      try {
        const wasmModule = await import('esbuild-wasm/esbuild.wasm?url');
        localWasmUrl = wasmModule.default;
        if (localWasmUrl && typeof window !== 'undefined' && window.location?.origin) {
          localWasmUrl = new URL(localWasmUrl, window.location.origin).href;
        }
      } catch {
        localWasmUrl = '';
      }

      const attempts: Array<{ wasmURL: string; worker: boolean }> = [];
      if (localWasmUrl) {
        attempts.push({ wasmURL: localWasmUrl, worker: true });
        attempts.push({ wasmURL: localWasmUrl, worker: false });
      }
      attempts.push({
        wasmURL: 'https://cdn.jsdelivr.net/npm/esbuild-wasm@0.28.2/esbuild.wasm',
        worker: false,
      });

      let lastErr: unknown;
      for (const opts of attempts) {
        try {
          await esbuild.initialize(opts);
          esbuildFailedInBrowser = false;
          return esbuild;
        } catch (err) {
          lastErr = err;
        }
      }
      esbuildFailedInBrowser = true;
      throw lastErr instanceof Error ? lastErr : new Error('Failed to initialize browser bundler.');
    })().catch((err) => {
      esbuildInitPromise = null;
      esbuildFailedInBrowser = true;
      throw err;
    });
  }
  return esbuildInitPromise;
}

export function warmUpBrowserEsbuild(): void {
  if (typeof window === 'undefined' || esbuildFailedInBrowser) return;
  void getBrowserEsbuild()
    .then((esbuild) => {
      const candidate = esbuild as unknown as {
        transform?: (input: string, opts?: Record<string, unknown>) => Promise<unknown>;
      };
      if (typeof candidate.transform === 'function') {
        return candidate.transform('export const __warm = 1;', { loader: 'js' });
      }
      return undefined;
    })
    .catch(() => {});
}

export async function bundleWorkspaceInBrowser(
  rawFiles: VirtualBundleFile[],
  requestedEntryPath?: string | null,
): Promise<PreviewBundleResult> {
  const esbuild = await getBrowserEsbuild();
  return bundleWorkspaceWithEsbuild(esbuild, rawFiles, requestedEntryPath);
}

export async function bundleWorkspaceUniversal(
  files: WorkspaceFile[],
  requestedEntryPath?: string | null,
  signal?: AbortSignal,
): Promise<PreviewBundleResult> {
  const cacheKey = computeClientBundleCacheKey(files, requestedEntryPath);
  const cached = clientBundleCache.get(cacheKey);
  if (cached) {
    clientBundleCache.delete(cacheKey);
    clientBundleCache.set(cacheKey, cached);
    return cached;
  }

  const setCached = (res: PreviewBundleResult): PreviewBundleResult => {
    if (res.ok) {
      clientBundleCache.set(cacheKey, res);
      while (clientBundleCache.size > CLIENT_BUNDLE_CACHE_MAX) {
        const oldestKey = clientBundleCache.keys().next().value;
        if (!oldestKey) break;
        clientBundleCache.delete(oldestKey);
      }
    }
    return res;
  };

  const runBrowserBundle = () =>
    bundleWorkspaceInBrowser(
      files.map((f) => ({
        path: f.path,
        content: f.isBinary ? '' : f.content,
        isBinary: f.isBinary,
        dataUrl: f.dataUrl,
      })),
      requestedEntryPath,
    );

  // Run esbuild-wasm locally in browser first for instant zero-network builds
  if (!esbuildFailedInBrowser && files.length <= 200) {
    try {
      const localRes = await runBrowserBundle();
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      return setCached(localRes);
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
      // Fall through to server bundler if browser esbuild-wasm is unavailable
    }
  }

  try {
    const serializedBody = JSON.stringify({
      files: files.map((f) => ({
        path: f.path,
        content: f.isBinary ? '' : f.content,
        isBinary: f.isBinary,
        dataUrl: f.dataUrl ? `__DRAFTLINE_ASSET__:${encodeURIComponent(f.path)}__` : undefined,
      })),
      entryPath: requestedEntryPath ?? null,
    });

    if (serializedBody.length > 8 * 1024 * 1024) {
      return setCached(await runBrowserBundle());
    }

    const res = await fetch('/api/preview/bundle', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Draftline',
      },
      body: serializedBody,
      signal,
    });

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    if (
      res.status === 403 ||
      res.status === 404 ||
      res.status === 413 ||
      res.status === 501 ||
      res.status >= 500 ||
      !isJson
    ) {
      return setCached(await runBrowserBundle());
    }

    const payload = (await res.json()) as
      | PreviewBundleResult
      | {
          ok?: false;
          useClientBundler?: boolean;
          error?: string;
          errors?: PreviewBundleErrorItem[];
        };

    if ('useClientBundler' in payload && payload.useClientBundler) {
      return setCached(await runBrowserBundle());
    }

    if (payload.ok) {
      return setCached(payload as PreviewBundleResult);
    }

    const errors: PreviewBundleErrorItem[] =
      'errors' in payload && payload.errors?.length
        ? payload.errors
        : [
            {
              file: 'bundler',
              line: 1,
              column: 1,
              text:
                ('error' in payload && payload.error) ||
                `Unable to compile workspace preview (HTTP ${res.status}).`,
            },
          ];
    return { ok: false, errors };
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }
    return setCached(await runBrowserBundle());
  }
}

export async function buildUniversalPreviewDocument(
  files: WorkspaceFile[],
  options?: {
    entryPath?: string | null;
    initialHash?: string;
    signal?: AbortSignal;
  },
): Promise<{
  html: string;
  bundled: boolean;
  warnings: string[];
  errors: PreviewBundleErrorItem[];
  resolvedEntryPath: string;
}> {
  if (files.length === 0) {
    return {
      html: '',
      bundled: false,
      warnings: [],
      errors: [],
      resolvedEntryPath: options?.entryPath || 'index.html',
    };
  }

  const initialHash = options?.initialHash || '';
  if (!needsPreviewBundle(files)) {
    return {
      html: buildPreviewFromFiles(files, options?.entryPath, initialHash),
      bundled: false,
      warnings: [],
      errors: [],
      resolvedEntryPath: options?.entryPath || 'index.html',
    };
  }

  const result = await bundleWorkspaceUniversal(files, options?.entryPath, options?.signal);
  if (result.ok) {
    return {
      html: buildBundledPreviewHtml(files, result, initialHash),
      bundled: true,
      warnings: result.warnings,
      errors: [],
      resolvedEntryPath: result.bundledFromHtml || result.entryPoint || options?.entryPath || 'index.html',
    };
  }

  return {
    html: buildBundledErrorPreviewHtml(result.errors),
    bundled: true,
    warnings: [],
    errors: result.errors,
    resolvedEntryPath: options?.entryPath || 'index.html',
  };
}

function buildProductionHtmlFromClientBundle(
  rawHtml: string,
  bundle: {
    importMap: Record<string, string>;
    usesTailwind: boolean;
    tailwindDarkMode?: TailwindDarkModeStrategy;
    inlinedEntrySrcs: string[];
  },
  cssAssetPath: string | null,
  jsAssetPath: string,
): string {
  let doc =
    rawHtml ||
    '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>Deployed Site</title>\n</head>\n<body>\n  <div id="root"></div>\n</body>\n</html>';

  if (!/<head\b/i.test(doc)) {
    if (/<html\b/i.test(doc)) {
      doc = doc.replace(/<html\b[^>]*>/i, (m) => `${m}\n<head></head>`);
    } else {
      doc = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>Deployed Site</title>\n</head>\n<body>\n${doc}\n</body>\n</html>`;
    }
  }
  if (!/<body\b/i.test(doc)) {
    doc = doc.replace(/<\/head>/i, '</head>\n<body><div id="root"></div></body>');
  }

  doc = doc.replace(/<script\b[^>]*type=["']importmap["'][^>]*>[\s\S]*?<\/script>/gi, '');

  const normalizedInlinedSet = new Set(
    (bundle.inlinedEntrySrcs || []).map((s) =>
      s.trim().replace(/^(\.\/|\/)+/, '').toLowerCase(),
    ),
  );

  doc = doc.replace(
    /<script\b([^>]*)src\s*=\s*(?:["']([^"']+)["']|([^\s>]+))([^>]*)>[\s\S]*?<\/script>/gi,
    (full, pre: string, qSrc: string | undefined, uSrc: string | undefined, post: string) => {
      const src = (qSrc || uSrc || '').trim();
      if (/^(https?:)?\/\//i.test(src)) return full;
      const attrs = `${pre} ${post}`;
      const normSrc = src.replace(/^(\.\/|\/)+/, '').toLowerCase();
      if (
        /\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs) ||
        /\.(tsx?|jsx|mjs|mts|vue)$/i.test(src) ||
        bundle.inlinedEntrySrcs.includes(src) ||
        normalizedInlinedSet.has(normSrc)
      ) {
        return '';
      }
      return full;
    },
  );

  if (bundle.inlinedEntrySrcs.some((s) => s.startsWith('inline-module:'))) {
    doc = doc.replace(
      /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
      (full, attrs: string) => {
        if (/\bsrc\s*=/i.test(attrs)) return full;
        if (/\btype\s*=\s*["']module["']/i.test(attrs)) {
          return '';
        }
        return full;
      },
    );
  }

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
      ? buildTailwindCdnTag(bundle.tailwindDarkMode)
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

export async function prebundleWorkspaceFilesForStaticDeploy(
  files: WorkspaceFile[],
  fallbackHtml: string,
): Promise<WorkspaceFile[]> {
  const bundleRes = await bundleWorkspaceInBrowser(
    files.map((f) => ({
      path: f.path,
      content: f.content,
      isBinary: f.isBinary,
      dataUrl: f.dataUrl,
    })),
  );
  if (!bundleRes.ok) {
    const firstErr = bundleRes.errors[0];
    throw new Error(
      firstErr
        ? `Build failed in ${firstErr.file} (line ${firstErr.line}): ${firstErr.text}`
        : 'Unable to compile TypeScript/React workspace for deployment.',
    );
  }

  const normalizedIncoming = files
    .map((f) => ({ ...f, path: sanitizeVirtualPath(f.path) }))
    .filter((f) => Boolean(f.path));

  const htmlSource =
    normalizedIncoming.find(
      (f) => !f.isBinary && f.path.toLowerCase() === bundleRes.bundledFromHtml.toLowerCase(),
    ) || normalizedIncoming.find((f) => !f.isBinary && f.path.toLowerCase() === 'index.html');

  const hasCss = Boolean(bundleRes.cssCode.trim());
  const cssPath = hasCss ? 'assets/app.bundle.css' : null;
  const jsPath = 'assets/app.bundle.js';
  const prodHtml = buildProductionHtmlFromClientBundle(
    htmlSource?.content || fallbackHtml,
    bundleRes,
    cssPath ? `/${cssPath}` : null,
    `/${jsPath}`,
  );

  const output: WorkspaceFile[] = [
    {
      path: 'index.html',
      content: prodHtml,
      isBinary: false,
      mimeType: 'text/html; charset=utf-8',
    },
    {
      path: jsPath,
      content: bundleRes.jsCode,
      isBinary: false,
      mimeType: 'application/javascript; charset=utf-8',
    },
  ];

  if (hasCss && cssPath) {
    output.push({
      path: cssPath,
      content: bundleRes.cssCode,
      isBinary: false,
      mimeType: 'text/css; charset=utf-8',
    });
  }

  for (const f of normalizedIncoming) {
    if (f.path.toLowerCase() === 'index.html') continue;
    if (
      /\.(tsx?|jsx|mts|cts|vue|scss|sass|less)$/i.test(f.path) ||
      f.path.toLowerCase() === 'package.json'
    ) {
      continue;
    }
    output.push(f);
  }

  return output;
}
