import JSZip from 'jszip';
import { WorkspaceFile } from '../types';

export function formatPrice(priceCents: number): string {
  if (!priceCents || priceCents <= 0) return 'Free';
  const dollars = priceCents / 100;
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
}

export function slugify(input: string): string {
  const clean = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'website-project';
}

export function generateLicenseKey(projectSlug: string): string {
  const prefix = projectSlug.slice(0, 4).toUpperCase().replace(/[^A-Z0-9]/g, 'DL');
  const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
  const suffix = Date.now().toString(36).slice(-4).toUpperCase();
  return `DL-${prefix}-${randomPart}-${suffix}`;
}

export function normalizeWorkspacePath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

const TEXT_EXTENSIONS = new Set([
  'html',
  'htm',
  'css',
  'scss',
  'sass',
  'less',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'json',
  'jsonc',
  'svg',
  'md',
  'mdx',
  'txt',
  'xml',
  'toml',
  'yaml',
  'yml',
  'ini',
  'conf',
  'env',
  'htaccess',
  'csv',
  'webmanifest',
  'map',
  'py',
  'pyw',
  'sql',
  'sh',
  'bash',
  'zsh',
  'mts',
  'cts',
  'markdown',
  'log',
]);

const BINARY_MIME_MAP: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

export function isIgnoredRepoOrBundlePath(path: string): boolean {
  const lower = path.toLowerCase();
  return (
    !lower ||
    lower.startsWith('__macosx/') ||
    lower.includes('/__macosx/') ||
    lower === '.ds_store' ||
    lower.endsWith('/.ds_store') ||
    lower.includes('node_modules/') ||
    lower.startsWith('.git/') ||
    lower.includes('/.git/')
  );
}

export function isTextWorkspaceFile(path: string): boolean {
  const base = path.split('/').pop()?.toLowerCase() || '';
  if (
    base === '.htaccess' ||
    base === '_headers' ||
    base === '_redirects' ||
    base === '.gitignore' ||
    base.startsWith('.env')
  ) {
    return true;
  }
  const ext = base.includes('.') ? base.split('.').pop() || '' : '';
  return TEXT_EXTENSIONS.has(ext);
}

function getBinaryMimeType(path: string): string | null {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  return BINARY_MIME_MAP[ext] || null;
}

function arrayBufferToDataUrl(buffer: ArrayBuffer, mimeType: string): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

export function derivePrimaryCodeFromFiles(files: WorkspaceFile[]): {
  htmlCode: string;
  cssCode: string;
  jsCode: string;
} {
  const textFiles = files.filter((f) => !f.isBinary);
  const htmlFile =
    textFiles.find((f) => f.path.toLowerCase() === 'index.html') ||
    textFiles.find((f) => f.path.toLowerCase().endsWith('/index.html')) ||
    textFiles.find((f) => /\.html?$/i.test(f.path));

  const cssFile =
    textFiles.find((f) => /(^|\/)styles?\.css$/i.test(f.path)) ||
    textFiles.find((f) => /\.css$/i.test(f.path));

  const jsFile =
    textFiles.find((f) => /(^|\/)(script|app|main|index)\.m?js$/i.test(f.path)) ||
    textFiles.find((f) => /\.m?js$/i.test(f.path));

  return {
    htmlCode: htmlFile?.content || '',
    cssCode: cssFile?.content || '',
    jsCode: jsFile?.content || '',
  };
}

function resolveRelativeAssetPath(baseFilePath: string, refPath: string): string {
  const cleanedRef = refPath.split('?')[0].split('#')[0].trim();
  if (!cleanedRef || /^(https?:|data:|blob:|mailto:|tel:|\/\/)/i.test(cleanedRef)) {
    return '';
  }
  if (cleanedRef.startsWith('/')) {
    return normalizeWorkspacePath(cleanedRef);
  }
  const baseParts = baseFilePath.split('/').slice(0, -1);
  for (const part of cleanedRef.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join('/');
}

function findMatchingFile(
  files: WorkspaceFile[],
  baseHtmlPath: string,
  rawRef: string,
): WorkspaceFile | undefined {
  const resolved = resolveRelativeAssetPath(baseHtmlPath, rawRef);
  if (!resolved) return undefined;
  const exact = files.find((f) => f.path.toLowerCase() === resolved.toLowerCase());
  if (exact) return exact;
  const cleanName = rawRef
    .split('?')[0]
    .split('#')[0]
    .replace(/^(\.\/|\/)+/, '')
    .toLowerCase();
  if (!cleanName) return undefined;
  return files.find(
    (f) =>
      f.path.toLowerCase() === cleanName || f.path.toLowerCase().endsWith(`/${cleanName}`),
  );
}

export function resolveHtmlTargetFromFiles(
  files: WorkspaceFile[],
  baseHtmlPath: string,
  rawHref: string,
): { file?: WorkspaceFile; hash: string } {
  const hashIdx = rawHref.indexOf('#');
  const hash = hashIdx >= 0 ? rawHref.slice(hashIdx) : '';
  const withoutHash = hashIdx >= 0 ? rawHref.slice(0, hashIdx) : rawHref;
  const cleaned = withoutHash.split('?')[0].trim();
  const htmlFiles = files.filter((f) => !f.isBinary && /\.html?$/i.test(f.path));

  if (!cleaned) {
    const current =
      htmlFiles.find((f) => f.path.toLowerCase() === baseHtmlPath.toLowerCase()) ||
      htmlFiles[0];
    return { file: current, hash };
  }

  if (/^(https?:|mailto:|tel:|sms:|javascript:|data:|blob:|\/\/)/i.test(cleaned)) {
    return { file: undefined, hash };
  }

  const candidates: string[] = [];
  if (cleaned === '/') {
    candidates.push('index.html', 'index.htm');
  } else {
    const resolved = resolveRelativeAssetPath(baseHtmlPath, cleaned);
    if (resolved) {
      if (cleaned.endsWith('/')) {
        candidates.push(`${resolved}/index.html`, `${resolved}/index.htm`);
      } else if (/\.html?$/i.test(resolved)) {
        candidates.push(resolved);
      } else {
        candidates.push(
          `${resolved}.html`,
          `${resolved}.htm`,
          `${resolved}/index.html`,
          `${resolved}/index.htm`,
          resolved,
        );
      }
    }
  }

  for (const cand of candidates) {
    const lower = cand.toLowerCase();
    const exact = htmlFiles.find((f) => f.path.toLowerCase() === lower);
    if (exact) return { file: exact, hash };
  }

  // Fallback for sites packaged inside a root directory (e.g. my-site/about.html)
  const stripped = cleaned.replace(/^(\.\/|\/)+/, '').replace(/\/+$/, '');
  const fallbackCandidates = !stripped
    ? ['index.html', 'index.htm']
    : /\.html?$/i.test(stripped)
      ? [stripped]
      : [`${stripped}.html`, `${stripped}.htm`, `${stripped}/index.html`, `${stripped}/index.htm`];

  for (const cand of fallbackCandidates) {
    const lower = cand.toLowerCase();
    const suffixMatch = htmlFiles.find(
      (f) => f.path.toLowerCase() === lower || f.path.toLowerCase().endsWith(`/${lower}`),
    );
    if (suffixMatch) return { file: suffixMatch, hash };
  }

  return { file: undefined, hash };
}

function inlineCssAssetUrls(
  cssContent: string,
  cssFilePath: string,
  files: WorkspaceFile[],
): string {
  return cssContent.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (full, quote, rawUrl: string) => {
    const target = findMatchingFile(files, cssFilePath, rawUrl);
    if (!target) return full;
    if (target.dataUrl) {
      return `url(${quote || '"'}${target.dataUrl}${quote || '"'})`;
    }
    if (/\.svg$/i.test(target.path) && target.content) {
      return `url("${`data:image/svg+xml;utf8,${encodeURIComponent(target.content)}`}")`;
    }
    return full;
  });
}

function inlineRelativeModuleImports(
  jsContent: string,
  jsFilePath: string,
  files: WorkspaceFile[],
  visited = new Set<string>(),
): string {
  return jsContent.replace(
    /(\b(?:import|export)\b[^;'"`]*?\bfrom\s*|^\s*import\s+)(['"])([^'"]+)\2/gm,
    (full, prefix, quote, spec: string) => {
      if (!spec.startsWith('.') && !spec.startsWith('/')) return full;
      const resolved = findMatchingFile(files, jsFilePath, spec);
      if (!resolved || resolved.isBinary || visited.has(resolved.path)) return full;
      const nextVisited = new Set(visited);
      nextVisited.add(resolved.path);
      const nestedCode = inlineRelativeModuleImports(
        resolved.content,
        resolved.path,
        files,
        nextVisited,
      );
      return `${prefix}${quote}data:text/javascript;charset=utf-8,${encodeURIComponent(nestedCode)}${quote}`;
    },
  );
}

function createPreviewRuntimeScript(basePath: string, initialHash = ''): string {
  const safeBasePath = JSON.stringify(basePath);
  const safeInitialHash = JSON.stringify(initialHash);
  return `<script data-draftline-runtime="true">
(function() {
  var BASE_PATH = ${safeBasePath};
  var INITIAL_HASH = ${safeInitialHash};

  if (!window.process) {
    window.process = { env: { NODE_ENV: 'development' } };
  }

  function formatConsoleArg(arg) {
    if (arg instanceof Error) {
      return arg.stack || arg.message || String(arg);
    }
    if (typeof arg === 'string') return arg;
    try {
      return JSON.stringify(arg);
    } catch (_) {
      return String(arg);
    }
  }

  function emitConsole(level, text) {
    try {
      window.parent.postMessage(
        {
          type: 'draftline-preview-console',
          level: level,
          message: String(text || '').slice(0, 1500),
        },
        '*',
      );
    } catch (_) {}
  }

  ['log', 'info', 'warn', 'error'].forEach(function(level) {
    var orig = console[level];
    if (typeof orig !== 'function') return;
    console[level] = function() {
      try {
        var args = Array.prototype.slice.call(arguments);
        emitConsole(level, args.map(formatConsoleArg).join(' '));
      } catch (_) {}
      return orig.apply(console, arguments);
    };
  });

  window.addEventListener('error', function(event) {
    var msg = event && event.message ? event.message : 'Uncaught script error';
    var loc = event && event.lineno ? ' (line ' + event.lineno + ')' : '';
    emitConsole('error', msg + loc);
  });

  window.addEventListener('unhandledrejection', function(event) {
    var reason = event && event.reason ? formatConsoleArg(event.reason) : 'Unhandled promise rejection';
    emitConsole('error', reason);
  });

  function createMemoryStorage() {
    var store = Object.create(null);
    return {
      getItem: function(key) { return Object.prototype.hasOwnProperty.call(store, String(key)) ? store[String(key)] : null; },
      setItem: function(key, val) { store[String(key)] = String(val); },
      removeItem: function(key) { delete store[String(key)]; },
      clear: function() { store = Object.create(null); },
      key: function(idx) { return Object.keys(store)[idx] || null; },
      get length() { return Object.keys(store).length; }
    };
  }

  try { void window.localStorage.length; } catch (_) {
    try { Object.defineProperty(window, 'localStorage', { value: createMemoryStorage(), configurable: true }); } catch (__) {}
  }
  try { void window.sessionStorage.length; } catch (_) {
    try { Object.defineProperty(window, 'sessionStorage', { value: createMemoryStorage(), configurable: true }); } catch (__) {}
  }

  var virtualPath = '/' + BASE_PATH;
  try {
    var origPush = window.history.pushState.bind(window.history);
    var origReplace = window.history.replaceState.bind(window.history);
    window.history.pushState = function(state, title, url) {
      try { origPush(state, title, url); } catch (_) {
        if (typeof url === 'string') {
          if (url.charAt(0) === '#') {
            try { window.location.hash = url; } catch (__) {}
          } else {
            virtualPath = url;
          }
        }
      }
    };
    window.history.replaceState = function(state, title, url) {
      try { origReplace(state, title, url); } catch (_) {
        if (typeof url === 'string') {
          if (url.charAt(0) === '#') {
            try { window.location.hash = url; } catch (__) {}
          } else {
            virtualPath = url;
          }
        }
      }
    };
  } catch (_) {}

  if (INITIAL_HASH && INITIAL_HASH.length > 1) {
    window.addEventListener('DOMContentLoaded', function() {
      try { window.location.hash = INITIAL_HASH; } catch (_) {}
      var id = INITIAL_HASH.slice(1);
      try { id = decodeURIComponent(id); } catch (_) {}
      var targetEl = document.getElementById(id) || document.getElementsByName(id)[0];
      if (targetEl && targetEl.scrollIntoView) {
        targetEl.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    });
  }

  window.addEventListener('click', function(e) {
    if (e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    var node = e.target;
    if (!node || !node.closest) return;
    var link = node.closest('a[href]');
    if (!link || link.hasAttribute('download')) return;

    var rawHref = (link.getAttribute('href') || '').trim();
    if (!rawHref || /^(mailto:|tel:|sms:|javascript:)/i.test(rawHref)) return;

    if (rawHref.charAt(0) === '#') {
      e.preventDefault();
      if (rawHref === '#') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      var oldUrl = window.location.href;
      try { window.location.hash = rawHref; } catch (_) {}
      var newUrl = window.location.href;
      try {
        window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: oldUrl, newURL: newUrl }));
      } catch (_) {}
      var targetId = rawHref.slice(1);
      try { targetId = decodeURIComponent(targetId); } catch (_) {}
      var anchorEl = document.getElementById(targetId) || document.getElementsByName(targetId)[0];
      if (anchorEl && anchorEl.scrollIntoView) {
        anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    if (/^(https?:)?\\/\\//i.test(rawHref)) {
      e.preventDefault();
      try {
        window.parent.postMessage({ type: 'draftline-preview-external', href: rawHref }, '*');
      } catch (_) {}
      return;
    }

    e.preventDefault();
    try {
      window.parent.postMessage({
        type: 'draftline-preview-navigate',
        href: rawHref,
        basePath: BASE_PATH
      }, '*');
    } catch (_) {}
  }, false);

  window.addEventListener('submit', function(e) {
    if (e.defaultPrevented) return;
    var form = e.target;
    if (!form || !form.getAttribute) return;
    var action = (form.getAttribute('action') || '').trim();
    if (!action || !/^(https?:)?\\/\\//i.test(action)) {
      e.preventDefault();
    }
  }, false);
})();
</${'script'}>`;
}

function injectHeadRuntime(doc: string, basePath: string, initialHash = ''): string {
  const runtimeTag = createPreviewRuntimeScript(basePath, initialHash);
  if (/<head\b[^>]*>/i.test(doc)) {
    return doc.replace(/<head\b[^>]*>/i, (headOpen) => `${headOpen}\n${runtimeTag}`);
  }
  return `${runtimeTag}\n${doc}`;
}

export function buildPreviewSrcDoc(htmlCode: string, cssCode: string, jsCode: string): string {
  const safeCss = cssCode || '';
  const safeJs = (jsCode || '').replace(/<\/script>/gi, '<\\/script>');
  let doc = htmlCode || '<!doctype html><html><head></head><body></body></html>';

  doc = injectHeadRuntime(doc, 'index.html');

  const styleTag = `<style>\n${safeCss}\n</style>`;
  if (/<\/head>/i.test(doc)) {
    doc = doc.replace(/<\/head>/i, `${styleTag}\n</head>`);
  } else {
    doc = `${styleTag}\n${doc}`;
  }

  const scriptTag = `<script>\ntry {\n${safeJs}\n} catch (err) { console.error(err); }\n</script>`;
  if (/<\/body>/i.test(doc)) {
    doc = doc.replace(/<\/body>/i, `${scriptTag}\n</body>`);
  } else {
    doc = `${doc}\n${scriptTag}`;
  }

  return doc;
}

export function buildPreviewFromFiles(
  files: WorkspaceFile[],
  entryPath?: string | null,
  initialHash = '',
): string {
  if (files.length === 0) return '';

  const textFiles = files.filter((f) => !f.isBinary);
  const htmlCandidates = textFiles
    .filter((f) => /\.html?$/i.test(f.path))
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length);

  const requestedHtml = entryPath
    ? htmlCandidates.find((f) => f.path.toLowerCase() === entryPath.toLowerCase())
    : undefined;

  const primaryHtml =
    requestedHtml ||
    htmlCandidates.find((f) => f.path.toLowerCase() === 'index.html') ||
    htmlCandidates.find((f) => f.path.toLowerCase().endsWith('/index.html')) ||
    htmlCandidates[0];

  if (!primaryHtml) {
    const { cssCode, jsCode } = derivePrimaryCodeFromFiles(files);
    return buildPreviewSrcDoc(
      '<!doctype html><html><head></head><body><main style="padding:32px;font-family:system-ui,sans-serif"><h1>Preview</h1><p>Add an HTML file to render your site layout.</p></main></body></html>',
      cssCode,
      jsCode,
    );
  }

  let doc = primaryHtml.content;
  const baseDirPath = primaryHtml.path;
  let inlinedCssFromLink = false;
  let inlinedJsFromScript = false;

  // Replace relative <link rel="stylesheet" href="..."> tags with inlined CSS + inlined CSS url(...) assets
  doc = doc.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
    (fullMatch, href: string) => {
      const target = findMatchingFile(files, baseDirPath, href);
      if (target && !target.isBinary) {
        inlinedCssFromLink = true;
        const resolvedCss = inlineCssAssetUrls(target.content, target.path, files);
        return `<style>\n${resolvedCss}\n</style>`;
      }
      return fullMatch;
    },
  );
  doc = doc.replace(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']stylesheet["'][^>]*\/?>/gi,
    (fullMatch, href: string) => {
      const target = findMatchingFile(files, baseDirPath, href);
      if (target && !target.isBinary) {
        inlinedCssFromLink = true;
        const resolvedCss = inlineCssAssetUrls(target.content, target.path, files);
        return `<style>\n${resolvedCss}\n</style>`;
      }
      return fullMatch;
    },
  );

  // Also resolve asset url(...) inside existing <style> blocks
  doc = doc.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_full, attrs, body) => {
    return `<style${attrs}>${inlineCssAssetUrls(body, baseDirPath, files)}</style>`;
  });

  // Replace relative <script src="..."></script> tags with inlined JS;
  // Move deferred or module scripts to end of <body> so DOM elements exist before execution.
  const bodyOpenIdx = doc.search(/<body\b/i);
  const deferredBodyScripts: string[] = [];

  doc = doc.replace(
    /<script\b([^>]*)src=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (fullMatch, preAttrs: string, src: string, postAttrs: string, offset: number) => {
      const target = findMatchingFile(files, baseDirPath, src);
      if (!target || target.isBinary) return fullMatch;

      inlinedJsFromScript = true;
      const combinedAttrs = `${preAttrs} ${postAttrs}`;
      const isModule = /\btype\s*=\s*["']module["']/i.test(combinedAttrs);
      const isDeferred =
        /\bdefer\b/i.test(combinedAttrs) ||
        /\basync\b/i.test(combinedAttrs) ||
        isModule ||
        (bodyOpenIdx !== -1 && offset < bodyOpenIdx);

      const scriptSource = isModule
        ? inlineRelativeModuleImports(target.content, target.path, files)
        : target.content;
      const safeJs = scriptSource.replace(/<\/script>/gi, '<\\/script>');
      const usesModuleSyntax =
        isModule && /\b(import|export)\b/.test(scriptSource);

      const builtScript = usesModuleSyntax
        ? `<script type="module">\n${safeJs}\n</script>`
        : `<script>\ntry {\n${safeJs}\n} catch (err) { console.error(err); }\n</script>`;

      if (isDeferred) {
        deferredBodyScripts.push(builtScript);
        return '';
      }
      return builtScript;
    },
  );

  if (deferredBodyScripts.length > 0) {
    const joinedScripts = deferredBodyScripts.join('\n');
    doc = /<\/body>/i.test(doc)
      ? doc.replace(/<\/body>/i, `${joinedScripts}\n</body>`)
      : `${doc}\n${joinedScripts}`;
  }

  // Replace relative asset src="..." / poster="..." (images / svgs) with data URLs
  doc = doc.replace(/(\b(?:src|poster)=["'])([^"']+)(["'])/gi, (fullMatch, pre, ref, post) => {
    const target = findMatchingFile(files, baseDirPath, ref);
    if (!target) return fullMatch;
    if (target.dataUrl) {
      return `${pre}${target.dataUrl}${post}`;
    }
    if (/\.svg$/i.test(target.path) && target.content) {
      return `${pre}data:image/svg+xml;utf8,${encodeURIComponent(target.content)}${post}`;
    }
    return fullMatch;
  });

  // Fallback inject primary CSS/JS only if HTML didn't link them explicitly
  const { cssCode, jsCode } = derivePrimaryCodeFromFiles(files);
  if (!inlinedCssFromLink && cssCode.trim()) {
    const styleTag = `<style>\n${inlineCssAssetUrls(cssCode, baseDirPath, files)}\n</style>`;
    doc = /<\/head>/i.test(doc)
      ? doc.replace(/<\/head>/i, `${styleTag}\n</head>`)
      : `${styleTag}\n${doc}`;
  }
  if (!inlinedJsFromScript && jsCode.trim()) {
    const safeJs = jsCode.replace(/<\/script>/gi, '<\\/script>');
    const scriptTag = `<script>\ntry {\n${safeJs}\n} catch (err) { console.error(err); }\n</script>`;
    doc = /<\/body>/i.test(doc)
      ? doc.replace(/<\/body>/i, `${scriptTag}\n</body>`)
      : `${doc}\n${scriptTag}`;
  }

  // Inject runtime shim at top of <head> for safe storage, history, hash tabs, and multi-page nav
  doc = injectHeadRuntime(doc, baseDirPath, initialHash);

  return doc;
}

export interface PreviewBundleErrorItem {
  file: string;
  line: number;
  column: number;
  text: string;
}

export interface PreviewBundleSuccessPayload {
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

export function needsPreviewBundle(files: WorkspaceFile[]): boolean {
  const hasTsxOrJsx = files.some(
    (f) => !f.isBinary && /\.(tsx|jsx)$/i.test(f.path),
  );
  if (hasTsxOrJsx) return true;

  const hasNonConfigTs = files.some(
    (f) =>
      !f.isBinary &&
      /\.ts$/i.test(f.path) &&
      !/\.d\.ts$/i.test(f.path) &&
      !/(^|\/)(vite|tailwind|postcss|vitest|playwright|next)\.config\.ts$/i.test(f.path),
  );
  if (hasNonConfigTs) return true;

  return files.some(
    (f) =>
      !f.isBinary &&
      /\.html?$/i.test(f.path) &&
      /<script\b[^>]*type=["']module["'][^>]*src=["'][^"']+["']/i.test(f.content),
  );
}

function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildBundledErrorPreviewHtml(errors: PreviewBundleErrorItem[]): string {
  const items = errors
    .slice(0, 6)
    .map(
      (err) =>
        `<div class="err-card"><div class="err-loc">${escapeHtmlText(err.file)}:${err.line}:${err.column}</div><pre class="err-msg">${escapeHtmlText(err.text)}</pre></div>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Preview Build Error</title>
  <style>
    body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: #fafafa; color: #18181b; padding: 32px 24px; }
    .wrap { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #fecaca; border-radius: 10px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }
    .title { font-size: 14px; font-weight: 600; color: #b91c1c; margin: 0 0 6px; }
    .sub { font-size: 12px; color: #71717a; margin: 0 0 16px; }
    .err-card { background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 12px; margin-bottom: 10px; }
    .err-loc { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; color: #991b1b; font-weight: 600; margin-bottom: 6px; }
    .err-msg { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; color: #450a0a; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1 class="title">Preview Build Error</h1>
    <p class="sub">Fix the issue in your workspace code to resume live previewing.</p>
    ${items}
  </div>
</body>
</html>`;
}

export function buildBundledPreviewHtml(
  files: WorkspaceFile[],
  bundle: PreviewBundleSuccessPayload,
  initialHash = '',
): string {
  const baseDirPath = bundle.bundledFromHtml || 'index.html';
  const baseHtmlFile = files.find(
    (f) => !f.isBinary && f.path.toLowerCase() === baseDirPath.toLowerCase(),
  );

  let doc =
    baseHtmlFile?.content ||
    '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>Workspace Preview</title>\n</head>\n<body>\n  <div id="root"></div>\n</body>\n</html>';

  // Ensure <head> and <body> exist
  if (!/<head\b/i.test(doc)) {
    doc = doc.replace(/<html\b[^>]*>/i, (m) => `${m}\n<head></head>`);
  }
  if (!/<body\b/i.test(doc)) {
    doc = doc.replace(/<\/head>/i, `</head>\n<body><div id="root"></div></body>`);
  }

  // Remove any existing importmap (we inject our complete pinned importmap)
  doc = doc.replace(/<script\b[^>]*type=["']importmap["'][^>]*>[\s\S]*?<\/script>/gi, '');

  // Strip local module <script src="..."> tags that were compiled into bundle.jsCode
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
      const target = findMatchingFile(files, baseDirPath, src);
      if (target && !target.isBinary) {
        const safeJs = target.content.replace(/<\/script>/gi, '<\\/script>');
        return `<script>\ntry {\n${safeJs}\n} catch (err) { console.error(err); }\n</script>`;
      }
      return full;
    },
  );

  // Strip local stylesheets already compiled into bundle.cssCode
  doc = doc.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
    (full, href: string) => {
      if (/^(https?:)?\/\//i.test(href.trim())) return full;
      const target = findMatchingFile(files, baseDirPath, href);
      return target ? '' : full;
    },
  );
  doc = doc.replace(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']stylesheet["'][^>]*\/?>/gi,
    (full, href: string) => {
      if (/^(https?:)?\/\//i.test(href.trim())) return full;
      const target = findMatchingFile(files, baseDirPath, href);
      return target ? '' : full;
    },
  );

  // Resolve relative image / icon / poster attributes
  doc = doc.replace(/(\b(?:src|poster|href)=["'])([^"']+)(["'])/gi, (full, pre, ref, post) => {
    const target = findMatchingFile(files, baseDirPath, ref);
    if (!target) return full;
    if (target.dataUrl) return `${pre}${target.dataUrl}${post}`;
    if (/\.svg$/i.test(target.path) && target.content) {
      return `${pre}data:image/svg+xml;utf8,${encodeURIComponent(target.content)}${post}`;
    }
    return full;
  });

  // Inject importmap FIRST in <head>, followed by runtime shim, optional Tailwind CDN, and CSS
  const importMapTag = `<script type="importmap">\n${JSON.stringify({ imports: bundle.importMap }, null, 2)}\n</script>`;
  const runtimeTag = createPreviewRuntimeScript(baseDirPath, initialHash);
  const tailwindTag =
    bundle.usesTailwind && !/cdn\.tailwindcss\.com/i.test(doc)
      ? `<script src="https://cdn.tailwindcss.com"></script>`
      : '';
  const bundledCssTag = bundle.cssCode.trim()
    ? `<style data-draftline-bundled="true">\n${inlineCssAssetUrls(bundle.cssCode, baseDirPath, files)}\n</style>`
    : '';

  const headTopInject = [importMapTag, runtimeTag, tailwindTag].filter(Boolean).join('\n');
  if (/<head\b[^>]*>/i.test(doc)) {
    doc = doc.replace(/<head\b[^>]*>/i, (headOpen) => `${headOpen}\n${headTopInject}`);
  } else {
    doc = `${headTopInject}\n${doc}`;
  }

  if (bundledCssTag) {
    doc = /<\/head>/i.test(doc)
      ? doc.replace(/<\/head>/i, `${bundledCssTag}\n</head>`)
      : `${bundledCssTag}\n${doc}`;
  }

  const safeModuleJs = bundle.jsCode.replace(/<\/script>/gi, '<\\/script>');
  const moduleTag = `<script type="module" data-draftline-bundled="true">\n${safeModuleJs}\n</script>`;
  doc = /<\/body>/i.test(doc)
    ? doc.replace(/<\/body>/i, `${moduleTag}\n</body>`)
    : `${doc}\n${moduleTag}`;

  return doc;
}

function prepareExportHtml(htmlCode: string, hasCss: boolean, hasJs: boolean): string {
  let doc =
    htmlCode ||
    '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>Website Project</title>\n</head>\n<body>\n</body>\n</html>';

  if (hasCss && !/styles\.css/i.test(doc)) {
    if (/<\/head>/i.test(doc)) {
      doc = doc.replace(/<\/head>/i, '  <link rel="stylesheet" href="./styles.css" />\n</head>');
    } else {
      doc = `<link rel="stylesheet" href="./styles.css" />\n${doc}`;
    }
  }

  if (hasJs && !/script\.js/i.test(doc)) {
    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, '  <script src="./script.js"></script>\n</body>');
    } else {
      doc = `${doc}\n<script src="./script.js"></script>`;
    }
  }

  return doc;
}

export function buildHostingConfigFiles(): Array<{ path: string; content: string }> {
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

export async function extractWorkspaceZipFile(file: File): Promise<{
  projectName: string;
  files: WorkspaceFile[];
}> {
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files).filter((entry) => {
    if (entry.dir) return false;
    const norm = normalizeWorkspacePath(entry.name);
    return !isIgnoredRepoOrBundlePath(norm);
  });

  if (entries.length === 0) {
    throw new Error('That ZIP archive does not contain any readable files.');
  }

  const loadedFiles: WorkspaceFile[] = [];
  for (const entry of entries.slice(0, 120)) {
    const cleanPath = normalizeWorkspacePath(entry.name);
    if (!cleanPath) continue;

    if (isTextWorkspaceFile(cleanPath)) {
      const content = (await entry.async('string')).slice(0, 250000);
      loadedFiles.push({ path: cleanPath, content, isBinary: false });
    } else {
      const mimeType = getBinaryMimeType(cleanPath);
      if (mimeType) {
        const buf = await entry.async('arraybuffer');
        if (buf.byteLength <= 2_500_000) {
          loadedFiles.push({
            path: cleanPath,
            content: '',
            isBinary: true,
            mimeType,
            dataUrl: arrayBufferToDataUrl(buf, mimeType),
          });
        }
      }
    }
  }

  if (loadedFiles.length === 0) {
    throw new Error('No supported website or code files found inside that ZIP archive.');
  }

  const baseName =
    file.name.replace(/\.zip$/i, '').replace(/[-_]+/g, ' ').trim() || 'Uploaded Site';

  return {
    projectName: baseName,
    files: loadedFiles,
  };
}

export async function readBrowserFileList(fileList: FileList | File[]): Promise<{
  projectName: string;
  files: WorkspaceFile[];
}> {
  const rawFiles = Array.from(fileList);
  const loaded: WorkspaceFile[] = [];
  let folderRoot = '';

  for (const file of rawFiles.slice(0, 120)) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const cleanPath = normalizeWorkspacePath(rel || file.name);
    if (!cleanPath || isIgnoredRepoOrBundlePath(cleanPath)) continue;

    if (rel && !folderRoot && rel.includes('/')) {
      folderRoot = rel.split('/')[0];
    }

    if (isTextWorkspaceFile(cleanPath) || file.type.startsWith('text/')) {
      const content = (await file.text()).slice(0, 250000);
      loaded.push({ path: cleanPath, content, isBinary: false });
    } else {
      const mimeType = getBinaryMimeType(cleanPath) || (file.type || null);
      if (mimeType && file.size <= 2_500_000) {
        const buf = await file.arrayBuffer();
        loaded.push({
          path: cleanPath,
          content: '',
          isBinary: true,
          mimeType,
          dataUrl: arrayBufferToDataUrl(buf, mimeType),
        });
      }
    }
  }

  if (loaded.length === 0) {
    throw new Error('No readable files detected in selection.');
  }

  const inferredName = folderRoot
    ? folderRoot.replace(/[-_]+/g, ' ').trim()
    : loaded[0].path.split('/').pop()?.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() ||
      'Uploaded Site';

  return {
    projectName: inferredName || 'Uploaded Site',
    files: loaded,
  };
}

export async function extractCodeFromZipFile(file: File): Promise<{
  projectName: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  detectedFiles: string[];
}> {
  const { projectName, files } = await extractWorkspaceZipFile(file);
  const { htmlCode, cssCode, jsCode } = derivePrimaryCodeFromFiles(files);
  if (!htmlCode && !cssCode && !jsCode) {
    throw new Error('No .html, .css, or .js files found inside that ZIP archive.');
  }
  return {
    projectName,
    htmlCode:
      htmlCode || '<!doctype html><html><head><title>Uploaded Site</title></head><body></body></html>',
    cssCode,
    jsCode,
    detectedFiles: files.map((f) => f.path),
  };
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function addWorkspaceFilesToZip(zip: JSZip, files: WorkspaceFile[], folders?: string[]) {
  if (folders && folders.length > 0) {
    for (const folderPath of folders) {
      const cleanDir = normalizeWorkspacePath(folderPath);
      if (cleanDir) {
        zip.folder(cleanDir);
      }
    }
  }
  for (const file of files) {
    if (file.isBinary && file.dataUrl && file.dataUrl.includes(',')) {
      const base64 = file.dataUrl.split(',')[1];
      zip.file(file.path, base64, { base64: true });
    } else if (!file.isBinary) {
      zip.file(file.path, file.content);
    }
  }
}

export async function downloadSingleFile(file: WorkspaceFile): Promise<void> {
  const baseName = file.path.split('/').pop() || 'file.txt';
  if (file.isBinary && file.dataUrl) {
    const res = await fetch(file.dataUrl);
    const blob = await res.blob();
    triggerBlobDownload(blob, baseName);
    return;
  }
  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, baseName);
}

export async function downloadSingleFileAsZip(file: WorkspaceFile): Promise<void> {
  const zip = new JSZip();
  const baseName = file.path.split('/').pop() || 'file';
  addWorkspaceFilesToZip(zip, [file]);
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${baseName}.zip`);
}

export async function downloadFolderAsZip(params: {
  folderPath: string;
  files: WorkspaceFile[];
  folders?: string[];
}): Promise<number> {
  const cleanFolder = normalizeWorkspacePath(params.folderPath);
  const folderName = cleanFolder.split('/').pop() || 'folder';
  const prefix = `${cleanFolder.toLowerCase()}/`;

  const matchedFiles = params.files.filter((f) => f.path.toLowerCase().startsWith(prefix));
  const matchedFolders = (params.folders || []).filter((d) => {
    const low = normalizeWorkspacePath(d).toLowerCase();
    return low === cleanFolder.toLowerCase() || low.startsWith(prefix);
  });

  const zip = new JSZip();
  const rootPrefixToStrip = cleanFolder.includes('/')
    ? cleanFolder.slice(0, cleanFolder.lastIndexOf('/') + 1)
    : '';

  const relativePath = (p: string) =>
    rootPrefixToStrip && p.toLowerCase().startsWith(rootPrefixToStrip.toLowerCase())
      ? p.slice(rootPrefixToStrip.length)
      : p;

  zip.folder(folderName);
  for (const dir of matchedFolders) {
    const rel = normalizeWorkspacePath(relativePath(dir));
    if (rel) zip.folder(rel);
  }
  for (const file of matchedFiles) {
    const rel = normalizeWorkspacePath(relativePath(file.path));
    if (!rel) continue;
    if (file.isBinary && file.dataUrl && file.dataUrl.includes(',')) {
      const base64 = file.dataUrl.split(',')[1];
      zip.file(rel, base64, { base64: true });
    } else if (!file.isBinary) {
      zip.file(rel, file.content);
    }
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${folderName}.zip`);
  return matchedFiles.length;
}

export async function downloadCleanWorkspaceZip(params: {
  zipFileName: string;
  files: WorkspaceFile[];
  folders?: string[];
}): Promise<void> {
  const zip = new JSZip();
  addWorkspaceFilesToZip(zip, params.files, params.folders);
  const blob = await zip.generateAsync({ type: 'blob' });
  const cleanZip = params.zipFileName.replace(/\.zip$/i, '') || 'workspace-files';
  triggerBlobDownload(blob, `${cleanZip}.zip`);
}

export function normalizeCustomDomain(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/[^a-z0-9.-]/g, '');
  return cleaned;
}

function buildDomainSeoFiles(
  customDomain: string | undefined,
  files?: WorkspaceFile[],
): Array<{ path: string; content: string }> {
  const domain = customDomain ? normalizeCustomDomain(customDomain) : '';
  if (!domain || !domain.includes('.')) return [];

  const htmlPages = (files || [])
    .filter((f) => !f.isBinary && /\.html?$/i.test(f.path))
    .map((f) => (f.path.toLowerCase() === 'index.html' ? '' : f.path));

  const uniquePaths = Array.from(new Set(htmlPages.length > 0 ? htmlPages : ['']));
  const today = new Date().toISOString().slice(0, 10);
  const urlEntries = uniquePaths
    .map(
      (p) =>
        `  <url>\n    <loc>https://${domain}/${p}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`,
    )
    .join('\n');

  return [
    { path: 'CNAME', content: `${domain}\n` },
    {
      path: 'robots.txt',
      content: `User-agent: *\nAllow: /\nSitemap: https://${domain}/sitemap.xml\n`,
    },
    {
      path: 'sitemap.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlEntries}\n</urlset>\n`,
    },
  ];
}

export async function downloadHostingerZip(params: {
  slug: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: WorkspaceFile[];
  folders?: string[];
  customDomain?: string;
}): Promise<void> {
  const zip = new JSZip();
  if (params.files && params.files.length > 0) {
    addWorkspaceFilesToZip(zip, params.files, params.folders);
  } else {
    const hasCss = params.cssCode.trim().length > 0;
    const hasJs = params.jsCode.trim().length > 0;
    zip.file('index.html', prepareExportHtml(params.htmlCode, hasCss, hasJs));
    if (hasCss) zip.file('styles.css', params.cssCode);
    if (hasJs) zip.file('script.js', params.jsCode);
  }
  const htaccess = buildHostingConfigFiles().find((f) => f.path === '.htaccess');
  if (htaccess && !params.files?.some((f) => f.path === '.htaccess')) {
    zip.file('.htaccess', htaccess.content);
  }
  for (const seoFile of buildDomainSeoFiles(params.customDomain, params.files)) {
    if (!params.files?.some((f) => f.path.toLowerCase() === seoFile.path.toLowerCase())) {
      zip.file(seoFile.path, seoFile.content);
    }
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${params.slug || 'site'}-hostinger-public_html.zip`);
}

export async function downloadProjectZip(params: {
  title: string;
  slug: string;
  authorName: string;
  licenseType: string;
  licenseKey?: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: WorkspaceFile[];
  folders?: string[];
  isModified?: boolean;
  includeHostingConfigs?: boolean;
  customDomain?: string;
}): Promise<void> {
  const zip = new JSZip();
  const includeHosting = params.includeHostingConfigs !== false;

  if (params.files && params.files.length > 0) {
    addWorkspaceFilesToZip(zip, params.files, params.folders);
  } else {
    const hasCss = params.cssCode.trim().length > 0;
    const hasJs = params.jsCode.trim().length > 0;
    zip.file('index.html', prepareExportHtml(params.htmlCode, hasCss, hasJs));
    if (hasCss) zip.file('styles.css', params.cssCode);
    if (hasJs) zip.file('script.js', params.jsCode);
  }

  if (includeHosting) {
    for (const cfg of buildHostingConfigFiles()) {
      if (!params.files?.some((f) => f.path.toLowerCase() === cfg.path.toLowerCase())) {
        zip.file(cfg.path, cfg.content);
      }
    }
  }

  for (const seoFile of buildDomainSeoFiles(params.customDomain, params.files)) {
    if (!params.files?.some((f) => f.path.toLowerCase() === seoFile.path.toLowerCase())) {
      zip.file(seoFile.path, seoFile.content);
    }
  }

  if (!params.files?.some((f) => f.path.toLowerCase() === 'readme.md')) {
    const readme = [
      `# ${params.title}`,
      ``,
      `Author: ${params.authorName}`,
      `License: ${params.licenseType}`,
      params.licenseKey ? `License Key: ${params.licenseKey}` : `Distribution: Personal Use`,
      params.isModified ? `Build Note: Includes your custom browser edits from Draftline Workspace.` : '',
      ``,
      `## Running Locally`,
      `1. Extract this folder anywhere on your computer.`,
      `2. Open your entry HTML file in your browser, or run a local server (e.g. \`npx serve .\`).`,
      includeHosting
        ? `\n## Hosting Ready\nIncludes \`netlify.toml\` (Netlify), \`vercel.json\` (Vercel), \`_headers\` (Cloudflare Pages), \`firebase.json\` (Firebase Hosting), and \`.htaccess\` (Hostinger) for instant deployment.`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    zip.file('README.md', readme);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${params.slug}${params.isModified ? '-modified' : ''}.zip`);
}

export function buildPublishableSitePayload(
  files: WorkspaceFile[],
  siteTitle: string,
): {
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  stackLabel: string;
} {
  const textFiles = files.filter((f) => !f.isBinary);
  const { htmlCode: primaryHtml, cssCode: primaryCss, jsCode: primaryJs } =
    derivePrimaryCodeFromFiles(files);

  const cssFiles = textFiles.filter((f) => /\.css$/i.test(f.path));
  const jsFiles = textFiles.filter(
    (f) =>
      /\.(m?js|jsx|ts|tsx)$/i.test(f.path) &&
      !/(^|\/)(vite|tailwind|postcss|vitest|playwright|next)\.config\./i.test(f.path),
  );

  const combinedCss =
    cssFiles.length > 1
      ? cssFiles.map((f) => `/* ${f.path} */\n${f.content}`).join('\n\n')
      : primaryCss;

  const plainJsFiles = textFiles.filter((f) => /\.m?js$/i.test(f.path));
  const combinedJs =
    plainJsFiles.length > 1
      ? plainJsFiles.map((f) => `// ${f.path}\n${f.content}`).join('\n\n')
      : primaryJs;

  let resolvedHtml = primaryHtml.trim();
  const hasMultiplePagesOrAssets =
    files.some((f) => f.isBinary) ||
    textFiles.some((f) => f.path.includes('/')) ||
    cssFiles.length > 1 ||
    plainJsFiles.length > 1;

  if (resolvedHtml && hasMultiplePagesOrAssets) {
    // Inline local CSS/JS/assets into HTML when multi-folder/asset references exist so catalog cards render identically
    const built = buildPreviewFromFiles(files);
    if (built.trim()) {
      resolvedHtml = built;
    }
  }

  if (!resolvedHtml) {
    const safeTitle = escapeHtmlText(siteTitle.trim() || 'Workspace Project');
    const fileItems = files
      .slice(0, 20)
      .map((f) => `<li><code>${escapeHtmlText(f.path)}</code></li>`)
      .join('');
    resolvedHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;max-width:720px;margin:64px auto;padding:0 24px;color:#18181b;">
  <h1 style="font-size:28px;margin:0 0 12px;">${safeTitle}</h1>
  <p style="color:#52525b;line-height:1.6;">Published directly from Draftline Workspace.</p>
  ${fileItems ? `<ul style="margin-top:20px;line-height:1.8;">${fileItems}</ul>` : ''}
</body>
</html>`;
  }

  const hasReactOrTs = jsFiles.some((f) => /\.(tsx?|jsx)$/i.test(f.path));
  const hasPython = textFiles.some((f) => /\.pyw?$/i.test(f.path));
  const hasTailwind =
    /tailwindcss|cdn\.tailwindcss\.com/i.test(resolvedHtml) ||
    /@tailwind\s+/i.test(combinedCss);

  let stackLabel = 'HTML · CSS · JS';
  if (hasReactOrTs && hasTailwind) stackLabel = 'React · TS · Tailwind';
  else if (hasReactOrTs) stackLabel = 'React · TypeScript';
  else if (hasTailwind) stackLabel = 'HTML · Tailwind CSS';
  else if (hasPython) stackLabel = 'Python · Web';
  else if (!combinedCss.trim() && !combinedJs.trim()) stackLabel = 'HTML5 · Static';

  return {
    htmlCode: resolvedHtml.slice(0, 200000),
    cssCode: (hasMultiplePagesOrAssets && primaryHtml.trim() ? '' : combinedCss).slice(0, 100000),
    jsCode: (hasMultiplePagesOrAssets && primaryHtml.trim() ? '' : combinedJs).slice(0, 100000),
    stackLabel: stackLabel.slice(0, 40),
  };
}

export function buildLocalNodeServerFiles(projectName = 'local-web-project'): {
  serverJs: string;
  packageJson: string;
  readmeMd: string;
} {
  const safePkgName = slugify(projectName).slice(0, 50) || 'local-web-project';

  const serverJs = `import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname;
const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function resolveSafeFile(urlPath) {
  let cleanUrlPath = '/';
  try {
    cleanUrlPath = decodeURIComponent((urlPath || '/').split('?')[0]);
  } catch {
    return null;
  }
  const rel = cleanUrlPath.replace(/^\\/+/, '');
  const candidates = rel
    ? [rel, rel + '.html', path.join(rel, 'index.html')]
    : ['index.html'];

  for (const candidate of candidates) {
    const resolved = path.resolve(ROOT_DIR, candidate);
    if (resolved !== ROOT_DIR && !resolved.startsWith(ROOT_DIR + path.sep)) {
      continue;
    }
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      return resolved;
    }
  }
  return null;
}

const server = http.createServer((req, res) => {
  const targetFile = resolveSafeFile(req.url || '/');
  if (!targetFile) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  const ext = path.extname(targetFile).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(targetFile).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(\`Local Node.js server running at http://localhost:\${PORT}\`);
});
`;

  const packageJson =
    JSON.stringify(
      {
        name: safePkgName,
        version: '1.0.0',
        private: true,
        type: 'module',
        scripts: {
          start: 'node server.js',
          dev: 'node server.js',
        },
      },
      null,
      2,
    ) + '\n';

  const readmeMd = [
    `# ${projectName}`,
    ``,
    `## Run Locally with Node.js`,
    `1. Make sure Node.js (v18+) is installed.`,
    `2. Open a terminal inside this folder and run:`,
    `   \`\`\`bash`,
    `   node server.js`,
    `   \`\`\``,
    `3. Open http://localhost:3000 in your browser.`,
  ].join('\n');

  return { serverJs, packageJson, readmeMd };
}

export async function downloadLocalNodeServerZip(params: {
  title: string;
  slug: string;
  files: WorkspaceFile[];
  folders?: string[];
}): Promise<void> {
  const zip = new JSZip();
  addWorkspaceFilesToZip(zip, params.files, params.folders);

  const starter = buildLocalNodeServerFiles(params.title || params.slug);
  if (!params.files.some((f) => f.path.toLowerCase() === 'server.js')) {
    zip.file('server.js', starter.serverJs);
  }
  if (!params.files.some((f) => f.path.toLowerCase() === 'package.json')) {
    zip.file('package.json', starter.packageJson);
  }
  if (!params.files.some((f) => f.path.toLowerCase() === 'readme.md')) {
    zip.file('README.md', starter.readmeMd);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${params.slug || 'site'}-local-node-server.zip`);
}




