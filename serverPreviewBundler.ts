import crypto from 'crypto';
import {
  buildTailwindCdnTag,
  bundleWorkspaceWithEsbuild,
  detectTailwindDarkMode,
  type PreviewBundleError,
  type PreviewBundleFailure,
  type PreviewBundleResult,
  type PreviewBundleSuccess,
  type TailwindDarkModeStrategy,
  type VirtualBundleFile,
  type VirtualEsbuildLike,
} from './src/utils/virtualPreviewBundler.ts';

export {
  buildTailwindCdnTag,
  detectTailwindDarkMode,
};

export type {
  PreviewBundleError,
  PreviewBundleFailure,
  PreviewBundleResult,
  PreviewBundleSuccess,
  TailwindDarkModeStrategy,
  VirtualBundleFile,
};

const MAX_BUNDLE_CACHE_ENTRIES = 24;
const bundleCache = new Map<string, PreviewBundleResult>();
const inFlightBuilds = new Map<string, Promise<PreviewBundleResult>>();

let cachedEsbuildPromise: Promise<VirtualEsbuildLike> | null = null;
function getEsbuild(): Promise<VirtualEsbuildLike> {
  if (!cachedEsbuildPromise) {
    cachedEsbuildPromise = import('esbuild') as unknown as Promise<VirtualEsbuildLike>;
  }
  return cachedEsbuildPromise;
}

function computeBundleCacheKey(
  rawFiles: VirtualBundleFile[],
  requestedEntryPath?: string | null,
): string {
  const hash = crypto.createHash('sha256');
  hash.update(requestedEntryPath || '');
  hash.update('\0');
  const sorted = [...rawFiles].sort((a, b) => a.path.localeCompare(b.path));
  for (const f of sorted) {
    hash.update(f.path);
    hash.update('\0');
    hash.update(f.isBinary ? 'B' : 'T');
    hash.update('\0');
    if (f.isBinary) {
      const data = f.dataUrl || '';
      hash.update(String(data.length));
      hash.update(':');
      hash.update(data.slice(0, 64));
      hash.update(':');
      hash.update(data.slice(-64));
    } else {
      hash.update(f.content || '');
      if (f.dataUrl) {
        hash.update('\0');
        hash.update(f.dataUrl);
      }
    }
    hash.update('\n');
  }
  return hash.digest('hex');
}

export async function bundleWorkspaceForPreview(
  rawFiles: VirtualBundleFile[],
  requestedEntryPath?: string | null,
): Promise<PreviewBundleResult> {
  const cacheKey = computeBundleCacheKey(rawFiles, requestedEntryPath);
  const cached = bundleCache.get(cacheKey);
  if (cached) {
    // Refresh LRU order
    bundleCache.delete(cacheKey);
    bundleCache.set(cacheKey, cached);
    return cached;
  }

  const existingFlight = inFlightBuilds.get(cacheKey);
  if (existingFlight) {
    return existingFlight;
  }

  const buildPromise = (async () => {
    const esbuild = await getEsbuild();
    const result = await bundleWorkspaceWithEsbuild(esbuild, rawFiles, requestedEntryPath);
    bundleCache.set(cacheKey, result);
    while (bundleCache.size > MAX_BUNDLE_CACHE_ENTRIES) {
      const oldestKey = bundleCache.keys().next().value;
      if (!oldestKey) break;
      bundleCache.delete(oldestKey);
    }
    return result;
  })();

  inFlightBuilds.set(cacheKey, buildPromise);
  try {
    return await buildPromise;
  } finally {
    inFlightBuilds.delete(cacheKey);
  }
}

export function warmUpServerBundler(): void {
  void getEsbuild()
    .then((esbuildMod) => {
      const candidate = esbuildMod as unknown as {
        transform?: (input: string, opts?: Record<string, unknown>) => Promise<unknown>;
      };
      if (typeof candidate.transform === 'function') {
        return candidate.transform('export const __warm = 1;', { loader: 'js' });
      }
      return bundleWorkspaceWithEsbuild(esbuildMod, [
        { path: 'index.html', content: '<script type="module" src="/main.js"></script>' },
        { path: 'main.js', content: 'export const __warm = 1;' },
      ]);
    })
    .catch(() => {});
}


