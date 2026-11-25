import type { Plugin } from 'esbuild';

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
  if (cleanSpec.startsWith('@/')) {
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

  // Fallback for projects nested inside a single uploaded top-level folder
  const bare = cleanSpec.replace(/^(\.\.?\/|\/|@\/)+/, '');
  if (bare) {
    for (const ext of CODE_TRY_EXTENSIONS) {
      const suffix = `/${bare}${ext}`.toLowerCase();
      for (const [key, val] of fileMap.entries()) {
        if (key.toLowerCase().endsWith(suffix)) {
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
  css = css.replace(/@custom-variant\s+[^;]+;/gi, () => {
    detectedTailwind = true;
    return '';
  });
  // Strip Tailwind v4 @theme / @utility / @source blocks cleanly
  css = css.replace(/@theme(?:\s+[^{]+)?\{[\s\S]*?\}/gi, () => {
    detectedTailwind = true;
    return '';
  });
  css = css.replace(/@utility\s+[^{]+\{[\s\S]*?\}/gi, () => {
    detectedTailwind = true;
    return '';
  });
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
): { entryFile?: VirtualBundleFile; wrapAsAppDefault: boolean; htmlScriptSrcs: string[] } {
  const htmlScriptSrcs: string[] = [];

  if (htmlFile) {
    const scriptMatches = htmlFile.content.matchAll(
      /<script\b[^>]*type\s*=\s*["']module["'][^>]*src\s*=\s*["']([^"']+)["'][^>]*>/gi,
    );
    for (const match of scriptMatches) {
      const src = (match[1] || '').trim();
      if (!src || /^(https?:)?\/\//i.test(src)) continue;
      htmlScriptSrcs.push(src);
      const found = findVirtualFile(fileMap, lowerMap, htmlFile.path, src);
      if (found && !found.isBinary) {
        return {
          entryFile: found,
          wrapAsAppDefault: /(^|\/)App\.(tsx|jsx|ts|js)$/i.test(found.path),
          htmlScriptSrcs,
        };
      }
    }

    const srcBeforeType = htmlFile.content.matchAll(
      /<script\b[^>]*src\s*=\s*["']([^"']+)["'][^>]*type\s*=\s*["']module["'][^>]*>/gi,
    );
    for (const match of srcBeforeType) {
      const src = (match[1] || '').trim();
      if (!src || /^(https?:)?\/\//i.test(src)) continue;
      if (!htmlScriptSrcs.includes(src)) htmlScriptSrcs.push(src);
      const found = findVirtualFile(fileMap, lowerMap, htmlFile.path, src);
      if (found && !found.isBinary) {
        return {
          entryFile: found,
          wrapAsAppDefault: /(^|\/)App\.(tsx|jsx|ts|js)$/i.test(found.path),
          htmlScriptSrcs,
        };
      }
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
      return { entryFile: exact, wrapAsAppDefault: false, htmlScriptSrcs };
    }
  }

  for (const p of preferredPaths) {
    const suffix = `/${p}`.toLowerCase();
    for (const [k, v] of fileMap.entries()) {
      if (!v.isBinary && k.toLowerCase().endsWith(suffix)) {
        return { entryFile: v, wrapAsAppDefault: false, htmlScriptSrcs };
      }
    }
  }

  const appCandidates = ['src/App.tsx', 'App.tsx', 'src/App.jsx', 'App.jsx'];
  for (const p of appCandidates) {
    const exact = fileMap.get(p) || fileMap.get(lowerMap.get(p.toLowerCase()) || '');
    if (exact && !exact.isBinary) {
      return { entryFile: exact, wrapAsAppDefault: true, htmlScriptSrcs };
    }
  }

  const firstTsx = Array.from(fileMap.values()).find(
    (f) => !f.isBinary && /\.(tsx|jsx|ts)$/i.test(f.path) && !/\.d\.ts$/i.test(f.path),
  );
  if (firstTsx) {
    return {
      entryFile: firstTsx,
      wrapAsAppDefault: /\.(tsx|jsx)$/i.test(firstTsx.path),
      htmlScriptSrcs,
    };
  }

  return { entryFile: undefined, wrapAsAppDefault: false, htmlScriptSrcs };
}

export async function bundleWorkspaceForPreview(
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
  const { entryFile, wrapAsAppDefault, htmlScriptSrcs } = pickCodeEntry(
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

  // Detect React & dependency versions from package.json if uploaded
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
    if (/\.css$/i.test(f.path) && /@import\s+['"]tailwindcss|@tailwind|@theme/i.test(f.content)) {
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

  const VIRTUAL_WRAPPER_PATH = '__draftline_preview_entry__.tsx';

  const virtualPlugin: Plugin = {
    name: 'draftline-virtual-fs',
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (args.path === VIRTUAL_WRAPPER_PATH) {
          return { path: VIRTUAL_WRAPPER_PATH, namespace: 'virtual-wrapper' };
        }

        const importerPath =
          args.importer === VIRTUAL_WRAPPER_PATH ? '' : args.importer || entryFile.path;

        // Treat relative paths, root-relative paths, or @/ alias as virtual workspace files
        if (
          args.path.startsWith('.') ||
          args.path.startsWith('/') ||
          args.path.startsWith('@/')
        ) {
          const found = findVirtualFile(fileMap, lowerMap, importerPath, args.path);
          if (found) {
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

        // Handle bare npm imports strictly via esm.sh external import map
        if (!SAFE_NPM_SPEC_RE.test(args.path)) {
          return {
            errors: [{ text: `Unsupported external module specifier "${args.path}"` }],
          };
        }
        bareSpecifiers.add(args.path);
        return { path: args.path, external: true };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-wrapper' }, () => {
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
        if (file.isBinary || /\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|eot|mp4|webm)$/i.test(lower)) {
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
        if (lower.endsWith('.json') || lower.endsWith('.jsonc')) {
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
        if (lower.endsWith('.md') || lower.endsWith('.txt')) {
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
    const esbuild = await import('esbuild');
    const esbuildEntry = wrapAsAppDefault ? VIRTUAL_WRAPPER_PATH : `./${entryFile.path}`;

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
        'process.env.NODE_ENV': '"development"',
        'import.meta.env.DEV': 'true',
        'import.meta.env.PROD': 'false',
        'import.meta.env.MODE': '"development"',
        'import.meta.env.BASE_URL': '"/"',
      },
      plugins: [virtualPlugin],
      logLevel: 'silent',
    });

    const jsOutput = result.outputFiles.find((f) => f.path.endsWith('.js'));
    const cssOutputs = result.outputFiles.filter((f) => f.path.endsWith('.css'));

    let combinedCss = cssOutputs.map((f) => f.text).join('\n');

    // Also include CSS files referenced in <link rel="stylesheet" href="..."> from HTML
    if (htmlFile) {
      const linkMatches = htmlFile.content.matchAll(
        /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
      );
      for (const m of linkMatches) {
        const href = (m[1] || '').trim();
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
      warnings: result.warnings.map((w) => w.text),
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
