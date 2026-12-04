import {
  bundleWorkspaceWithEsbuild,
  sanitizeVirtualPath,
  type PreviewBundleResult,
  type VirtualBundleFile,
  type VirtualEsbuildLike,
} from './virtualPreviewBundler';
import type { WorkspaceFile } from '../types';

let esbuildInitPromise: Promise<VirtualEsbuildLike> | null = null;

export async function getBrowserEsbuild(): Promise<VirtualEsbuildLike> {
  if (!esbuildInitPromise) {
    esbuildInitPromise = (async () => {
      const [esbuildMod, wasmModule] = await Promise.all([
        import('esbuild-wasm'),
        import('esbuild-wasm/esbuild.wasm?url'),
      ]);
      const esbuild = (esbuildMod.default ?? esbuildMod) as {
        initialize: (opts: { wasmURL: string; worker?: boolean }) => Promise<void>;
        build: VirtualEsbuildLike['build'];
      };
      await esbuild.initialize({
        wasmURL: wasmModule.default,
        worker: true,
      });
      return esbuild;
    })().catch((err) => {
      esbuildInitPromise = null;
      throw err;
    });
  }
  return esbuildInitPromise;
}

export async function bundleWorkspaceInBrowser(
  rawFiles: VirtualBundleFile[],
  requestedEntryPath?: string | null,
): Promise<PreviewBundleResult> {
  const esbuild = await getBrowserEsbuild();
  return bundleWorkspaceWithEsbuild(esbuild, rawFiles, requestedEntryPath);
}

function buildProductionHtmlFromClientBundle(
  rawHtml: string,
  bundle: {
    importMap: Record<string, string>;
    usesTailwind: boolean;
    inlinedEntrySrcs: string[];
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
    if (/\.(tsx?|jsx|scss|sass|less)$/i.test(f.path) || f.path.toLowerCase() === 'package.json') {
      continue;
    }
    output.push(f);
  }

  return output;
}
