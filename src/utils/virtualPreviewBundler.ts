export interface VirtualEsbuildPlugin {
  name: string;
  setup(build: VirtualEsbuildBuild): void;
}

export interface VirtualEsbuildBuild {
  onResolve(
    options: { filter: RegExp; namespace?: string },
    callback: (args: {
      path: string;
      importer: string;
      kind: string;
    }) =>
      | { path?: string; namespace?: string; external?: boolean; errors?: Array<{ text: string }> }
      | undefined
      | void,
  ): void;
  onLoad(
    options: { filter: RegExp; namespace?: string },
    callback: (args: {
      path: string;
    }) =>
      | { contents?: string; loader?: string; errors?: Array<{ text: string }> }
      | undefined
      | void,
  ): void;
}

export interface VirtualEsbuildLike {
  build(options: Record<string, unknown>): Promise<{
    outputFiles: Array<{ path: string; text: string }>;
    warnings: Array<{ text: string }>;
  }>;
}

export interface VirtualBundleFile {
  path: string;
  content: string;
  isBinary?: boolean;
  dataUrl?: string;
}

export interface PreviewBundleError {
  file: string;
  line: number;
  column: number;
  text: string;
}

export interface PreviewBundleSuccess {
  ok: true;
  entryPoint: string;
  bundledFromHtml: string;
  jsCode: string;
  cssCode: string;
  importMap: Record<string, string>;
  usesTailwind: boolean;
  inlinedEntrySrcs: string[];
  warnings: string[];
}

export interface PreviewBundleFailure {
  ok: false;
  errors: PreviewBundleError[];
}

export type PreviewBundleResult = PreviewBundleSuccess | PreviewBundleFailure;

const SAFE_NPM_SPEC_RE =
  /^(?:@[a-z0-9][a-z0-9-._~]*\/)?[a-z0-9][a-z0-9-._~]*(?:\/[a-z0-9][a-z0-9-._~/]*)?$/i;

const CODE_TRY_EXTENSIONS = [
  '',
  '.tsx',
  '.ts',
  '.jsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.css',
  '/index.tsx',
  '/index.ts',
  '/index.jsx',
  '/index.js',
];

const NODE_BUILTIN_MODULES = new Set([
  'fs',
  'fs/promises',
  'path',
  'path/posix',
  'path/win32',
  'os',
  'child_process',
  'http',
  'https',
  'http2',
  'net',
  'tls',
  'dgram',
  'dns',
  'cluster',
  'worker_threads',
  'readline',
  'module',
  'vm',
  'v8',
  'perf_hooks',
  'async_hooks',
  'inspector',
]);

const SERVER_OR_CONFIG_FILE_RE =
  /(^|\/)(server|backend|vite\.config|tailwind\.config|postcss\.config|vitest\.config|playwright\.config|next\.config|eslint\.config|tailwind|postcss|playwright)\.(ts|tsx|js|jsx|mjs|cjs)$/i;

export function sanitizeVirtualPath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

function resolveVirtualRelativePath(fromFilePath: string, spec: string): string {
  const cleanSpec = spec.split('?')[0].split('#')[0].trim();
  if (cleanSpec.startsWith('/')) {
    return sanitizeVirtualPath(cleanSpec);
  }
  const baseParts = fromFilePath ? fromFilePath.split('/').slice(0, -1) : [];
  for (const part of cleanSpec.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join('/');
}

function findVirtualFile(
  fileMap: Map<string, VirtualBundleFile>,
  lowerMap: Map<string, string>,
  baseFilePath: string,
  specifier: string,
): VirtualBundleFile | undefined {
  const cleanSpec = specifier.split('?')[0].split('#')[0].trim();
  if (!cleanSpec) return undefined;

  const candidateBases: string[] = [];
  if (cleanSpec.startsWith('@/') || cleanSpec.startsWith('~/')) {
    const sub = cleanSpec.slice(2);
    candidateBases.push(`src/${sub}`, sub);
  } else {
    const relResolved = resolveVirtualRelativePath(baseFilePath, cleanSpec);
    if (relResolved) candidateBases.push(relResolved);
    if (cleanSpec.startsWith('/')) {
      const stripped = cleanSpec.replace(/^\/+/, '');
      if (stripped && !candidateBases.includes(stripped)) {
        candidateBases.push(stripped);
      }
      if (!stripped.startsWith('src/')) {
        candidateBases.push(`src/${stripped}`);
      }
    }
  }

  for (const base of candidateBases) {
    for (const ext of CODE_TRY_EXTENSIONS) {
      const attempt = `${base}${ext}`;
      const exact = fileMap.get(attempt);
      if (exact) return exact;
      const lowerPath = lowerMap.get(attempt.toLowerCase());
      if (lowerPath) {
        const match = fileMap.get(lowerPath);
        if (match) return match;
      }
    }
  }

  const bare = cleanSpec.replace(/^(\.\.?\/|\/|@\/|~\/)+/, '');
  if (bare) {
    for (const ext of CODE_TRY_EXTENSIONS) {
      const exactLower = `${bare}${ext}`.toLowerCase();
      const suffix = `/${exactLower}`;
      for (const [key, val] of fileMap.entries()) {
        const keyLower = key.toLowerCase();
        if (keyLower === exactLower || keyLower.endsWith(suffix)) {
          return val;
        }
      }
    }
  }

  return undefined;
}

function getPackageRootName(spec: string): string {
  if (spec.startsWith('@')) {
    const parts = spec.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : spec;
  }
  return spec.split('/')[0];
}

function extractSemverHint(rawRange: unknown): string {
  if (typeof rawRange !== 'string') return '';
  const cleaned = rawRange.trim().replace(/^[~^>=<\s]+/, '');
  if (/^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i.test(cleaned)) {
    return cleaned;
  }
  const match = cleaned.match(/^(\d+(?:\.\d+)?)/);
  return match ? match[1] : '';
}

function stripBalancedAtRuleBlocks(
  css: string,
  atRuleNames: string[],
): { css: string; matched: boolean } {
  let matched = false;
  let out = css;
  for (const name of atRuleNames) {
    const re = new RegExp(`@${name}\\b[^{;]*\\{`, 'gi');
    let next = '';
    let lastIdx = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(out)) !== null) {
      matched = true;
      next += out.slice(lastIdx, m.index);
      let depth = 1;
      let i = re.lastIndex;
      while (i < out.length && depth > 0) {
        const ch = out[i];
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        i++;
      }
      lastIdx = i;
      re.lastIndex = i;
    }
    next += out.slice(lastIdx);
    out = next;
  }
  return { css: out, matched };
}

function sanitizeCssForEsbuild(
  rawCss: string,
): { css: string; detectedTailwind: boolean } {
  let detectedTailwind = false;
  let css = rawCss.replace(
    /@import\s+(?:url\()?\s*['"]tailwindcss(?:\/[^'"]*)?['"]\s*\)?[^;]*;/gi,
    () => {
      detectedTailwind = true;
      return '/* tailwindcss imported via preview CDN */';
    },
  );
  css = css.replace(/@tailwind\s+(?:base|components|utilities|variants)\s*;/gi, () => {
    detectedTailwind = true;
    return '';
  });
  css = css.replace(/@plugin\s+['"][^'"]+['"]\s*;/gi, () => {
    detectedTailwind = true;
    return '';
  });
  css = css.replace(/@(?:custom-variant|source|reference)\s+[^;]+;/gi, () => {
    detectedTailwind = true;
    return '';
  });
  css = css.replace(/@theme\b([^{;]*)\{/gi, () => {
    detectedTailwind = true;
    return ':root {';
  });
  const strippedBlocks = stripBalancedAtRuleBlocks(css, ['utility', 'variant']);
  if (strippedBlocks.matched) {
    detectedTailwind = true;
    css = strippedBlocks.css;
  }
  if (/@apply\s+/i.test(css)) {
    detectedTailwind = true;
    css = css.replace(/@apply\s+[^;]+;/gi, '');
  }
  return { css, detectedTailwind };
}

function pickHtmlEntry(
  fileMap: Map<string, VirtualBundleFile>,
  requestedEntryPath?: string | null,
): VirtualBundleFile | undefined {
  const htmlFiles = Array.from(fileMap.values())
    .filter((f) => !f.isBinary && /\.html?$/i.test(f.path))
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length);

  if (requestedEntryPath) {
    const reqLower = sanitizeVirtualPath(requestedEntryPath).toLowerCase();
    const match = htmlFiles.find((f) => f.path.toLowerCase() === reqLower);
    if (match) return match;
  }

  return (
    htmlFiles.find((f) => f.path.toLowerCase() === 'index.html') ||
    htmlFiles.find((f) => f.path.toLowerCase().endsWith('/index.html')) ||
    htmlFiles[0]
  );
}

function pickCodeEntry(
  fileMap: Map<string, VirtualBundleFile>,
  lowerMap: Map<string, string>,
  htmlFile?: VirtualBundleFile,
): {
  entryFile?: VirtualBundleFile;
  extraEntryFiles: VirtualBundleFile[];
  wrapAsAppDefault: boolean;
  htmlScriptSrcs: string[];
} {
  const htmlScriptSrcs: string[] = [];
  const htmlMatchedFiles: VirtualBundleFile[] = [];

  if (htmlFile) {
    const scriptTags = htmlFile.content.matchAll(/<script\b([^>]*)>/gi);
    for (const tagMatch of scriptTags) {
      const attrs = tagMatch[1] || '';
      if (!/\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs)) continue;
      const srcMatch =
        attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i) ||
        attrs.match(/\bsrc\s*=\s*([^\s>]+)/i);
      const src = (srcMatch?.[1] || '').trim();
      if (!src || /^(https?:)?\/\//i.test(src)) continue;
      if (!htmlScriptSrcs.includes(src)) htmlScriptSrcs.push(src);
      const found = findVirtualFile(fileMap, lowerMap, htmlFile.path, src);
      if (found && !found.isBinary && !htmlMatchedFiles.some((f) => f.path === found.path)) {
        htmlMatchedFiles.push(found);
      }
    }

    if (htmlMatchedFiles.length > 0) {
      const first = htmlMatchedFiles[0];
      return {
        entryFile: first,
        extraEntryFiles: htmlMatchedFiles.slice(1),
        wrapAsAppDefault:
          htmlMatchedFiles.length === 1 && /(^|\/)App\.(tsx|jsx|ts|js)$/i.test(first.path),
        htmlScriptSrcs,
      };
    }
  }

  const preferredPaths = [
    'src/main.tsx',
    'src/index.tsx',
    'main.tsx',
    'index.tsx',
    'src/main.ts',
    'src/index.ts',
    'main.ts',
    'index.ts',
    'src/main.jsx',
    'src/index.jsx',
    'main.jsx',
    'index.jsx',
  ];

  for (const p of preferredPaths) {
    const exact = fileMap.get(p) || fileMap.get(lowerMap.get(p.toLowerCase()) || '');
    if (exact && !exact.isBinary) {
      return { entryFile: exact, extraEntryFiles: [], wrapAsAppDefault: false, htmlScriptSrcs };
    }
  }

  for (const p of preferredPaths) {
    const suffix = `/${p}`.toLowerCase();
    for (const [k, v] of fileMap.entries()) {
      if (!v.isBinary && k.toLowerCase().endsWith(suffix)) {
        return { entryFile: v, extraEntryFiles: [], wrapAsAppDefault: false, htmlScriptSrcs };
      }
    }
  }

  const appCandidates = ['src/App.tsx', 'App.tsx', 'src/App.jsx', 'App.jsx'];
  for (const p of appCandidates) {
    const exact = fileMap.get(p) || fileMap.get(lowerMap.get(p.toLowerCase()) || '');
    if (exact && !exact.isBinary) {
      return { entryFile: exact, extraEntryFiles: [], wrapAsAppDefault: true, htmlScriptSrcs };
    }
  }

  for (const p of appCandidates) {
    const suffix = `/${p}`.toLowerCase();
    for (const [k, v] of fileMap.entries()) {
      if (!v.isBinary && k.toLowerCase().endsWith(suffix)) {
        return { entryFile: v, extraEntryFiles: [], wrapAsAppDefault: true, htmlScriptSrcs };
      }
    }
  }

  const isClientCandidate = (f: VirtualBundleFile) =>
    !f.isBinary &&
    !/\.d\.ts$/i.test(f.path) &&
    !SERVER_OR_CONFIG_FILE_RE.test(f.path) &&
    !/^(server|backend|api)\//i.test(f.path);

  const firstTsxOrJsx = Array.from(fileMap.values()).find(
    (f) => isClientCandidate(f) && /\.(tsx|jsx)$/i.test(f.path),
  );
  if (firstTsxOrJsx) {
    return {
      entryFile: firstTsxOrJsx,
      extraEntryFiles: [],
      wrapAsAppDefault: true,
      htmlScriptSrcs,
    };
  }

  const firstClientTs = Array.from(fileMap.values()).find(
    (f) => isClientCandidate(f) && /\.ts$/i.test(f.path),
  );
  if (firstClientTs) {
    return {
      entryFile: firstClientTs,
      extraEntryFiles: [],
      wrapAsAppDefault: false,
      htmlScriptSrcs,
    };
  }

  return { entryFile: undefined, extraEntryFiles: [], wrapAsAppDefault: false, htmlScriptSrcs };
}

export async function bundleWorkspaceWithEsbuild(
  esbuild: VirtualEsbuildLike,
  rawFiles: VirtualBundleFile[],
  requestedEntryPath?: string | null,
): Promise<PreviewBundleResult> {
  const fileMap = new Map<string, VirtualBundleFile>();
  const lowerMap = new Map<string, string>();

  for (const item of rawFiles) {
    if (!item || typeof item.path !== 'string') continue;
    const cleanPath = sanitizeVirtualPath(item.path);
    if (!cleanPath) continue;
    const normalized: VirtualBundleFile = {
      path: cleanPath,
      content: typeof item.content === 'string' ? item.content : '',
      isBinary: Boolean(item.isBinary),
      dataUrl: typeof item.dataUrl === 'string' ? item.dataUrl : undefined,
    };
    fileMap.set(cleanPath, normalized);
    lowerMap.set(cleanPath.toLowerCase(), cleanPath);
  }

  const htmlFile = pickHtmlEntry(fileMap, requestedEntryPath);
  const { entryFile, extraEntryFiles, wrapAsAppDefault, htmlScriptSrcs } = pickCodeEntry(
    fileMap,
    lowerMap,
    htmlFile,
  );

  if (!entryFile) {
    return {
      ok: false,
      errors: [
        {
          file: htmlFile?.path || 'workspace',
          line: 1,
          column: 1,
          text: 'Could not find a .tsx, .ts, .jsx, or .js entry file (e.g. index.tsx, src/main.tsx, or App.tsx).',
        },
      ],
    };
  }

  const pkgDeps: Record<string, string> = {};
  const pkgFile =
    fileMap.get('package.json') ||
    Array.from(fileMap.values()).find((f) => f.path.toLowerCase().endsWith('/package.json'));
  if (pkgFile && !pkgFile.isBinary) {
    try {
      const parsedPkg = JSON.parse(pkgFile.content) as {
        dependencies?: Record<string, unknown>;
        devDependencies?: Record<string, unknown>;
      };
      for (const source of [parsedPkg.dependencies, parsedPkg.devDependencies]) {
        if (!source || typeof source !== 'object') continue;
        for (const [k, v] of Object.entries(source)) {
          const ver = extractSemverHint(v);
          if (ver) pkgDeps[k] = ver;
        }
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  const reactVer = pkgDeps.react || '19.0.1';
  const reactDomVer = pkgDeps['react-dom'] || reactVer;

  let usesTailwind = false;
  for (const f of fileMap.values()) {
    if (f.isBinary) continue;
    if (/\.(tsx|jsx|html?)$/i.test(f.path) && /\bclass(?:Name)?\s*=/.test(f.content)) {
      if (/\b(?:flex|grid|px-|py-|bg-|text-|rounded|border|items-|justify-)/.test(f.content)) {
        usesTailwind = true;
      }
    }
    if (
      /\.css$/i.test(f.path) &&
      /@import\s+['"]tailwindcss|@tailwind|@theme|@custom-variant/i.test(f.content)
    ) {
      usesTailwind = true;
    }
  }

  const bareSpecifiers = new Set<string>([
    'react',
    'react/jsx-runtime',
    'react/jsx-dev-runtime',
    'react-dom',
    'react-dom/client',
  ]);
  const stubbedNodeWarnings = new Set<string>();

  const VIRTUAL_WRAPPER_PATH = '__draftline_preview_entry__.tsx';

  const virtualPlugin: VirtualEsbuildPlugin = {
    name: 'draftline-virtual-fs',
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (args.path === VIRTUAL_WRAPPER_PATH) {
          return { path: VIRTUAL_WRAPPER_PATH, namespace: 'virtual-wrapper' };
        }

        const isRootResolve =
          args.kind === 'entry-point' ||
          !args.importer ||
          args.importer === VIRTUAL_WRAPPER_PATH;
        const importerPath = isRootResolve ? '' : args.importer;

        const qIdx = args.path.indexOf('?');
        const cleanSpec = qIdx === -1 ? args.path : args.path.slice(0, qIdx);
        const queryStr = qIdx === -1 ? '' : args.path.slice(qIdx + 1);
        const queryParams = queryStr ? new URLSearchParams(queryStr) : null;

        if (
          cleanSpec.startsWith('.') ||
          cleanSpec.startsWith('/') ||
          cleanSpec.startsWith('@/') ||
          cleanSpec.startsWith('~/')
        ) {
          const found = findVirtualFile(fileMap, lowerMap, importerPath, args.path);
          if (found) {
            if (queryParams?.has('raw')) {
              return { path: found.path, namespace: 'virtual-raw' };
            }
            if (queryParams?.has('url')) {
              return { path: found.path, namespace: 'virtual-url' };
            }
            return { path: found.path, namespace: 'virtual' };
          }
          return {
            errors: [
              {
                text: `Cannot resolve "${args.path}" from "${importerPath || entryFile.path}"`,
              },
            ],
          };
        }

        if (cleanSpec.startsWith('node:') || NODE_BUILTIN_MODULES.has(cleanSpec)) {
          stubbedNodeWarnings.add(
            `Node module "${args.path}" imported in browser preview (${importerPath || entryFile.path}) was stubbed.`,
          );
          return { path: cleanSpec, namespace: 'virtual-node-stub' };
        }

        if (!SAFE_NPM_SPEC_RE.test(cleanSpec)) {
          return {
            errors: [{ text: `Unsupported external module specifier "${args.path}"` }],
          };
        }

        if (queryParams?.has('url')) {
          return { path: cleanSpec, namespace: 'virtual-npm-url' };
        }

        if (queryParams?.has('worker')) {
          return { path: cleanSpec, namespace: 'virtual-npm-worker' };
        }

        bareSpecifiers.add(cleanSpec);
        return { path: cleanSpec, external: true };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-node-stub' }, () => {
        const stubCode = `
const noop = () => undefined;
const proxy = new Proxy(noop, {
  get: (_t, prop) => (prop === '__esModule' ? true : prop === 'default' ? proxy : proxy),
  apply: () => ({}),
});
export default proxy;
`;
        return { contents: stubCode, loader: 'js' };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-npm-url' }, (args) => {
        const rootPkg = getPackageRootName(args.path);
        const ver = pkgDeps[rootPkg];
        const subPath = args.path.slice(rootPkg.length);
        const pinnedPkg = ver ? `${rootPkg}@${ver}` : rootPkg;
        const cdnUrl = `https://cdn.jsdelivr.net/npm/${pinnedPkg}${subPath}`;
        const isEsmWorkerScript = /\.mjs$/i.test(args.path);
        if (isEsmWorkerScript) {
          // Wrap remote ESM worker in a same-origin Blob module so `new Worker(url, { type: 'module' })`
          // and dynamic `import(url)` both succeed without cross-origin SecurityError in sandboxed previews.
          const contents = `
const cdnUrl = ${JSON.stringify(cdnUrl)};
let resolvedUrl = cdnUrl;
try {
  if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    resolvedUrl = URL.createObjectURL(
      new Blob([${JSON.stringify(`export * from ${JSON.stringify(cdnUrl)};\n`)}], { type: 'text/javascript' }),
    );
  }
} catch {}
export default resolvedUrl;
`;
          return { contents, loader: 'js' };
        }
        return {
          contents: `export default ${JSON.stringify(cdnUrl)};`,
          loader: 'js',
        };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-npm-worker' }, (args) => {
        const rootPkg = getPackageRootName(args.path);
        const ver = pkgDeps[rootPkg];
        const subPath = args.path.slice(rootPkg.length);
        const pinnedPkg = ver ? `${rootPkg}@${ver}` : rootPkg;
        const cdnUrl = `https://cdn.jsdelivr.net/npm/${pinnedPkg}${subPath}`;
        const contents = `
const cdnUrl = ${JSON.stringify(cdnUrl)};
export default class VirtualNpmWorker extends Worker {
  constructor(options) {
    const blobUrl = URL.createObjectURL(
      new Blob([${JSON.stringify(`export * from ${JSON.stringify(cdnUrl)};\n`)}], { type: 'text/javascript' }),
    );
    super(blobUrl, { type: 'module', ...(options || {}) });
  }
}
`;
        return { contents, loader: 'js' };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-raw' }, (args) => {
        const file = fileMap.get(args.path);
        if (!file) {
          return { errors: [{ text: `Virtual file not found: ${args.path}` }] };
        }
        return {
          contents: `export default ${JSON.stringify(file.content)};`,
          loader: 'js',
        };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-url' }, (args) => {
        const file = fileMap.get(args.path);
        if (!file) {
          return { errors: [{ text: `Virtual file not found: ${args.path}` }] };
        }
        if (file.dataUrl) {
          return { contents: `export default ${JSON.stringify(file.dataUrl)};`, loader: 'js' };
        }
        const mime = /\.css$/i.test(file.path)
          ? 'text/css'
          : /\.svg$/i.test(file.path)
            ? 'image/svg+xml'
            : /\.(m?js|ts)$/i.test(file.path)
              ? 'text/javascript'
              : 'text/plain';
        const dataUri = `data:${mime};charset=utf-8,${encodeURIComponent(file.content)}`;
        return { contents: `export default ${JSON.stringify(dataUri)};`, loader: 'js' };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-wrapper' }, () => {
        if (extraEntryFiles.length > 0) {
          const allEntries = [entryFile, ...extraEntryFiles];
          const code = allEntries
            .map((f) => `import ${JSON.stringify(`./${f.path}`)};`)
            .join('\n');
          return { contents: code, loader: 'tsx' };
        }
        const importTarget = `./${entryFile.path}`;
        const code = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import * as EntryMod from ${JSON.stringify(importTarget)};
const RootComponent = EntryMod.default || EntryMod.App;
const mountNode = document.getElementById('root') || document.getElementById('app') || document.body.appendChild(document.createElement('div'));
if (RootComponent && mountNode && !mountNode.hasChildNodes()) {
  createRoot(mountNode).render(React.createElement(RootComponent));
}
`;
        return { contents: code, loader: 'tsx' };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual' }, (args) => {
        const file = fileMap.get(args.path);
        if (!file) {
          return { errors: [{ text: `Virtual file not found: ${args.path}` }] };
        }

        const lower = file.path.toLowerCase();
        if (
          file.isBinary ||
          /\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|eot|mp4|webm|mov|mp3|wav|ogg|m4a|aac|flac|glb|bin|stl|fbx|usdz|ktx2|basis|hdr|exr|wasm)$/i.test(
            lower,
          )
        ) {
          const exported = file.dataUrl || '';
          return {
            contents: `export default ${JSON.stringify(exported)};`,
            loader: 'js',
          };
        }
        if (lower.endsWith('.svg')) {
          const uri = file.dataUrl
            ? file.dataUrl
            : `data:image/svg+xml;utf8,${encodeURIComponent(file.content)}`;
          return {
            contents: `export default ${JSON.stringify(uri)};`,
            loader: 'js',
          };
        }
        if (lower.endsWith('.css') || lower.endsWith('.scss') || lower.endsWith('.less')) {
          const sanitized = sanitizeCssForEsbuild(file.content);
          if (sanitized.detectedTailwind) usesTailwind = true;
          return {
            contents: sanitized.css,
            loader: 'css',
          };
        }
        if (lower.endsWith('.json') || lower.endsWith('.jsonc') || lower.endsWith('.gltf')) {
          return { contents: file.content, loader: 'json' };
        }
        if (lower.endsWith('.tsx')) {
          return { contents: file.content, loader: 'tsx' };
        }
        if (lower.endsWith('.ts') || lower.endsWith('.mts')) {
          return { contents: file.content, loader: 'ts' };
        }
        if (lower.endsWith('.jsx')) {
          return { contents: file.content, loader: 'jsx' };
        }
        if (
          lower.endsWith('.md') ||
          lower.endsWith('.txt') ||
          lower.endsWith('.obj') ||
          lower.endsWith('.mtl') ||
          lower.endsWith('.dae')
        ) {
          return {
            contents: `export default ${JSON.stringify(file.content)};`,
            loader: 'js',
          };
        }
        return { contents: file.content, loader: 'js' };
      });
    },
  };

  try {
    const esbuildEntry =
      wrapAsAppDefault || extraEntryFiles.length > 0
        ? VIRTUAL_WRAPPER_PATH
        : `./${entryFile.path}`;

    const result = await esbuild.build({
      entryPoints: [esbuildEntry],
      bundle: true,
      write: false,
      format: 'esm',
      platform: 'browser',
      target: ['es2022'],
      jsx: 'automatic',
      outdir: 'dist',
      entryNames: 'bundle',
      define: {
        'process.env': JSON.stringify({ NODE_ENV: 'development' }),
        'import.meta.env': JSON.stringify({
          DEV: true,
          PROD: false,
          MODE: 'development',
          BASE_URL: '/',
          SSR: false,
        }),
      },
      plugins: [virtualPlugin],
      logLevel: 'silent',
    });

    const jsOutput = result.outputFiles.find((f) => f.path.endsWith('.js'));
    const cssOutputs = result.outputFiles.filter((f) => f.path.endsWith('.css'));

    let combinedCss = cssOutputs.map((f) => f.text).join('\n');

    if (htmlFile) {
      const linkMatches = htmlFile.content.matchAll(/<link\b([^>]*)>/gi);
      for (const m of linkMatches) {
        const attrs = m[1] || '';
        if (!/\brel\s*=\s*(?:["'][^"']*\bstylesheet\b[^"']*["']|stylesheet\b)/i.test(attrs)) {
          continue;
        }
        const hrefMatch =
          attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i) ||
          attrs.match(/\bhref\s*=\s*([^\s>]+)/i);
        const href = (hrefMatch?.[1] || '').trim();
        if (!href || /^(https?:)?\/\//i.test(href)) continue;
        const cssTarget = findVirtualFile(fileMap, lowerMap, htmlFile.path, href);
        if (cssTarget && !cssTarget.isBinary) {
          const sanitized = sanitizeCssForEsbuild(cssTarget.content);
          if (sanitized.detectedTailwind) usesTailwind = true;
          combinedCss = `${sanitized.css}\n${combinedCss}`;
        }
      }
    }

    const importMap: Record<string, string> = {
      react: `https://esm.sh/react@${reactVer}`,
      'react/': `https://esm.sh/react@${reactVer}/`,
      'react-dom': `https://esm.sh/react-dom@${reactDomVer}?deps=react@${reactVer}`,
      'react-dom/': `https://esm.sh/react-dom@${reactDomVer}/?deps=react@${reactVer}`,
      'react-dom/client': `https://esm.sh/react-dom@${reactDomVer}/client?deps=react@${reactVer}`,
    };

    const sharedDepsQuery = `deps=react@${reactVer},react-dom@${reactDomVer}`;
    for (const spec of bareSpecifiers) {
      if (
        spec === 'react' ||
        spec === 'react-dom' ||
        spec === 'react-dom/client' ||
        spec.startsWith('react/') ||
        spec.startsWith('react-dom/')
      ) {
        continue;
      }
      const rootPkg = getPackageRootName(spec);
      const ver = pkgDeps[rootPkg];
      const subPath = spec.slice(rootPkg.length);
      const pinnedPkg = ver ? `${rootPkg}@${ver}` : rootPkg;
      importMap[spec] = `https://esm.sh/${pinnedPkg}${subPath}?${sharedDepsQuery}`;
      if (!importMap[`${rootPkg}/`]) {
        importMap[`${rootPkg}/`] = `https://esm.sh/${pinnedPkg}/?${sharedDepsQuery}`;
      }
    }

    return {
      ok: true,
      entryPoint: entryFile.path,
      bundledFromHtml: htmlFile?.path || 'index.html',
      jsCode: jsOutput?.text || '',
      cssCode: combinedCss,
      importMap,
      usesTailwind,
      inlinedEntrySrcs: htmlScriptSrcs,
      warnings: [...stubbedNodeWarnings, ...result.warnings.map((w) => w.text)],
    };
  } catch (err) {
    const maybeBuildErr = err as {
      errors?: Array<{
        text?: string;
        location?: { file?: string; line?: number; column?: number } | null;
      }>;
      message?: string;
    };

    if (Array.isArray(maybeBuildErr.errors) && maybeBuildErr.errors.length > 0) {
      return {
        ok: false,
        errors: maybeBuildErr.errors.map((e) => ({
          file: e.location?.file || entryFile.path,
          line: e.location?.line || 1,
          column: e.location?.column || 1,
          text: e.text || 'Build error',
        })),
      };
    }

    return {
      ok: false,
      errors: [
        {
          file: entryFile.path,
          line: 1,
          column: 1,
          text: maybeBuildErr.message || 'Unable to bundle TypeScript/JSX project.',
        },
      ],
    };
  }
}
