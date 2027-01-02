import JSZip from 'jszip';
import { ProjectItem, WorkspaceFile } from '../types';
import {
  buildTailwindCdnTag,
  detectTailwindDarkMode,
  type TailwindDarkModeStrategy,
} from './virtualPreviewBundler';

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
  'vue',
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
  'pyi',
  'java',
  'c',
  'h',
  'cpp',
  'cc',
  'cxx',
  'hpp',
  'hh',
  'hxx',
  'sql',
  'sh',
  'bash',
  'zsh',
  'mts',
  'cts',
  'markdown',
  'log',
  'gltf',
  'obj',
  'mtl',
  'dae',
  'glsl',
  'vert',
  'frag',
  'wgsl',
]);

const BINARY_MIME_MAP: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  cur: 'image/x-icon',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  avif: 'image/avif',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  eot: 'application/vnd.ms-fontobject',
  glb: 'model/gltf-binary',
  bin: 'application/octet-stream',
  stl: 'model/stl',
  fbx: 'application/octet-stream',
  usdz: 'model/vnd.usdz+zip',
  ply: 'application/octet-stream',
  '3mf': 'model/3mf',
  bvh: 'application/octet-stream',
  vrm: 'model/gltf-binary',
  ktx2: 'image/ktx2',
  basis: 'application/octet-stream',
  hdr: 'application/octet-stream',
  exr: 'application/octet-stream',
  wasm: 'application/wasm',
  lottie: 'application/zip',
  riv: 'application/octet-stream',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  m4v: 'video/mp4',
  ogv: 'video/ogg',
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

function arrayBufferToDataUrlSync(buffer: ArrayBuffer, mimeType: string): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return `data:${mimeType};base64,${btoa(chunks.join(''))}`;
}

async function blobToDataUrl(blob: Blob, mimeType: string): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        if (mimeType && res.startsWith('data:application/octet-stream;')) {
          resolve(`data:${mimeType};${res.slice('data:application/octet-stream;'.length)}`);
        } else if (mimeType && res.startsWith('data:;')) {
          resolve(`data:${mimeType};${res.slice('data:;'.length)}`);
        } else {
          resolve(res);
        }
      };
      reader.onerror = () => reject(reader.error || new Error('Failed to read binary file.'));
      reader.readAsDataURL(blob);
    });
  }
  const buf = await blob.arrayBuffer();
  return arrayBufferToDataUrlSync(buf, mimeType);
}

async function arrayBufferToDataUrl(buffer: ArrayBuffer, mimeType: string): Promise<string> {
  if (typeof FileReader !== 'undefined' && typeof Blob !== 'undefined') {
    return blobToDataUrl(new Blob([buffer], { type: mimeType }), mimeType);
  }
  return arrayBufferToDataUrlSync(buffer, mimeType);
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

function safeDecodeUriPath(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function detectProjectRootDir(
  files: WorkspaceFile[],
  entryPath?: string | null,
): string {
  const normalizedPaths = files
    .map((f) => normalizeWorkspacePath(f.path))
    .filter(Boolean);
  if (normalizedPaths.length === 0) return '';

  const firstSegments = new Set<string>();
  let allInsideSubdir = true;
  for (const p of normalizedPaths) {
    const slashIdx = p.indexOf('/');
    if (slashIdx === -1) {
      allInsideSubdir = false;
      break;
    }
    firstSegments.add(p.slice(0, slashIdx).toLowerCase());
  }

  if (allInsideSubdir && firstSegments.size === 1) {
    const first = normalizedPaths[0];
    return first.slice(0, first.indexOf('/'));
  }

  // If any HTML entry sits at workspace root, workspace root is the project root
  const hasRootHtml = normalizedPaths.some((p) => !p.includes('/') && /\.html?$/i.test(p));
  if (hasRootHtml) return '';

  // Prefer the shallowest index.html directory (so subpage navigation like Frontend/pages/about.html stays rooted at Frontend)
  const indexHtmlPaths = normalizedPaths
    .filter((p) => /(?:^|\/)index\.html?$/i.test(p))
    .sort((a, b) => a.split('/').length - b.split('/').length);
  if (indexHtmlPaths.length > 0 && indexHtmlPaths[0].includes('/')) {
    return indexHtmlPaths[0].slice(0, indexHtmlPaths[0].lastIndexOf('/'));
  }

  const targetEntry = entryPath
    ? normalizedPaths.find((p) => p.toLowerCase() === normalizeWorkspacePath(entryPath).toLowerCase())
    : normalizedPaths.find((p) => /\.html?$/i.test(p));

  if (targetEntry && targetEntry.includes('/')) {
    const hasRootFiles = normalizedPaths.some((p) => !p.includes('/'));
    if (!hasRootFiles) {
      return targetEntry.slice(0, targetEntry.lastIndexOf('/'));
    }
  }

  return '';
}

function resolveRelativeAssetPath(baseFilePath: string, refPath: string): string {
  const cleanedRef = safeDecodeUriPath(refPath.split('?')[0].split('#')[0].trim().replace(/\\/g, '/'));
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

interface IndexedWorkspaceFiles {
  byLowerPath: Map<string, WorkspaceFile>;
  bySuffix: Map<string, WorkspaceFile>;
  defaultRootDir: string;
}

const workspaceFileIndexCache = new WeakMap<WorkspaceFile[], IndexedWorkspaceFiles>();

function getIndexedWorkspaceFiles(files: WorkspaceFile[]): IndexedWorkspaceFiles {
  const cached = workspaceFileIndexCache.get(files);
  if (cached) return cached;

  const byLowerPath = new Map<string, WorkspaceFile>();
  const bySuffix = new Map<string, WorkspaceFile>();

  for (const f of files) {
    const lower = normalizeWorkspacePath(f.path).toLowerCase();
    if (!lower) continue;
    if (!byLowerPath.has(lower)) {
      byLowerPath.set(lower, f);
    }
  }

  // Populate suffixes preferring shallowest paths first
  const sortedEntries = Array.from(byLowerPath.entries()).sort(
    ([a], [b]) => a.split('/').length - b.split('/').length || a.localeCompare(b),
  );
  for (const [lower, f] of sortedEntries) {
    const parts = lower.split('/');
    for (let i = 0; i < parts.length; i += 1) {
      const sub = parts.slice(i).join('/');
      if (!bySuffix.has(sub)) {
        bySuffix.set(sub, f);
      }
    }
  }

  const index: IndexedWorkspaceFiles = {
    byLowerPath,
    bySuffix,
    defaultRootDir: detectProjectRootDir(files),
  };
  workspaceFileIndexCache.set(files, index);
  return index;
}

export function resolveProjectFilePath(
  files: WorkspaceFile[],
  fromFilePath: string,
  rawRef: string,
  options?: {
    projectRootDir?: string;
    tryCodeExtensions?: boolean;
  },
): WorkspaceFile | undefined {
  const cleanedRaw = safeDecodeUriPath(
    rawRef.split('?')[0].split('#')[0].trim().replace(/\\/g, '/'),
  );
  if (!cleanedRaw || /^(https?:|data:|blob:|mailto:|tel:|sms:|javascript:|\/\/)/i.test(cleanedRaw)) {
    return undefined;
  }

  const indexed = getIndexedWorkspaceFiles(files);
  const tryCodeExtensions = Boolean(options?.tryCodeExtensions);
  const extSuffixes = tryCodeExtensions
    ? [
        '',
        '.js',
        '.mjs',
        '.jsx',
        '.ts',
        '.tsx',
        '.mts',
        '.cts',
        '.vue',
        '.json',
        '.css',
        '.scss',
        '.less',
        '/index.js',
        '/index.mjs',
      ]
    : [''];

  const projectRootDir =
    options?.projectRootDir !== undefined
      ? normalizeWorkspacePath(options.projectRootDir)
      : fromFilePath
        ? detectProjectRootDir(files, fromFilePath)
        : indexed.defaultRootDir;

  const tryExact = (candidateBase: string): WorkspaceFile | undefined => {
    const norm = normalizeWorkspacePath(candidateBase);
    if (!norm) return undefined;
    const normLower = norm.toLowerCase();
    for (const ext of extSuffixes) {
      const exact = indexed.byLowerPath.get(`${normLower}${ext}`);
      if (exact) return exact;
    }
    return undefined;
  };

  if (cleanedRaw.startsWith('/')) {
    const rootRel = normalizeWorkspacePath(cleanedRaw);
    if (projectRootDir && rootRel) {
      if (!rootRel.toLowerCase().startsWith(`${projectRootDir.toLowerCase()}/`)) {
        const hitFromProjectRoot = tryExact(`${projectRootDir}/${rootRel}`);
        if (hitFromProjectRoot) return hitFromProjectRoot;
        const hitFromProjectPublic = tryExact(`${projectRootDir}/public/${rootRel}`);
        if (hitFromProjectPublic) return hitFromProjectPublic;
      }
    }
    if (rootRel) {
      const hitFromPublic = tryExact(`public/${rootRel}`);
      if (hitFromPublic) return hitFromPublic;
    }
    const hitFromWorkspaceRoot = tryExact(rootRel);
    if (hitFromWorkspaceRoot) return hitFromWorkspaceRoot;
  } else {
    const resolvedFromFile = resolveRelativeAssetPath(fromFilePath, cleanedRaw);
    const hitFromFile = tryExact(resolvedFromFile);
    if (hitFromFile) return hitFromFile;

    if (projectRootDir) {
      const strippedRel = normalizeWorkspacePath(cleanedRaw.replace(/^(\.\/)+/, ''));
      if (strippedRel && !strippedRel.toLowerCase().startsWith(`${projectRootDir.toLowerCase()}/`)) {
        const hitFromRoot = tryExact(`${projectRootDir}/${strippedRel}`);
        if (hitFromRoot) return hitFromRoot;
      }
    }

    const directHit = tryExact(cleanedRaw);
    if (directHit) return directHit;
  }

  const cleanName = normalizeWorkspacePath(cleanedRaw.replace(/^(\.\/|\/)+/, '')).toLowerCase();
  if (!cleanName) return undefined;

  for (const ext of extSuffixes) {
    const hit = indexed.bySuffix.get(`${cleanName}${ext}`);
    if (hit) return hit;
  }

  return undefined;
}

function findMatchingFile(
  files: WorkspaceFile[],
  baseHtmlPath: string,
  rawRef: string,
  tryCodeExtensions = false,
): WorkspaceFile | undefined {
  return resolveProjectFilePath(files, baseHtmlPath, rawRef, { tryCodeExtensions });
}

export function resolveHtmlTargetFromFiles(
  files: WorkspaceFile[],
  baseHtmlPath: string,
  rawHref: string,
): { file?: WorkspaceFile; hash: string } {
  let normalizedRaw = rawHref.trim().replace(/\\/g, '/');
  const localOriginMatch = normalizedRaw.match(
    /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|preview\.local)(?::\d+)?(\/.*)?$/i,
  );
  if (localOriginMatch) {
    normalizedRaw = localOriginMatch[1] || '/';
  }

  const hashIdx = normalizedRaw.indexOf('#');
  const hash = hashIdx >= 0 ? normalizedRaw.slice(hashIdx) : '';
  const withoutHash = hashIdx >= 0 ? normalizedRaw.slice(0, hashIdx) : normalizedRaw;
  let cleaned = withoutHash.split('?')[0].trim();
  try {
    cleaned = decodeURIComponent(cleaned);
  } catch {
    // keep raw cleaned path if malformed URI encoding
  }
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

  const baseDir = baseHtmlPath.includes('/')
    ? baseHtmlPath.slice(0, baseHtmlPath.lastIndexOf('/') + 1)
    : '';

  const candidates: string[] = [];
  if (cleaned === '/') {
    if (baseDir) {
      candidates.push(`${baseDir}index.html`, `${baseDir}index.htm`);
    }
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

  // Fallback for sites packaged inside a root directory (e.g. Frontend/about.html or my-site/about.html)
  const stripped = cleaned.replace(/^(\.\/|\/)+/, '').replace(/\/+$/, '');
  const projectRootDir = detectProjectRootDir(files, baseHtmlPath);
  const projectRootPrefix = projectRootDir ? `${projectRootDir}/` : '';
  const fallbackCandidates: string[] = [];
  if (!stripped) {
    if (projectRootPrefix) {
      fallbackCandidates.push(`${projectRootPrefix}index.html`, `${projectRootPrefix}index.htm`);
    }
    if (baseDir && baseDir !== projectRootPrefix) {
      fallbackCandidates.push(`${baseDir}index.html`, `${baseDir}index.htm`);
    }
    fallbackCandidates.push('index.html', 'index.htm');
  } else if (/\.html?$/i.test(stripped)) {
    if (projectRootPrefix && !stripped.toLowerCase().startsWith(projectRootPrefix.toLowerCase())) {
      fallbackCandidates.push(`${projectRootPrefix}${stripped}`);
    }
    if (baseDir) fallbackCandidates.push(`${baseDir}${stripped}`);
    fallbackCandidates.push(stripped);
  } else {
    if (projectRootPrefix && !stripped.toLowerCase().startsWith(projectRootPrefix.toLowerCase())) {
      fallbackCandidates.push(
        `${projectRootPrefix}${stripped}.html`,
        `${projectRootPrefix}${stripped}.htm`,
        `${projectRootPrefix}${stripped}/index.html`,
        `${projectRootPrefix}${stripped}/index.htm`,
      );
    }
    if (baseDir) {
      fallbackCandidates.push(
        `${baseDir}${stripped}.html`,
        `${baseDir}${stripped}.htm`,
        `${baseDir}${stripped}/index.html`,
        `${baseDir}${stripped}/index.htm`,
      );
    }
    fallbackCandidates.push(
      `${stripped}.html`,
      `${stripped}.htm`,
      `${stripped}/index.html`,
      `${stripped}/index.htm`,
    );
  }

  for (const cand of fallbackCandidates) {
    const lower = cand.toLowerCase();
    const suffixMatch = htmlFiles.find(
      (f) => f.path.toLowerCase() === lower || f.path.toLowerCase().endsWith(`/${lower}`),
    );
    if (suffixMatch) return { file: suffixMatch, hash };
  }

  return { file: undefined, hash };
}

function rewriteClientNavigationCalls(jsCode: string): string {
  if (!jsCode || !/\blocation\b/.test(jsCode)) return jsCode;

  let out = '';
  let i = 0;
  const len = jsCode.length;

  const skipQuoted = (quoteChar: string): string => {
    let chunk = quoteChar;
    i++;
    while (i < len) {
      const ch = jsCode[i];
      chunk += ch;
      if (ch === '\\') {
        if (i + 1 < len) {
          i++;
          chunk += jsCode[i];
        }
        i++;
        continue;
      }
      if (ch === quoteChar) {
        i++;
        break;
      }
      i++;
    }
    return chunk;
  };

  while (i < len) {
    const ch = jsCode[i];

    // Skip comments
    if (ch === '/' && jsCode[i + 1] === '/') {
      const end = jsCode.indexOf('\n', i);
      if (end === -1) {
        out += jsCode.slice(i);
        break;
      }
      out += jsCode.slice(i, end);
      i = end;
      continue;
    }
    if (ch === '/' && jsCode[i + 1] === '*') {
      const end = jsCode.indexOf('*/', i + 2);
      if (end === -1) {
        out += jsCode.slice(i);
        break;
      }
      out += jsCode.slice(i, end + 2);
      i = end + 2;
      continue;
    }

    // Skip single / double / backtick quoted literals safely
    if (ch === "'" || ch === '"' || ch === '`') {
      out += skipQuoted(ch);
      continue;
    }

    const slice = jsCode.slice(i);
    const assignCallMatch = slice.match(
      /^(?:(?:window|document|self)\s*\.\s*)?location\s*\.\s*(?:assign|replace)\s*\(/,
    );
    const prevChar = i > 0 ? jsCode[i - 1] : '';
    const isIdentifierBoundary = !prevChar || !/[A-Za-z0-9_$]/.test(prevChar);

    if (assignCallMatch && isIdentifierBoundary && prevChar !== '.') {
      out += 'window.__draftlineNavigate(';
      i += assignCallMatch[0].length;
      continue;
    }

    const propAssignMatch = slice.match(
      /^(?:(?:window|document|self)\s*\.\s*)?location(?:\s*\.\s*(?:href|pathname))?\s*=\s*(?!=)/,
    );
    if (propAssignMatch && isIdentifierBoundary && prevChar !== '.') {
      const prefixLookback = jsCode.slice(Math.max(0, i - 24), i);
      const wideLookback = jsCode.slice(Math.max(0, i - 160), i);
      const isExplicitLocationProp = /^(?:(?:window|document|self)\s*\.\s*)?location\s*\./.test(
        propAssignMatch[0],
      );
      const isDeclKeyword = /\b(?:const|let|var|function|class|catch)\s+$/.test(prefixLookback);
      const isBareDestructuringOrParam =
        !isExplicitLocationProp &&
        (/\b(?:const|let|var)\s*\{[^};]*$/.test(wideLookback) ||
          /\bfunction(?:\s+[A-Za-z_$][\w$]*)?\s*\([^){};]*$/.test(wideLookback));
      if (!isDeclKeyword && !isBareDestructuringOrParam) {
        const assignStart = i;
        i += propAssignMatch[0].length;
        // Read RHS expression up to ';', newline, or closing '}' (respecting brackets & quotes)
        let depthParen = 0;
        let depthBracket = 0;
        let depthBrace = 0;
        let rhs = '';
        while (i < len) {
          const c = jsCode[i];
          if (c === "'" || c === '"' || c === '`') {
            rhs += skipQuoted(c);
            continue;
          }
          if (c === '(') depthParen++;
          else if (c === ')') {
            if (depthParen === 0) break;
            depthParen--;
          } else if (c === '[') depthBracket++;
          else if (c === ']') {
            if (depthBracket === 0) break;
            depthBracket--;
          } else if (c === '{') depthBrace++;
          else if (c === '}') {
            if (depthBrace === 0) break;
            depthBrace--;
          } else if (
            depthParen === 0 &&
            depthBracket === 0 &&
            depthBrace === 0 &&
            (c === ';' || c === ',' || ((c === '\n' || c === '\r') && rhs.trim().length > 0))
          ) {
            break;
          }
          rhs += c;
          i++;
        }
        const trimmedRhs = rhs.trim();
        const afterLookahead = jsCode.slice(i, Math.min(len, i + 40));
        const looksLikeArrowParam =
          !isExplicitLocationProp &&
          /\(\s*(?:[^(){};]*,\s*)?$/.test(prefixLookback) &&
          /^\)\s*(?:=>|\{)/.test(afterLookahead);
        const looksLikeObjDestructDefault =
          !isExplicitLocationProp &&
          /[,{]\s*$/.test(prefixLookback) &&
          /^\s*(?:,[^;]*?)?\}\s*=/.test(afterLookahead);
        if (trimmedRhs && !looksLikeArrowParam && !looksLikeObjDestructDefault) {
          out += `window.__draftlineNavigate(${trimmedRhs})`;
          continue;
        }
        out += jsCode.slice(assignStart, i);
        continue;
      }
    }

    out += ch;
    i++;
  }

  return out;
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg).replace(/'/g, '%27')}`;
}

function hoistCssAtImports(rawCss: string): string {
  if (!rawCss || !/@import\b/i.test(rawCss)) return rawCss;

  let charsetRule = '';
  const hoistedImports: string[] = [];
  let body = '';

  let i = 0;
  let braceDepth = 0;
  let parenDepth = 0;
  const len = rawCss.length;

  const consumeStatement = (startIdx: number): number => {
    let j = startIdx;
    let pDepth = 0;
    while (j < len) {
      const ch = rawCss[j];
      if (ch === '/' && rawCss[j + 1] === '*') {
        const endComment = rawCss.indexOf('*/', j + 2);
        j = endComment === -1 ? len : endComment + 2;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const q = ch;
        j++;
        while (j < len) {
          if (rawCss[j] === '\\') {
            j += 2;
            continue;
          }
          if (rawCss[j] === q) {
            j++;
            break;
          }
          j++;
        }
        continue;
      }
      if (ch === '(') {
        pDepth++;
      } else if (ch === ')' && pDepth > 0) {
        pDepth--;
      } else if (ch === ';' && pDepth === 0) {
        return j + 1;
      } else if (ch === '{' && pDepth === 0) {
        return -1;
      }
      j++;
    }
    return len;
  };

  while (i < len) {
    const ch = rawCss[i];
    if (ch === '/' && rawCss[i + 1] === '*') {
      const endComment = rawCss.indexOf('*/', i + 2);
      const end = endComment === -1 ? len : endComment + 2;
      body += rawCss.slice(i, end);
      i = end;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const start = i;
      const q = ch;
      i++;
      while (i < len) {
        if (rawCss[i] === '\\') {
          i += 2;
          continue;
        }
        if (rawCss[i] === q) {
          i++;
          break;
        }
        i++;
      }
      body += rawCss.slice(start, i);
      continue;
    }
    if (ch === '(') {
      parenDepth++;
      body += ch;
      i++;
      continue;
    }
    if (ch === ')') {
      if (parenDepth > 0) parenDepth--;
      body += ch;
      i++;
      continue;
    }
    if (ch === '{') {
      braceDepth++;
      body += ch;
      i++;
      continue;
    }
    if (ch === '}') {
      if (braceDepth > 0) braceDepth--;
      body += ch;
      i++;
      continue;
    }
    if (ch === '@' && braceDepth === 0 && parenDepth === 0) {
      const tail = rawCss.slice(i);
      if (/^@import(?=\s|['"(])/i.test(tail)) {
        const end = consumeStatement(i);
        if (end !== -1) {
          const stmt = rawCss.slice(i, end).trim();
          if (stmt) hoistedImports.push(stmt);
          i = end;
          continue;
        }
      } else if (/^@charset\b/i.test(tail)) {
        const end = consumeStatement(i);
        if (end !== -1) {
          if (!charsetRule) charsetRule = rawCss.slice(i, end).trim();
          i = end;
          continue;
        }
      }
    }
    body += ch;
    i++;
  }

  if (hoistedImports.length === 0) return rawCss;
  return [charsetRule, ...hoistedImports, body.replace(/^\s+/, '')]
    .filter(Boolean)
    .join('\n');
}

function inlineCssAssetUrls(
  cssContent: string,
  cssFilePath: string,
  files: WorkspaceFile[],
  visited = new Set<string>(),
  hoistRootImports = true,
): string {
  visited.add(cssFilePath.toLowerCase());

  // Recursively resolve local CSS @import "..." or @import url("...") rules
  const withImports = cssContent.replace(
    /@import\s+(?:url\(\s*(['"]?)([^)'"]+)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*);/gi,
    (full, _q1, urlPath: string | undefined, _q2, strPath: string | undefined, media: string) => {
      const ref = (urlPath || strPath || '').trim();
      if (!ref || /^(https?:|data:|blob:|\/\/)/i.test(ref)) return full;
      const target = findMatchingFile(files, cssFilePath, ref, true);
      if (!target || target.isBinary || visited.has(target.path.toLowerCase())) {
        return full;
      }
      const nextVisited = new Set(visited);
      const inlinedNested = inlineCssAssetUrls(target.content, target.path, files, nextVisited, false);
      const cleanMedia = (media || '').trim();
      return cleanMedia ? `@media ${cleanMedia} {\n${inlinedNested}\n}` : inlinedNested;
    },
  );

  const withUrls = withImports.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (full, quote, rawUrl: string) => {
    const target = findMatchingFile(files, cssFilePath, rawUrl);
    if (!target) return full;
    if (target.dataUrl) {
      return `url(${quote || '"'}${target.dataUrl}${quote || '"'})`;
    }
    if (/\.svg$/i.test(target.path) && target.content) {
      return `url("${svgToDataUrl(target.content)}")`;
    }
    return full;
  });

  return hoistRootImports ? hoistCssAtImports(withUrls) : withUrls;
}

export function buildHotCssPatch(
  files: WorkspaceFile[],
): Array<{ path: string; css: string }> {
  const cssFiles = files.filter((f) => !f.isBinary && /\.css$/i.test(f.path));
  if (cssFiles.length === 0) return [];
  const entries = cssFiles.map((f) => ({
    path: f.path.toLowerCase(),
    css: inlineCssAssetUrls(f.content, f.path, files),
  }));
  entries.push({
    path: '__fallback__',
    css: hoistCssAtImports(entries.map((e) => e.css).join('\n\n')),
  });
  return entries;
}

function resolveInlineModuleSpecifier(
  jsFilePath: string,
  spec: string,
  files: WorkspaceFile[],
  visited: Set<string>,
): string | null {
  if (/^(https?:|data:|blob:|mailto:|tel:|\/\/)/i.test(spec)) return null;
  const isExplicitLocal = spec.startsWith('.') || spec.startsWith('/');
  const resolved = findMatchingFile(files, jsFilePath, spec, true);
  if (!resolved || resolved.isBinary || visited.has(resolved.path)) {
    return null;
  }
  if (!isExplicitLocal && !/\.(?:m?js|css|scss|less|json)$/i.test(resolved.path)) {
    return null;
  }

  if (/\.css$/i.test(resolved.path)) {
    const inlinedCss = inlineCssAssetUrls(resolved.content, resolved.path, files);
    const cssInjectorJs = `if(typeof document!=='undefined'){var s=document.createElement('style');s.textContent=${JSON.stringify(inlinedCss)};document.head.appendChild(s);}export default {};`;
    return `data:text/javascript;charset=utf-8,${encodeURIComponent(cssInjectorJs)}`;
  }

  if (/\.json$/i.test(resolved.path)) {
    const jsonModule = `export default ${resolved.content.trim() || '{}'};`;
    return `data:text/javascript;charset=utf-8,${encodeURIComponent(jsonModule)}`;
  }

  const nextVisited = new Set(visited);
  nextVisited.add(resolved.path);
  const nestedCode = rewriteClientNavigationCalls(
    inlineRelativeModuleImports(resolved.content, resolved.path, files, nextVisited),
  );
  return `data:text/javascript;charset=utf-8,${encodeURIComponent(nestedCode)}`;
}

function inlineRelativeModuleImports(
  jsContent: string,
  jsFilePath: string,
  files: WorkspaceFile[],
  visited = new Set<string>(),
): string {
  // Handle static `import ... from '...'`, `export ... from '...'`, and side-effect `import '...'`
  let out = jsContent.replace(
    /(\b(?:import|export)\b[^;'"`]*?\bfrom\s*|(?<=^|[;\n\r])\s*import\s+)(['"])([^'"]+)\2/gm,
    (full, prefix, quote, spec: string) => {
      const dataUri = resolveInlineModuleSpecifier(jsFilePath, spec, files, visited);
      return dataUri ? `${prefix}${quote}${dataUri}${quote}` : full;
    },
  );

  // Handle dynamic import('...')
  out = out.replace(
    /(\bimport\s*\(\s*)(['"])([^'"]+)\2(\s*\))/g,
    (full, open, quote, spec: string, close) => {
      const dataUri = resolveInlineModuleSpecifier(jsFilePath, spec, files, visited);
      return dataUri ? `${open}${quote}${dataUri}${quote}${close}` : full;
    },
  );

  return out;
}

function buildVirtualFetchPayload(
  files: WorkspaceFile[],
  basePath: string,
): Record<string, { body: string; contentType: string; isDataUrl?: boolean }> {
  const map: Record<string, { body: string; contentType: string; isDataUrl?: boolean }> = {};
  let totalBytes = 0;
  const MAX_TOTAL_BYTES = 24_000_000;
  const baseDir = basePath.includes('/') ? basePath.slice(0, basePath.lastIndexOf('/') + 1) : '';

  const projectRootDir = detectProjectRootDir(files, basePath);
  const projectPublicPrefix = projectRootDir ? `${projectRootDir.toLowerCase()}/public/` : '';

  const registerKeys = (
    lower: string,
    entry: { body: string; contentType: string; isDataUrl?: boolean },
  ) => {
    map[lower] = entry;
    if (baseDir && lower.startsWith(baseDir.toLowerCase())) {
      map[lower.slice(baseDir.length)] = entry;
    }
    if (lower.startsWith('public/')) {
      map[lower.slice('public/'.length)] = entry;
    }
    if (projectPublicPrefix && lower.startsWith(projectPublicPrefix)) {
      map[lower.slice(projectPublicPrefix.length)] = entry;
    }
  };

  for (const f of files) {
    if (totalBytes >= MAX_TOTAL_BYTES) break;
    const lower = f.path.toLowerCase();
    if (f.isBinary) {
      if (f.dataUrl && f.dataUrl.length <= 24_000_000) {
        const entry = {
          body: f.dataUrl,
          contentType: f.mimeType || 'application/octet-stream',
          isDataUrl: true,
        };
        totalBytes += f.dataUrl.length;
        registerKeys(lower, entry);
      }
      continue;
    }

    if (!/\.(json|jsonc|gltf|obj|mtl|dae|html?|txt|csv|tsv|xml|svg|md|mdx|markdown|css|glsl|vert|frag|wgsl|yaml|yml|toml|ini)$/i.test(lower)) continue;
    if (f.content.length > 1_500_000) continue;

    const contentType = lower.endsWith('.gltf')
      ? 'model/gltf+json; charset=utf-8'
      : lower.endsWith('.json') || lower.endsWith('.jsonc')
        ? 'application/json; charset=utf-8'
        : lower.endsWith('.html') || lower.endsWith('.htm')
          ? 'text/html; charset=utf-8'
          : lower.endsWith('.css')
            ? 'text/css; charset=utf-8'
            : lower.endsWith('.svg')
              ? 'image/svg+xml; charset=utf-8'
              : lower.endsWith('.xml')
                ? 'application/xml; charset=utf-8'
                : lower.endsWith('.csv')
                  ? 'text/csv; charset=utf-8'
                  : 'text/plain; charset=utf-8';

    const entry = { body: f.content, contentType };
    totalBytes += f.content.length;
    registerKeys(lower, entry);
  }

  return map;
}

function buildVirtualAssetLookup(
  files: WorkspaceFile[],
  basePath: string,
): Record<string, string> {
  const map: Record<string, string> = {};
  let totalBytes = 0;
  const MAX_ASSET_BYTES = 16_000_000;
  const baseDir = basePath.includes('/') ? basePath.slice(0, basePath.lastIndexOf('/') + 1) : '';
  const projectRootDir = detectProjectRootDir(files, basePath);
  const projectPublicPrefix = projectRootDir ? `${projectRootDir.toLowerCase()}/public/` : '';

  const registerAsset = (lower: string, dataUrl: string) => {
    map[lower] = dataUrl;
    if (baseDir && lower.startsWith(baseDir.toLowerCase())) {
      map[lower.slice(baseDir.length)] = dataUrl;
    }
    if (lower.startsWith('public/')) {
      map[lower.slice('public/'.length)] = dataUrl;
    }
    if (projectPublicPrefix && lower.startsWith(projectPublicPrefix)) {
      map[lower.slice(projectPublicPrefix.length)] = dataUrl;
    }
  };

  for (const f of files) {
    if (totalBytes >= MAX_ASSET_BYTES) break;
    const lower = normalizeWorkspacePath(f.path).toLowerCase();
    if (!lower) continue;
    let dataUrl = f.dataUrl;
    if (!dataUrl && !f.isBinary && /\.svg$/i.test(lower) && f.content && f.content.length <= 200_000) {
      dataUrl = svgToDataUrl(f.content);
    }
    if (!dataUrl || dataUrl.length > 8_000_000) continue;
    totalBytes += dataUrl.length;
    registerAsset(lower, dataUrl);
  }
  return map;
}

function createPreviewRuntimeScript(
  basePath: string,
  initialHash = '',
  virtualFetchFiles?: Record<string, { body: string; contentType: string; isDataUrl?: boolean }>,
  virtualAssets?: Record<string, string>,
): string {
  const safeBasePath = JSON.stringify(basePath);
  const safeInitialHash = JSON.stringify(initialHash);
  const safeFetchMap = JSON.stringify(virtualFetchFiles || {})
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e');
  const safeAssetsMap = JSON.stringify(virtualAssets || {})
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e');
  return `<script data-draftline-runtime="true">
(function() {
  var BASE_PATH = ${safeBasePath};
  var INITIAL_HASH = ${safeInitialHash};
  var VIRTUAL_FILES = ${safeFetchMap};
  var VIRTUAL_ASSETS = ${safeAssetsMap};

  function resolveRelativeVirtualKey(rawUrl) {
    var noHash = String(rawUrl || '').split('?')[0].split('#')[0].trim().replace(/\\\\/g, '/');
    if (!noHash) return '';
    var stack = noHash.charAt(0) === '/'
      ? []
      : (BASE_PATH.indexOf('/') !== -1 ? BASE_PATH.slice(0, BASE_PATH.lastIndexOf('/')).split('/') : []);
    var parts = noHash.split('/');
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i];
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        if (stack.length > 0) stack.pop();
      } else {
        stack.push(seg);
      }
    }
    return stack.join('/').toLowerCase();
  }

  if (!window.process) {
    window.process = { env: { NODE_ENV: 'development' } };
  }

  function isErrorLike(val) {
    if (!val || typeof val !== 'object') return false;
    if (val instanceof Error) return true;
    if (typeof DOMException !== 'undefined' && val instanceof DOMException) return true;
    var hasMsg = typeof val.message === 'string';
    var hasStack = typeof val.stack === 'string';
    var hasName = typeof val.name === 'string' && /error|exception|failure/i.test(val.name);
    return (hasMsg && (hasStack || hasName || typeof val.code === 'string' || typeof val.code === 'number')) || (hasStack && hasName);
  }

  function formatErrorObject(err) {
    if (!err || (typeof err !== 'object' && typeof err !== 'function')) {
      return String(err);
    }
    var name = '';
    var code = '';
    var msg = '';
    var stack = '';
    try { name = typeof err.name === 'string' ? err.name.trim() : ''; } catch (_) {}
    try {
      if (typeof err.code === 'string' || typeof err.code === 'number') {
        code = String(err.code).trim();
      }
    } catch (_) {}
    try { msg = typeof err.message === 'string' ? err.message.trim() : ''; } catch (_) {}
    try { stack = typeof err.stack === 'string' ? err.stack.trim() : ''; } catch (_) {}

    var label = name || 'Error';
    if (code && msg.indexOf(code) === -1 && label.indexOf(code) === -1) {
      label += ' (' + code + ')';
    }
    var header = msg ? (label + ': ' + msg) : label;

    if (stack) {
      var normalizedStack = stack.replace(/\r\n/g, '\n');
      var lines = normalizedStack.split('\n');
      var firstLine = (lines[0] || '').trim();
      var stackAlreadyHasMsg = Boolean(msg) && firstLine.indexOf(msg) !== -1;
      var frameLines = (stackAlreadyHasMsg ? lines.slice(1) : lines)
        .map(function(l) { return l.trim(); })
        .filter(Boolean)
        .slice(0, 4);

      if (frameLines.length > 0) {
        return header + '\n  ' + frameLines.join('\n  ');
      }
      if (stackAlreadyHasMsg) {
        return normalizedStack;
      }
    }

    try {
      if (err.cause) {
        return header + ' [cause: ' + formatConsoleArg(err.cause) + ']';
      }
    } catch (_) {}
    return header;
  }

  window.__draftlineFormatError = formatErrorObject;

  function formatConsoleArg(arg) {
    if (arg === undefined) return 'undefined';
    if (arg === null) return 'null';
    if (typeof arg === 'string') return arg;
    if (typeof arg === 'number' || typeof arg === 'boolean' || typeof arg === 'bigint' || typeof arg === 'symbol') {
      return String(arg);
    }
    if (typeof arg === 'function') {
      return '[Function: ' + (arg.name || 'anonymous') + ']';
    }
    if (typeof ErrorEvent !== 'undefined' && arg instanceof ErrorEvent) {
      if (arg.error) return formatErrorObject(arg.error);
      var errMsg = arg.message || 'Uncaught script error';
      var errLoc = arg.lineno
        ? ' (' + (arg.filename || 'about:srcdoc') + ':' + arg.lineno + (arg.colno ? ':' + arg.colno : '') + ')'
        : '';
      return errMsg + errLoc;
    }
    if (typeof Event !== 'undefined' && arg instanceof Event) {
      var targetDesc = '';
      try {
        var t = arg.target;
        if (t && t.tagName) {
          targetDesc = ' on <' + String(t.tagName).toLowerCase() + '>' + (t.src ? ' (' + t.src + ')' : (t.href ? ' (' + t.href + ')' : ''));
        }
      } catch (_) {}
      return '[' + (arg.type || 'event') + ' Event' + targetDesc + ']';
    }
    if (isErrorLike(arg)) {
      return formatErrorObject(arg);
    }
    try {
      var serialized = JSON.stringify(arg);
      return serialized !== undefined ? serialized : String(arg);
    } catch (_) {
      try {
        return String(arg);
      } catch (__) {
        return '[Object]';
      }
    }
  }

  function emitConsole(level, text) {
    try {
      var cleanText = String(text || '').trim();
      if (!cleanText) return;
      window.parent.postMessage(
        {
          type: 'draftline-preview-console',
          level: level,
          message: cleanText.slice(0, 2000),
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
    if (!event) return;
    var locSuffix = event.lineno
      ? ' (' + (event.filename || 'about:srcdoc') + ':' + event.lineno + (event.colno ? ':' + event.colno : '') + ')'
      : '';
    if (event.error) {
      var formattedErr = formatErrorObject(event.error);
      if (locSuffix && event.filename && formattedErr.indexOf(event.filename) === -1) {
        formattedErr = formattedErr + locSuffix;
      }
      emitConsole('error', formattedErr);
      return;
    }
    if (event.message) {
      emitConsole('error', event.message + locSuffix);
      return;
    }
    try {
      var target = event.target;
      if (target && target !== window && target.tagName) {
        var resUrl = target.src || target.href || '';
        if (resUrl) {
          emitConsole('error', 'Failed to load <' + String(target.tagName).toLowerCase() + '>: ' + resUrl);
        }
      }
    } catch (_) {}
  }, true);

  window.addEventListener('unhandledrejection', function(event) {
    var hasReason = event && 'reason' in event && event.reason !== undefined;
    var reason = hasReason ? formatConsoleArg(event.reason) : 'Unhandled promise rejection';
    if (reason && !/(?:error|exception|rejection)/i.test(reason)) {
      emitConsole('error', 'Unhandled promise rejection: ' + reason);
    } else {
      emitConsole('error', reason || 'Unhandled promise rejection');
    }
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

  // Guard document.cookie and indexedDB in opaque sandboxed srcdoc iframes
  try { void document.cookie; } catch (_) {
    try {
      var memCookieStore = {};
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: function() {
          return Object.keys(memCookieStore).map(function(k) { return k + '=' + memCookieStore[k]; }).join('; ');
        },
        set: function(val) {
          var pair = String(val || '').split(';')[0];
          var eq = pair.indexOf('=');
          if (eq > 0) {
            memCookieStore[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
          }
        }
      });
    } catch (__) {}
  }

  try {
    void window.indexedDB;
    if (window.location && window.location.protocol === 'about:' && window.indexedDB && typeof window.indexedDB.open === 'function') {
      var idbProbe = window.indexedDB.open('__draftline_probe__');
      if (idbProbe) {
        idbProbe.onerror = function() {};
        idbProbe.onsuccess = function() {
          try { if (idbProbe.result && idbProbe.result.close) idbProbe.result.close(); } catch (__) {}
        };
      }
    }
  } catch (_) {
    try {
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        get: function() { return undefined; }
      });
    } catch (__) {}
  }

  var findVirtualFileEntry = function(reqUrl) {
    if (!reqUrl || /^(https?:|data:|blob:|\\/\\/)/i.test(reqUrl) || !VIRTUAL_FILES) return null;
    var cleanKey = resolveRelativeVirtualKey(reqUrl);
    var strippedKey = String(reqUrl).split('?')[0].split('#')[0].replace(/^(\\.\\/|\\/)+/, '').toLowerCase();
    var hit = VIRTUAL_FILES[cleanKey] || VIRTUAL_FILES[strippedKey];
    if (!hit && strippedKey) {
      var keys = Object.keys(VIRTUAL_FILES);
      for (var ki = 0; ki < keys.length; ki++) {
        if (keys[ki] === strippedKey || keys[ki].endsWith('/' + strippedKey)) {
          hit = VIRTUAL_FILES[keys[ki]];
          break;
        }
      }
    }
    return hit || null;
  };

  // Intercept relative workspace fetch() calls inside srcdoc previews (JSON, glTF/GLB, binaries, HTML partials, CSV, SVG, CSS, shaders)
  if (typeof window.fetch === 'function' && VIRTUAL_FILES && Object.keys(VIRTUAL_FILES).length > 0) {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      try {
        var reqUrl = typeof input === 'string'
          ? input
          : (typeof URL !== 'undefined' && input instanceof URL)
            ? input.href
            : (input && input.url ? input.url : '');
        var hit = findVirtualFileEntry(reqUrl);
        if (hit) {
          if (hit.isDataUrl) {
            var commaIdx = hit.body.indexOf(',');
            if (commaIdx !== -1 && hit.body.slice(0, commaIdx).indexOf(';base64') !== -1) {
              var binStr = atob(hit.body.slice(commaIdx + 1));
              var bytes = new Uint8Array(binStr.length);
              for (var bi = 0; bi < binStr.length; bi++) {
                bytes[bi] = binStr.charCodeAt(bi);
              }
              return Promise.resolve(new Response(bytes, {
                status: 200,
                headers: { 'Content-Type': hit.contentType || 'application/octet-stream' }
              }));
            }
            return origFetch(hit.body);
          }
          return Promise.resolve(new Response(hit.body, {
            status: 200,
            headers: { 'Content-Type': hit.contentType || 'text/plain; charset=utf-8' }
          }));
        }
      } catch (_) {}
      return origFetch(input, init);
    };
  }

  // Intercept relative XMLHttpRequest URLs inside srcdoc previews so XHR/jQuery/AJAX calls to workspace files succeed
  if (typeof XMLHttpRequest !== 'undefined' && VIRTUAL_FILES && Object.keys(VIRTUAL_FILES).length > 0) {
    try {
      var origXhrOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function(method, url) {
        var nextUrl = url;
        try {
          var strUrl = typeof url === 'string' ? url : (url ? String(url) : '');
          var hit = findVirtualFileEntry(strUrl);
          if (hit) {
            nextUrl = hit.isDataUrl
              ? hit.body
              : 'data:' + (hit.contentType || 'text/plain;charset=utf-8') + ',' + encodeURIComponent(hit.body);
          }
        } catch (_) {}
        var args = Array.prototype.slice.call(arguments);
        args[1] = nextUrl;
        return origXhrOpen.apply(this, args);
      };
    } catch (_) {}
  }

  // Resolve dynamic relative/root-relative workspace asset URLs on rendered & offscreen Image/Media elements
  if (VIRTUAL_ASSETS && Object.keys(VIRTUAL_ASSETS).length > 0) {
    var lookupVirtualAsset = function(rawVal) {
      if (!rawVal || /^(https?:|data:|blob:|mailto:|tel:|#|\\/\\/)/i.test(rawVal)) return '';
      var k1 = resolveRelativeVirtualKey(rawVal);
      if (k1 && VIRTUAL_ASSETS[k1]) return VIRTUAL_ASSETS[k1];
      var k2 = String(rawVal).split('?')[0].split('#')[0].replace(/^(\\.\\/|\\/)+/, '').toLowerCase();
      if (k2 && VIRTUAL_ASSETS[k2]) return VIRTUAL_ASSETS[k2];
      if (k2) {
        var assetKeys = Object.keys(VIRTUAL_ASSETS);
        for (var ai = 0; ai < assetKeys.length; ai++) {
          if (assetKeys[ai].endsWith('/' + k2)) return VIRTUAL_ASSETS[assetKeys[ai]];
        }
      }
      return '';
    };
    try {
      if (typeof HTMLImageElement !== 'undefined') {
        var imgSrcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
        if (imgSrcDesc && imgSrcDesc.set && imgSrcDesc.get) {
          Object.defineProperty(HTMLImageElement.prototype, 'src', {
            configurable: true,
            enumerable: imgSrcDesc.enumerable,
            get: function() { return imgSrcDesc.get.call(this); },
            set: function(val) {
              var resolved = lookupVirtualAsset(val);
              return imgSrcDesc.set.call(this, resolved || val);
            }
          });
        }
      }
    } catch (_) {}
    var patchMediaElement = function(el) {
      if (!el || el.nodeType !== 1 || !el.getAttribute) return;
      var tag = el.tagName ? el.tagName.toUpperCase() : '';
      if (tag === 'IMG' || tag === 'VIDEO' || tag === 'AUDIO' || tag === 'SOURCE') {
        var srcVal = el.getAttribute('src');
        var hitSrc = srcVal ? lookupVirtualAsset(srcVal) : '';
        if (hitSrc) el.setAttribute('src', hitSrc);
      }
      if (tag === 'VIDEO') {
        var posterVal = el.getAttribute('poster');
        var hitPoster = posterVal ? lookupVirtualAsset(posterVal) : '';
        if (hitPoster) el.setAttribute('poster', hitPoster);
      }
    };
    var walkAndPatchMedia = function(node) {
      if (!node || node.nodeType !== 1) return;
      patchMediaElement(node);
      if (node.querySelectorAll) {
        var list = node.querySelectorAll('img[src],video[src],video[poster],audio[src],source[src]');
        for (var i = 0; i < list.length; i++) patchMediaElement(list[i]);
      }
    };
    if (typeof MutationObserver !== 'undefined') {
      window.addEventListener('DOMContentLoaded', function() {
        walkAndPatchMedia(document.body || document.documentElement);
        try {
          var obs = new MutationObserver(function(mutations) {
            for (var mi = 0; mi < mutations.length; mi++) {
              var mut = mutations[mi];
              if (mut.type === 'attributes') {
                patchMediaElement(mut.target);
              } else if (mut.addedNodes) {
                for (var ni = 0; ni < mut.addedNodes.length; ni++) {
                  walkAndPatchMedia(mut.addedNodes[ni]);
                }
              }
            }
          });
          obs.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['src', 'poster']
          });
        } catch (_) {}
      });
    }
  }

  window.__draftlineReportModuleError = function(msg) {
    emitConsole('error', msg || 'Preview module failed to load.');
    try {
      var root = document.getElementById('root') || document.getElementById('app') || document.body;
      if (root && !root.hasChildNodes()) {
        var box = document.createElement('div');
        box.style.cssText = 'margin:32px auto;max-width:560px;padding:18px 20px;border-radius:10px;border:1px solid #fecaca;background:#fef2f2;color:#7f1d1d;font-family:ui-sans-serif,system-ui,sans-serif;font-size:13px;line-height:1.5;';
        box.textContent = msg || 'Unable to execute preview module script. Check Preview Console for details.';
        root.appendChild(box);
      }
    } catch (_) {}
  };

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

  function navigateWithinPreview(rawHref) {
    var href = String(rawHref || '').trim();
    if (!href || /^(mailto:|tel:|sms:|javascript:|data:|blob:)/i.test(href)) return;

    if (href.charAt(0) === '#') {
      if (href === '#') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      var oldUrl = window.location.href;
      try { window.location.hash = href; } catch (_) {}
      var newUrl = window.location.href;
      try {
        window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: oldUrl, newURL: newUrl }));
      } catch (_) {}
      var targetId = href.slice(1);
      try { targetId = decodeURIComponent(targetId); } catch (_) {}
      var anchorEl = document.getElementById(targetId) || document.getElementsByName(targetId)[0];
      if (anchorEl && anchorEl.scrollIntoView) {
        anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    var localOrigin = href.match(/^https?:\\/\\/(?:localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|preview\\.local)(?::\\d+)?(\\/.*)?$/i);
    if (localOrigin) {
      href = localOrigin[1] || '/';
    } else if (/^(https?:)?\\/\\//i.test(href)) {
      try {
        window.parent.postMessage({ type: 'draftline-preview-external', href: href }, '*');
      } catch (_) {}
      return;
    }

    try {
      window.parent.postMessage({
        type: 'draftline-preview-navigate',
        href: href,
        basePath: BASE_PATH
      }, '*');
    } catch (_) {}
  }

  window.__draftlineNavigate = navigateWithinPreview;

  try {
    var origWindowOpen = typeof window.open === 'function' ? window.open.bind(window) : null;
    window.open = function(url, target, features) {
      var str = typeof url === 'string' ? url.trim() : '';
      var isPopupOrAuth =
        !str ||
        /^about:blank$/i.test(str) ||
        Boolean(features) ||
        target === '_blank' ||
        /(?:__\\/auth\\/|accounts\\.google\\.com|github\\.com\\/login|login\\.microsoftonline\\.com|appleid\\.apple\\.com|oauth|firebaseapp\\.com|web\\.app)/i.test(str);
      if (isPopupOrAuth && origWindowOpen) {
        var popupWin = origWindowOpen(url, target, features);
        if (popupWin) return popupWin;
      }
      if (str && !/^(https?:)?\\/\\//i.test(str)) {
        navigateWithinPreview(str);
        return window;
      }
      if (str && /^(https?:)?\\/\\//i.test(str)) {
        navigateWithinPreview(str);
        return null;
      }
      return origWindowOpen ? origWindowOpen(url, target, features) : null;
    };
  } catch (_) {}

  window.addEventListener('click', function(e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    var node = e.target;
    var el = node && node.nodeType === 1 ? node : (node && node.parentElement ? node.parentElement : null);
    if (!el || !el.closest) return;
    var link = el.closest('a[href]');
    if (!link || link.hasAttribute('download')) return;

    var rawHref = (link.getAttribute('href') || '').trim();
    if (/^(mailto:|tel:|sms:|javascript:|data:|blob:)/i.test(rawHref)) return;

    e.preventDefault();

    // Empty href or "#" dropdown toggles stay in place without scrolling/resetting
    if (!rawHref || rawHref === '#' || rawHref === '#!') return;

    // Defer navigation slightly so remaining handlers finish before parent swaps srcDoc
    window.setTimeout(function() {
      navigateWithinPreview(rawHref);
    }, 0);
  }, false);

  window.addEventListener('submit', function(e) {
    if (e.defaultPrevented) return;
    var form = e.target;
    if (!form || !form.getAttribute) return;
    var action = (form.getAttribute('action') || '').trim();
    if (!action || !/^(https?:)?\\/\\//i.test(action)) {
      e.preventDefault();
      if (action && !/^javascript:/i.test(action) && action !== '#') {
        window.setTimeout(function() {
          navigateWithinPreview(action);
        }, 0);
      }
    }
  }, false);

  window.addEventListener('message', function(e) {
    if (e.source !== window.parent || !e.data || typeof e.data !== 'object') return;
    if (e.data.type !== 'draftline-hot-css') return;
    if (typeof e.data.bundledCss === 'string') {
      var bundledEl = document.querySelector('style[data-draftline-bundled="true"]');
      if (!bundledEl) {
        bundledEl = document.createElement('style');
        bundledEl.setAttribute('data-draftline-bundled', 'true');
        (document.head || document.documentElement).appendChild(bundledEl);
      }
      bundledEl.textContent = e.data.bundledCss;
    }
    if (Array.isArray(e.data.files)) {
      e.data.files.forEach(function(item) {
        if (!item || typeof item.path !== 'string' || typeof item.css !== 'string') return;
        var safePath = item.path.toLowerCase().replace(/"/g, '\\"');
        var els = document.querySelectorAll('style[data-draftline-path="' + safePath + '"]');
        for (var i = 0; i < els.length; i++) {
          els[i].textContent = item.css;
        }
      });
    }
  }, false);
})();
</${'script'}>`;
}

function insertBeforeClosingTag(
  doc: string,
  closingTag: string,
  snippet: string,
  fallbackPosition: 'prepend' | 'append' = 'append',
): string {
  const idx = doc.toLowerCase().lastIndexOf(closingTag.toLowerCase());
  if (idx !== -1) {
    return `${doc.slice(0, idx)}${snippet}\n${doc.slice(idx)}`;
  }
  return fallbackPosition === 'prepend' ? `${snippet}\n${doc}` : `${doc}\n${snippet}`;
}

function injectHeadRuntime(
  doc: string,
  basePath: string,
  initialHash = '',
  virtualFetchFiles?: Record<string, { body: string; contentType: string; isDataUrl?: boolean }>,
  virtualAssets?: Record<string, string>,
): string {
  const runtimeTag = createPreviewRuntimeScript(basePath, initialHash, virtualFetchFiles, virtualAssets);
  if (/<head\b[^>]*>/i.test(doc)) {
    return doc.replace(/<head\b[^>]*>/i, (headOpen) => `${headOpen}\n${runtimeTag}`);
  }
  return `${runtimeTag}\n${doc}`;
}

export function buildPreviewSrcDoc(htmlCode: string, cssCode: string, jsCode: string): string {
  const safeCss = cssCode || '';
  const safeJs = rewriteClientNavigationCalls(jsCode || '').replace(/<\/script>/gi, '<\\/script>');
  let doc = htmlCode || '<!doctype html><html><head></head><body></body></html>';

  let cssInlinedFromLink = false;
  let jsInlinedFromScript = false;

  if (safeCss.trim()) {
    doc = doc.replace(/<link\b([^>]*)>/gi, (fullMatch, attrs: string) => {
      if (!/\brel\s*=\s*(?:["'][^"']*\bstylesheet\b[^"']*["']|stylesheet\b)/i.test(attrs)) {
        return fullMatch;
      }
      const hrefMatch =
        attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i) ||
        attrs.match(/\bhref\s*=\s*([^\s/>]+)/i);
      const href = (hrefMatch?.[1] || '').trim();
      if (!href || /^(https?:|data:|blob:|\/\/)/i.test(href)) return fullMatch;
      if (/(?:^|\/)(?:styles?|main|app|index)\.css(?:[?#]|$)/i.test(href)) {
        cssInlinedFromLink = true;
        return `<style>\n${safeCss}\n</style>`;
      }
      return fullMatch;
    });
  }

  if (safeJs.trim()) {
    doc = doc.replace(
      /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
      (fullMatch, attrs: string) => {
        const srcMatch =
          attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i) ||
          attrs.match(/\bsrc\s*=\s*([^\s>]+)/i);
        const src = (srcMatch?.[1] || '').trim();
        if (!src || /^(https?:|data:|blob:|\/\/)/i.test(src)) return fullMatch;
        if (/(?:^|\/)(?:script|app|main|index)\.m?js(?:[?#]|$)/i.test(src)) {
          jsInlinedFromScript = true;
          const isModule =
            /\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs) ||
            /\b(?:import|export)\s+(?:[\w*{]|\(|['"])/.test(safeJs);
          return isModule
            ? `<script type="module">\n${safeJs}\n</script>`
            : `<script>\n${safeJs}\n</script>`;
        }
        return fullMatch;
      },
    );
  }

  doc = injectHeadRuntime(doc, 'index.html');

  if (!cssInlinedFromLink && safeCss.trim()) {
    const styleTag = `<style>\n${hoistCssAtImports(safeCss)}\n</style>`;
    doc = insertBeforeClosingTag(doc, '</head>', styleTag, 'prepend');
  }

  if (!jsInlinedFromScript && safeJs.trim()) {
    const isModule = /\b(?:import|export)\s+(?:[\w*{]|\(|['"])/.test(safeJs);
    const scriptTag = isModule
      ? `<script type="module">\n${safeJs}\n</script>`
      : `<script>\n${safeJs}\n</script>`;
    doc = insertBeforeClosingTag(doc, '</body>', scriptTag, 'append');
  }

  return doc;
}

export function buildWorkbenchPreviewFiles(params: {
  project: ProjectItem;
  html: string;
  css: string;
  js: string;
  entryPath?: string | null;
}): WorkspaceFile[] {
  const { project, html, css, js, entryPath } = params;
  const baseFiles = Array.isArray(project.files)
    ? project.files.map((f) => ({ ...f }))
    : [];

  const textFiles = baseFiles.filter((f) => !f.isBinary);
  const projectRootDir = detectProjectRootDir(baseFiles, entryPath || project.entryPath);
  const joinRoot = (name: string) => (projectRootDir ? `${projectRootDir}/${name}` : name);

  const primaryHtmlFile =
    textFiles.find((f) => f.path.toLowerCase() === 'index.html') ||
    textFiles.find((f) => f.path.toLowerCase().endsWith('/index.html')) ||
    textFiles.find((f) => /\.html?$/i.test(f.path));

  const primaryHtmlPath = primaryHtmlFile?.path || joinRoot('index.html');

  const activeHtmlPath =
    entryPath && textFiles.some((f) => f.path.toLowerCase() === entryPath.toLowerCase())
      ? entryPath
      : primaryHtmlPath;

  const isViewingPrimaryHtml =
    activeHtmlPath.toLowerCase() === primaryHtmlPath.toLowerCase();

  const upsertTextFile = (targetPath: string, content: string) => {
    const existing = baseFiles.find(
      (f) => f.path.toLowerCase() === targetPath.toLowerCase(),
    );
    if (existing) {
      existing.content = content;
      existing.isBinary = false;
    } else {
      baseFiles.push({ path: targetPath, content, isBinary: false });
    }
  };

  if (isViewingPrimaryHtml) {
    upsertTextFile(primaryHtmlPath, html);
  }

  // Locate primary CSS target file or synthesize referenced stylesheet under project root
  const linkedCssTarget =
    (() => {
      const linkMatches = html.matchAll(/<link\b([^>]*)>/gi);
      for (const m of linkMatches) {
        const attrs = m[1] || '';
        if (!/\brel\s*=\s*(?:["'][^"']*\bstylesheet\b[^"']*["']|stylesheet\b)/i.test(attrs)) {
          continue;
        }
        const hrefMatch =
          attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i) ||
          attrs.match(/\bhref\s*=\s*([^\s/>]+)/i);
        const href = (hrefMatch?.[1] || '').trim();
        if (!href || /^(https?:|data:|blob:|\/\/)/i.test(href)) continue;
        return (
          resolveProjectFilePath(baseFiles, primaryHtmlPath, href, {
            projectRootDir,
            tryCodeExtensions: true,
          })?.path || resolveRelativeAssetPath(primaryHtmlPath, href)
        );
      }
      return '';
    })();

  const linkedCssExisting = linkedCssTarget
    ? textFiles.find((f) => f.path.toLowerCase() === linkedCssTarget.toLowerCase())?.path
    : undefined;

  const primaryCssPath =
    linkedCssExisting ||
    textFiles.find((f) => /(^|\/)styles?\.css$/i.test(f.path))?.path ||
    linkedCssTarget ||
    textFiles.find((f) => /\.css$/i.test(f.path))?.path ||
    joinRoot('styles.css');

  if (css.trim() || baseFiles.some((f) => f.path.toLowerCase() === primaryCssPath.toLowerCase())) {
    upsertTextFile(primaryCssPath, css);
  }

  // Locate primary JS target file or synthesize referenced script under project root
  const linkedJsTarget =
    (() => {
      const scriptMatches = html.matchAll(/<script\b([^>]*)>/gi);
      for (const m of scriptMatches) {
        const attrs = m[1] || '';
        const srcMatch =
          attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i) ||
          attrs.match(/\bsrc\s*=\s*([^\s>]+)/i);
        const src = (srcMatch?.[1] || '').trim();
        if (!src || /^(https?:|data:|blob:|\/\/)/i.test(src)) continue;
        return (
          resolveProjectFilePath(baseFiles, primaryHtmlPath, src, {
            projectRootDir,
            tryCodeExtensions: true,
          })?.path || resolveRelativeAssetPath(primaryHtmlPath, src)
        );
      }
      return '';
    })();

  const linkedJsExisting = linkedJsTarget
    ? textFiles.find((f) => f.path.toLowerCase() === linkedJsTarget.toLowerCase())?.path
    : undefined;

  const primaryJsPath =
    linkedJsExisting ||
    textFiles.find((f) => /(^|\/)(script|app|main|index)\.m?js$/i.test(f.path))?.path ||
    linkedJsTarget ||
    textFiles.find((f) => /\.m?js$/i.test(f.path))?.path ||
    joinRoot('script.js');

  if (js.trim() || baseFiles.some((f) => f.path.toLowerCase() === primaryJsPath.toLowerCase())) {
    upsertTextFile(primaryJsPath, js);
  }

  return baseFiles;
}

export function buildWorkbenchPreviewDoc(params: {
  project: ProjectItem;
  html: string;
  css: string;
  js: string;
  entryPath?: string | null;
  initialHash?: string;
}): string {
  const virtualFiles = buildWorkbenchPreviewFiles(params);
  if (virtualFiles.length === 0) {
    return buildPreviewSrcDoc(params.html, params.css, params.js);
  }
  return buildPreviewFromFiles(virtualFiles, params.entryPath || params.project.entryPath, params.initialHash);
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
    const requestedFile = entryPath
      ? textFiles.find((f) => f.path.toLowerCase() === entryPath.toLowerCase())
      : undefined;

    const svgTarget =
      (requestedFile && /\.svg$/i.test(requestedFile.path) ? requestedFile : undefined) ||
      textFiles.find((f) => /\.svg$/i.test(f.path));
    if (svgTarget && (requestedFile === svgTarget || !textFiles.some((f) => /\.(html?|md|mdx|markdown|m?js)$/i.test(f.path)))) {
      return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${escapeHtmlText(svgTarget.path)}</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:32px;background:radial-gradient(circle at top,#f4f4f5,#e4e4e7);box-sizing:border-box}svg{max-width:100%;max-height:85vh;height:auto}</style></head><body>${svgTarget.content}</body></html>`;
    }

    const mdTarget =
      (requestedFile && /\.(md|mdx|markdown)$/i.test(requestedFile.path) ? requestedFile : undefined) ||
      textFiles.find((f) => /(?:^|\/)readme\.(md|mdx|markdown)$/i.test(f.path)) ||
      textFiles.find((f) => /\.(md|mdx|markdown)$/i.test(f.path));
    if (mdTarget && (requestedFile === mdTarget || !textFiles.some((f) => /\.(html?|m?js)$/i.test(f.path)))) {
      const renderedMd = escapeHtmlText(mdTarget.content)
        .replace(/^### (.+)$/gm, '<h3>$1</h3>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        .replace(/^# (.+)$/gm, '<h1>$1</h1>')
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/\n{2,}/g, '</p><p>')
        .replace(/\n/g, '<br />');
      return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtmlText(mdTarget.path)}</title><style>body{margin:0;padding:40px 24px;font-family:system-ui,-apple-system,sans-serif;background:#fff;color:#18181b;line-height:1.65}article{max-width:760px;margin:0 auto}h1,h2,h3{margin:1.3em 0 .5em;line-height:1.25}code{font-family:ui-monospace,monospace;font-size:.9em;background:#f4f4f5;padding:2px 6px;border-radius:4px}</style></head><body><article><p>${renderedMd}</p></article></body></html>`;
    }

    if (requestedFile && /\.jsonc?$/i.test(requestedFile.path)) {
      return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${escapeHtmlText(requestedFile.path)}</title><style>body{margin:0;padding:24px;background:#09090b;color:#e4e4e7;font-family:ui-monospace,SFMono-Regular,monospace;font-size:13px;line-height:1.6}pre{margin:0;white-space:pre-wrap;word-break:break-word}</style></head><body><pre>${escapeHtmlText(requestedFile.content)}</pre></body></html>`;
    }

    const cssFilesNoHtml = textFiles.filter((f) => /\.css$/i.test(f.path));
    const combinedCssNoHtml = hoistCssAtImports(
      cssFilesNoHtml
        .map((f) => inlineCssAssetUrls(f.content, f.path, files, new Set(), false))
        .join('\n\n'),
    );
    const { cssCode, jsCode } = derivePrimaryCodeFromFiles(files);
    const fallbackCss = combinedCssNoHtml.trim() ? combinedCssNoHtml : cssCode;
    const usesModuleJs = /(?:^|[;\n\r])\s*(?:import|export)\s+(?:[\w*{]|\(|['"])|\bimport\s*\(\s*['"]/.test(jsCode);
    const preparedJs = usesModuleJs
      ? inlineRelativeModuleImports(jsCode, 'index.html', files)
      : jsCode;
    return buildPreviewSrcDoc(
      '<!doctype html><html><head></head><body><main style="padding:32px;font-family:system-ui,sans-serif"><h1>Preview</h1><p>Add an HTML, React, Vue, CSS, or JavaScript file to render your site layout.</p></main></body></html>',
      fallbackCss,
      preparedJs,
    );
  }

  let doc = primaryHtml.content;
  const baseDirPath = primaryHtml.path;
  let inlinedCssFromLink = false;
  let inlinedJsFromScript = false;

  // Replace relative stylesheet <link ...> tags (any attribute order) with inlined CSS + @import + url(...) assets
  doc = doc.replace(/<link\b([^>]*)>/gi, (fullMatch, attrs: string) => {
    if (!/\brel\s*=\s*(?:["'][^"']*\bstylesheet\b[^"']*["']|stylesheet\b)/i.test(attrs)) {
      return fullMatch;
    }
    const hrefMatch =
      attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i) ||
      attrs.match(/\bhref\s*=\s*([^\s/>]+)/i);
    const href = (hrefMatch?.[1] || '').trim();
    if (!href) return fullMatch;
    const target = findMatchingFile(files, baseDirPath, href, true);
    if (target && !target.isBinary) {
      inlinedCssFromLink = true;
      const resolvedCss = inlineCssAssetUrls(target.content, target.path, files);
      return `<style data-draftline-path="${escapeHtmlText(target.path.toLowerCase())}">\n${resolvedCss}\n</style>`;
    }
    return fullMatch;
  });

  // Also resolve @import & asset url(...) inside existing <style> blocks
  doc = doc.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_full, attrs, body) => {
    return `<style${attrs}>${inlineCssAssetUrls(body, baseDirPath, files)}</style>`;
  });

  // Resolve relative asset url(...) inside inline style="..." attributes
  doc = doc.replace(/(\bstyle\s*=\s*)(["'])([\s\S]*?)\2/gi, (_full, attrPrefix, quote, styleBody: string) => {
    const resolvedStyle = styleBody.replace(
      /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi,
      (urlFull, innerQuote: string, rawUrl: string) => {
        const target = findMatchingFile(files, baseDirPath, rawUrl);
        if (!target) return urlFull;
        const safeQ = innerQuote && innerQuote !== quote ? innerQuote : '';
        if (target.dataUrl) {
          return `url(${safeQ}${target.dataUrl}${safeQ})`;
        }
        if (/\.svg$/i.test(target.path) && target.content) {
          return `url(${safeQ}${svgToDataUrl(target.content)}${safeQ})`;
        }
        return urlFull;
      },
    );
    return `${attrPrefix}${quote}${resolvedStyle}${quote}`;
  });

  // Rewrite inline event handler location assignments so onclick="location.href='about.html'" works inside srcdoc
  doc = doc.replace(
    /(\bon(?:click|dblclick|mousedown|mouseup|submit|change|keydown|keyup)\s*=\s*)(["'])([\s\S]*?)\2/gi,
    (_full, prefix: string, quote: string, handlerBody: string) =>
      `${prefix}${quote}${rewriteClientNavigationCalls(handlerBody)}${quote}`,
  );

  // Replace relative <script src="..."></script> tags with inlined JS;
  // Also rewrite relative imports and navigation calls inside inline/inlined scripts.
  // Only defer scripts marked defer, async, or module — preserve synchronous <head> script order.
  const deferredBodyScripts: string[] = [];

  doc = doc.replace(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
    (fullMatch, attrs: string, inlineBody: string) => {
      const srcMatch =
        attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i) ||
        attrs.match(/\bsrc\s*=\s*([^\s>]+)/i);
      const isModule = /\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs);
      const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
      const scriptType = (typeMatch?.[1] || '').trim().toLowerCase();

      if (!srcMatch) {
        if (
          scriptType === 'importmap' ||
          scriptType === 'application/json' ||
          scriptType === 'application/ld+json' ||
          scriptType === 'text/plain'
        ) {
          return fullMatch;
        }
        if (isModule && inlineBody.trim()) {
          const rewritten = rewriteClientNavigationCalls(
            inlineRelativeModuleImports(inlineBody, baseDirPath, files),
          ).replace(/<\/script>/gi, '<\\/script>');
          return `<script type="module">\n${rewritten}\n</script>`;
        }
        if (inlineBody.trim() && /\blocation\b/.test(inlineBody)) {
          const rewrittenInline = rewriteClientNavigationCalls(inlineBody).replace(
            /<\/script>/gi,
            '<\\/script>',
          );
          return `<script${attrs}>${rewrittenInline}</script>`;
        }
        return fullMatch;
      }

      const src = (srcMatch[1] || '').trim();
      const target = findMatchingFile(files, baseDirPath, src, true);
      if (!target || target.isBinary) return fullMatch;

      inlinedJsFromScript = true;
      const usesModuleSyntax =
        isModule || /\b(?:import|export)\s+(?:[\w*{]|\(|['"])/.test(target.content);
      const isDeferred =
        /\bdefer\b/i.test(attrs) ||
        /\basync\b/i.test(attrs) ||
        usesModuleSyntax;

      const scriptSource = rewriteClientNavigationCalls(
        usesModuleSyntax
          ? inlineRelativeModuleImports(target.content, target.path, files)
          : target.content,
      );
      const safeJs = scriptSource.replace(/<\/script>/gi, '<\\/script>');

      const builtScript = usesModuleSyntax
        ? `<script type="module">\n${safeJs}\n</script>`
        : `<script>\n${safeJs}\n</script>`;

      if (isDeferred) {
        deferredBodyScripts.push(builtScript);
        return '';
      }
      return builtScript;
    },
  );

  if (deferredBodyScripts.length > 0) {
    const joinedScripts = deferredBodyScripts.join('\n');
    doc = insertBeforeClosingTag(doc, '</body>', joinedScripts, 'append');
  }

  // Replace relative asset src="..." / poster="..." / icon href="..." with data URLs
  doc = doc.replace(/(\b(?:src|poster|href)\s*=\s*)(["'])([^"']+)\2/gi, (fullMatch, pre, q, ref) => {
    const target = findMatchingFile(files, baseDirPath, ref);
    if (!target) return fullMatch;
    if (target.dataUrl) {
      return `${pre}${q}${target.dataUrl}${q}`;
    }
    if (/\.svg$/i.test(target.path) && target.content) {
      return `${pre}${q}${svgToDataUrl(target.content)}${q}`;
    }
    return fullMatch;
  });

  // Replace relative image srcset="url 1x, url2 2x" candidates with data URLs
  doc = doc.replace(/(\bsrcset\s*=\s*)(["'])([^"']+)\2/gi, (_full, pre, q, list: string) => {
    const rewritten = list
      .split(',')
      .map((part) => {
        const trimmed = part.trim();
        if (!trimmed) return part;
        const spaceIdx = trimmed.search(/\s/);
        const urlPart = spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
        const descPart = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx);
        const target = findMatchingFile(files, baseDirPath, urlPart);
        if (!target) return part;
        if (target.dataUrl) return `${target.dataUrl}${descPart}`;
        if (/\.svg$/i.test(target.path) && target.content) {
          return `${svgToDataUrl(target.content)}${descPart}`;
        }
        return part;
      })
      .join(', ');
    return `${pre}${q}${rewritten}${q}`;
  });

  // Fallback inject CSS/JS if HTML didn't link any local stylesheet or script explicitly
  const cssFiles = textFiles.filter((f) => /\.css$/i.test(f.path));
  if (!inlinedCssFromLink && cssFiles.length > 0) {
    const combinedFallbackCss = hoistCssAtImports(
      cssFiles
        .map((f) => inlineCssAssetUrls(f.content, f.path, files, new Set(), false))
        .join('\n\n'),
    );
    if (combinedFallbackCss.trim()) {
      const styleTag = `<style data-draftline-path="__fallback__">\n${combinedFallbackCss}\n</style>`;
      doc = insertBeforeClosingTag(doc, '</head>', styleTag, 'prepend');
    }
  }
  const { jsCode } = derivePrimaryCodeFromFiles(files);
  if (!inlinedJsFromScript && jsCode.trim()) {
    const usesModuleSyntax = /\b(?:import|export)\s+(?:[\w*{]|\(|['"])/.test(jsCode);
    const primaryJsFile =
      textFiles.find((f) => /(^|\/)(script|app|main|index)\.m?js$/i.test(f.path)) ||
      textFiles.find((f) => /\.m?js$/i.test(f.path));
    const preparedJs = usesModuleSyntax
      ? inlineRelativeModuleImports(jsCode, primaryJsFile?.path || baseDirPath, files)
      : jsCode;
    const safeJs = rewriteClientNavigationCalls(preparedJs).replace(/<\/script>/gi, '<\\/script>');
    const scriptTag = usesModuleSyntax
      ? `<script type="module">\n${safeJs}\n</script>`
      : `<script>\n${safeJs}\n</script>`;
    doc = insertBeforeClosingTag(doc, '</body>', scriptTag, 'append');
  }

  // Auto-enable Tailwind Play CDN if static HTML/CSS uses Tailwind directives or utility classes without CDN
  const cssHasTailwindDirective = cssFiles.some((f) =>
    /@import\s+['"]tailwindcss|@tailwind\s+|@theme\b/i.test(f.content),
  );
  const htmlHasTailwindLikeClasses =
    /\bclass\s*=\s*["'][^"']*\b(?:flex|grid|px-\d|py-\d|bg-[a-z]+-\d|text-[a-z]+-\d|rounded-)/i.test(
      doc,
    );
  if ((cssHasTailwindDirective || (htmlHasTailwindLikeClasses && cssFiles.length === 0)) && !/cdn\.tailwindcss\.com/i.test(doc)) {
    doc = insertBeforeClosingTag(
      doc,
      '</head>',
      buildTailwindCdnTag(detectTailwindDarkMode(files)),
      'append',
    );
  }

  // Inject runtime shim at top of <head> for safe storage, history, hash tabs, fetch, assets, and multi-page nav
  const virtualFetchFiles = buildVirtualFetchPayload(files, baseDirPath);
  const virtualAssets = buildVirtualAssetLookup(files, baseDirPath);
  doc = injectHeadRuntime(doc, baseDirPath, initialHash, virtualFetchFiles, virtualAssets);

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
  tailwindDarkMode?: TailwindDarkModeStrategy;
  inlinedEntrySrcs: string[];
  warnings: string[];
}

export function needsPreviewBundle(files: WorkspaceFile[]): boolean {
  const textFiles = files.filter((f) => !f.isBinary);
  const hasCompiledSource = textFiles.some((f) => {
    if (/\.(tsx|jsx|vue|svelte|astro|mdx|mts|cts|scss|sass|less)$/i.test(f.path)) return true;
    if (
      /\.ts$/i.test(f.path) &&
      !/\.d\.ts$/i.test(f.path) &&
      !/(^|\/)(?:vite|tailwind|postcss|vitest|playwright|next|astro|svelte|nuxt|remix|eslint|drizzle|jest|webpack|rollup|babel|tsup)\.config\.ts$/i.test(
        f.path,
      )
    ) {
      return true;
    }
    return false;
  });
  if (hasCompiledSource) return true;

  const hasPackageFramework = textFiles.some((f) => {
    if (!/(^|\/)package\.json$/i.test(f.path)) return false;
    return /"(?:react|react-dom|vue|vite|next|nuxt|astro|gatsby|@remix-run\/react|remix|@sveltejs\/kit|@vitejs\/plugin-react|@vitejs\/plugin-vue|preact|solid-js|svelte|tailwindcss)"\s*:/i.test(
      f.content,
    );
  });
  if (hasPackageFramework && textFiles.some((f) => /\.(m?js|jsx?|tsx?|vue|svelte|astro|mdx)$/i.test(f.path))) {
    return true;
  }

  const hasEsmJsModule = textFiles.some((f) => {
    if (!/\.(?:js|mjs)$/i.test(f.path)) return false;
    if (
      /(^|\/)(?:vite|tailwind|postcss|vitest|playwright|next|eslint|drizzle|jest|webpack|rollup|babel|prettier)\.config\.(?:js|mjs|cjs)$/i.test(
        f.path,
      )
    ) {
      return false;
    }
    return /(?:^|[;\n\r])\s*(?:import|export)\s+(?:type\s+)?(?:[*{\w$]|['"(])|\bimport\s*\(\s*['"]/m.test(
      f.content,
    );
  });
  if (hasEsmJsModule) return true;

  return textFiles.some((f) => {
    if (!/\.html?$/i.test(f.path)) return false;
    const matches = f.content.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi);
    for (const m of matches) {
      const attrs = m[1] || '';
      const body = m[2] || '';
      if (/\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs)) {
        const srcMatch =
          attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i) ||
          attrs.match(/\bsrc\s*=\s*([^\s>]+)/i);
        const srcVal = (srcMatch?.[1] || '').trim();
        if (srcVal) {
          if (!/^(?:https?:)?\/\//i.test(srcVal)) return true;
          continue;
        }
        if (
          /\bimport\s+[\s\S]*?\bfrom\s+['"](?!https?:|\/\/)[^'"]+['"]|\bimport\s*\(['"](?!https?:|\/\/)[^'"]+['"]\)/.test(
            body,
          )
        ) {
          return true;
        }
      }
    }
    return false;
  });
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
    .map((err) => {
      const safeFile = escapeHtmlText(err.file);
      const safeLine = Math.max(1, Math.floor(err.line || 1));
      const safeCol = Math.max(1, Math.floor(err.column || 1));
      const isJumpable = Boolean(err.file && err.file !== 'bundler');
      const locLabel = `${safeFile}:${safeLine}:${safeCol}`;
      if (isJumpable) {
        return `<button type="button" class="err-card err-card-btn" data-err-file="${safeFile}" data-err-line="${safeLine}" data-err-col="${safeCol}" title="Open ${safeFile} at line ${safeLine}"><div class="err-head"><span class="err-loc">${locLabel}</span><span class="err-jump">Open line &rarr;</span></div><pre class="err-msg">${escapeHtmlText(err.text)}</pre></button>`;
      }
      return `<div class="err-card"><div class="err-head"><span class="err-loc">${locLabel}</span></div><pre class="err-msg">${escapeHtmlText(err.text)}</pre></div>`;
    })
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
    .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
    .title { font-size: 14px; font-weight: 600; color: #b91c1c; margin: 0 0 4px; }
    .sub { font-size: 12px; color: #71717a; margin: 0; }
    .retry-btn { appearance: none; border: 1px solid #e4e4e7; background: #fff; color: #18181b; border-radius: 7px; padding: 6px 10px; font-size: 11px; font-weight: 600; cursor: pointer; white-space: nowrap; }
    .retry-btn:hover { background: #f4f4f5; }
    .err-card { display: block; width: 100%; box-sizing: border-box; text-align: left; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 12px; margin-bottom: 10px; font: inherit; }
    .err-card:last-child { margin-bottom: 0; }
    .err-card-btn { cursor: pointer; transition: border-color 120ms ease, background 120ms ease, transform 120ms ease; }
    .err-card-btn:hover { background: #fee2e2; border-color: #f87171; }
    .err-card-btn:focus-visible { outline: 2px solid #dc2626; outline-offset: 2px; }
    .err-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 6px; }
    .err-loc { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; color: #991b1b; font-weight: 600; word-break: break-all; }
    .err-jump { font-size: 11px; font-weight: 600; color: #b91c1c; white-space: nowrap; opacity: 0.85; }
    .err-card-btn:hover .err-jump { opacity: 1; text-decoration: underline; }
    .err-msg { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; color: #450a0a; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div>
        <h1 class="title">Preview Build Error</h1>
        <p class="sub">Click an error below to jump straight to that line in the editor.</p>
      </div>
      <button type="button" class="retry-btn" data-err-action="retry">Retry preview</button>
    </div>
    ${items}
  </div>
  <script>
    (function () {
      document.addEventListener('click', function (ev) {
        var target = ev.target;
        if (!target || !target.closest) return;
        var retry = target.closest('[data-err-action="retry"]');
        if (retry) {
          try { window.parent.postMessage({ type: 'draftline-preview-retry' }, '*'); } catch (_) {}
          return;
        }
        var card = target.closest('.err-card-btn');
        if (!card) return;
        var file = card.getAttribute('data-err-file') || '';
        var line = parseInt(card.getAttribute('data-err-line') || '1', 10) || 1;
        var column = parseInt(card.getAttribute('data-err-col') || '1', 10) || 1;
        if (file) {
          try {
            window.parent.postMessage({
              type: 'draftline-preview-jump-to-error',
              file: file,
              line: line,
              column: column
            }, '*');
          } catch (_) {}
        }
      });
    })();
  </script>
</body>
</html>`;
}

function resolveBundledAssetPlaceholders(code: string, files: WorkspaceFile[]): string {
  if (!code || !code.includes('__DRAFTLINE_ASSET__:')) return code;
  const assetDataByPath = new Map<string, string>();
  for (const f of files) {
    if (f.dataUrl) {
      assetDataByPath.set(f.path.toLowerCase(), f.dataUrl);
    } else if (/\.svg$/i.test(f.path) && f.content) {
      assetDataByPath.set(
        f.path.toLowerCase(),
        svgToDataUrl(f.content),
      );
    }
  }
  return code.replace(/__DRAFTLINE_ASSET__:([A-Za-z0-9%._-]+)__/g, (full, encodedPath: string) => {
    try {
      const decoded = decodeURIComponent(encodedPath).toLowerCase();
      return assetDataByPath.get(decoded) ?? full;
    } catch {
      return full;
    }
  });
}

export function resolveBundledCssForPreview(
  files: WorkspaceFile[],
  cssCode: string,
  baseDirPath = 'index.html',
): string {
  if (!cssCode || !cssCode.trim()) return '';
  const hydrated = resolveBundledAssetPlaceholders(cssCode, files);
  return inlineCssAssetUrls(hydrated, baseDirPath, files);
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
    if (/<html\b[^>]*>/i.test(doc)) {
      doc = doc.replace(/<html\b[^>]*>/i, (m) => `${m}\n<head></head>`);
    } else if (/<body\b[^>]*>/i.test(doc)) {
      doc = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n</head>\n${doc}\n</html>`;
    } else {
      doc = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n</head>\n<body>\n${doc}\n</body>\n</html>`;
    }
  }
  if (!/<body\b/i.test(doc)) {
    doc = doc.replace(/<\/head>/i, `</head>\n<body><div id="root"></div></body>`);
  }

  const hasBundledJs = Boolean((bundle.jsCode || '').trim());
  const normalizedInlinedSet = new Set(
    (bundle.inlinedEntrySrcs || []).map((s) =>
      s.trim().replace(/^(\.\/|\/)+/, '').toLowerCase(),
    ),
  );

  // Remove any existing importmap (we inject our complete pinned importmap when JS is bundled)
  if (hasBundledJs) {
    doc = doc.replace(/<script\b[^>]*type\s*=\s*["']importmap["'][^>]*>[\s\S]*?<\/script>/gi, '');

    // Strip inline <script type="module"> blocks containing imports already compiled into bundle.jsCode
    doc = doc.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (full, attrs: string, body: string) => {
      if (/\bsrc\s*=/i.test(attrs)) return full;
      if (/\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs) && /\bimport(?:\s+|\s*\()/.test(body)) {
        return '';
      }
      return full;
    });
  }

  // Strip local module <script src="..."> tags compiled into bundle.jsCode (even if file is currently empty);
  // inline remaining classic <script src="..."> tags cleanly while respecting defer/async execution order
  const deferredClassicScripts: string[] = [];
  doc = doc.replace(
    /<script\b([^>]*)src\s*=\s*(?:["']([^"']+)["']|([^\s>]+))([^>]*)>[\s\S]*?<\/script>/gi,
    (full, pre: string, qSrc: string | undefined, uSrc: string | undefined, post: string) => {
      const src = (qSrc || uSrc || '').trim();
      if (/^(https?:)?\/\//i.test(src)) return full;
      const normSrc = src.replace(/^(\.\/|\/)+/, '').toLowerCase();
      const attrs = `${pre} ${post}`;
      if (
        /\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs) ||
        /\.(tsx?|jsx|mjs|mts|vue)$/i.test(src) ||
        bundle.inlinedEntrySrcs.includes(src) ||
        normalizedInlinedSet.has(normSrc)
      ) {
        return '';
      }
      const target = findMatchingFile(files, baseDirPath, src, true);
      if (target && !target.isBinary) {
        const rewrittenJs = rewriteClientNavigationCalls(target.content).replace(/<\/script>/gi, '<\\/script>');
        const scriptEl = `<script>\n${rewrittenJs}\n</script>`;
        if (/\b(?:defer|async)\b/i.test(attrs)) {
          deferredClassicScripts.push(scriptEl);
          return '';
        }
        return scriptEl;
      }
      return full;
    },
  );

  // Strip local stylesheets matched to workspace files (even if currently empty so <link> doesn't 404 in srcdoc)
  doc = doc.replace(/<link\b([^>]*)>/gi, (full, attrs: string) => {
    if (!/\brel\s*=\s*(?:["'][^"']*\bstylesheet\b[^"']*["']|stylesheet\b)/i.test(attrs)) {
      return full;
    }
    const hrefMatch =
      attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i) ||
      attrs.match(/\bhref\s*=\s*([^\s/>]+)/i);
    const href = (hrefMatch?.[1] || '').trim();
    if (!href || /^(https?:)?\/\//i.test(href)) return full;
    const target = findMatchingFile(files, baseDirPath, href, true);
    return target ? '' : full;
  });

  // Resolve relative image / icon / poster attributes
  doc = doc.replace(/(\b(?:src|poster|href)\s*=\s*)(["'])([^"']+)\2/gi, (full, pre, q, ref) => {
    const target = findMatchingFile(files, baseDirPath, ref);
    if (!target) return full;
    if (target.dataUrl) return `${pre}${q}${target.dataUrl}${q}`;
    if (/\.svg$/i.test(target.path) && target.content) {
      return `${pre}${q}${svgToDataUrl(target.content)}${q}`;
    }
    return full;
  });

  const resolveAssetPlaceholders = (code: string): string =>
    resolveBundledAssetPlaceholders(code, files);

  // Inject importmap FIRST in <head>, followed by runtime shim, optional Tailwind CDN, and CSS
  const importMapTag = `<script type="importmap">\n${JSON.stringify({ imports: bundle.importMap }, null, 2)}\n</script>`;
  const virtualFetchFiles = buildVirtualFetchPayload(files, baseDirPath);
  const virtualAssets = buildVirtualAssetLookup(files, baseDirPath);
  const runtimeTag = createPreviewRuntimeScript(baseDirPath, initialHash, virtualFetchFiles, virtualAssets);
  const tailwindTag =
    bundle.usesTailwind && !/cdn\.tailwindcss\.com/i.test(doc)
      ? buildTailwindCdnTag(bundle.tailwindDarkMode || detectTailwindDarkMode(files))
      : '';
  const hydratedCss = resolveBundledCssForPreview(files, bundle.cssCode, baseDirPath);
  const bundledCssTag = hydratedCss.trim()
    ? `<style data-draftline-bundled="true">\n${hydratedCss}\n</style>`
    : '';

  const headTopInject = [importMapTag, runtimeTag, tailwindTag].filter(Boolean).join('\n');
  if (/<head\b[^>]*>/i.test(doc)) {
    doc = doc.replace(/<head\b[^>]*>/i, (headOpen) => `${headOpen}\n${headTopInject}`);
  } else {
    doc = `${headTopInject}\n${doc}`;
  }

  if (bundledCssTag) {
    doc = insertBeforeClosingTag(doc, '</head>', bundledCssTag, 'prepend');
  }

  // Store compiled ESM as UTF-8 Base64 inside a non-executing script tag and launch via Blob dynamic import()
  // so arbitrary JS containing <!--, </script>, or HTML strings can never confuse the HTML5 parser,
  // and any CDN, importmap, syntax, or runtime errors are caught and surfaced cleanly.
  const deferredPrefix = deferredClassicScripts.length > 0 ? `${deferredClassicScripts.join('\n')}\n` : '';
  if (hasBundledJs) {
    const rewrittenBundledJs = resolveAssetPlaceholders(rewriteClientNavigationCalls(bundle.jsCode || ''));
    const utf8Bytes = new TextEncoder().encode(rewrittenBundledJs);
    let binaryJs = '';
    const b64Chunk = 0x8000;
    for (let i = 0; i < utf8Bytes.length; i += b64Chunk) {
      binaryJs += String.fromCharCode(...utf8Bytes.subarray(i, i + b64Chunk));
    }
    const bundleBase64 = btoa(binaryJs);
    const modulePayloadTag = `<script type="text/plain" id="__draftline_bundle_src__" data-draftline-bundled="true">${bundleBase64}</script>`;
    const moduleBootTag = `<script data-draftline-boot="true">
(function() {
  try {
    var srcEl = document.getElementById('__draftline_bundle_src__');
    var b64 = srcEl ? (srcEl.textContent || '').trim() : '';
    var binStr = atob(b64);
    var bytes = new Uint8Array(binStr.length);
    for (var i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    var blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript;charset=utf-8' }));
    import(blobUrl).then(function() {
      try { URL.revokeObjectURL(blobUrl); } catch (_) {}
    }).catch(function(err) {
      try { URL.revokeObjectURL(blobUrl); } catch (_) {}
      var msg = window.__draftlineFormatError
        ? window.__draftlineFormatError(err)
        : (err && err.message ? ((err.name || 'Error') + ': ' + err.message + (err.stack ? '\n' + err.stack : '')) : String(err));
      if (window.__draftlineReportModuleError) {
        window.__draftlineReportModuleError('Preview module error: ' + msg);
      } else {
        console.error(err);
      }
    });
  } catch (err) {
    var msg = window.__draftlineFormatError
      ? window.__draftlineFormatError(err)
      : (err && err.message ? ((err.name || 'Error') + ': ' + err.message + (err.stack ? '\n' + err.stack : '')) : String(err));
    if (window.__draftlineReportModuleError) {
      window.__draftlineReportModuleError('Preview boot error: ' + msg);
    } else {
      console.error(err);
    }
  }
})();
</${'script'}>`;
    doc = insertBeforeClosingTag(doc, '</body>', `${deferredPrefix}${modulePayloadTag}\n${moduleBootTag}`, 'append');
  } else if (deferredPrefix) {
    doc = insertBeforeClosingTag(doc, '</body>', deferredPrefix, 'append');
  }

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

const MAX_BINARY_UPLOAD_BYTES = 150_000_000;

export async function extractWorkspaceZipFile(file: File): Promise<{
  projectName: string;
  files: WorkspaceFile[];
  skippedFiles?: Array<{ path: string; reason: 'too_large' | 'unsupported' }>;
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
  const skippedFiles: Array<{ path: string; reason: 'too_large' | 'unsupported' }> = [];

  for (const entry of entries.slice(0, 300)) {
    const cleanPath = normalizeWorkspacePath(entry.name);
    if (!cleanPath) continue;

    if (isTextWorkspaceFile(cleanPath)) {
      const content = (await entry.async('string')).slice(0, 1_500_000);
      loadedFiles.push({ path: cleanPath, content, isBinary: false });
    } else {
      const mimeType = getBinaryMimeType(cleanPath);
      if (mimeType) {
        const buf = await entry.async('arraybuffer');
        if (buf.byteLength <= MAX_BINARY_UPLOAD_BYTES) {
          loadedFiles.push({
            path: cleanPath,
            content: '',
            isBinary: true,
            mimeType,
            dataUrl: await arrayBufferToDataUrl(buf, mimeType),
          });
        } else {
          skippedFiles.push({ path: cleanPath, reason: 'too_large' });
        }
      } else {
        skippedFiles.push({ path: cleanPath, reason: 'unsupported' });
      }
    }
  }

  if (loadedFiles.length === 0) {
    if (skippedFiles.some((s) => s.reason === 'too_large')) {
      throw new Error('Binary assets inside that ZIP exceed the 150 MB per-file limit.');
    }
    throw new Error('No supported website or code files found inside that ZIP archive.');
  }

  const baseName =
    file.name.replace(/\.zip$/i, '').replace(/[-_]+/g, ' ').trim() || 'Uploaded Site';

  return {
    projectName: baseName,
    files: loadedFiles,
    ...(skippedFiles.length > 0 ? { skippedFiles } : {}),
  };
}

export async function readBrowserFileList(fileList: FileList | File[]): Promise<{
  projectName: string;
  files: WorkspaceFile[];
  skippedFiles?: Array<{ path: string; reason: 'too_large' | 'unsupported' }>;
}> {
  const rawFiles = Array.from(fileList);
  const loaded: WorkspaceFile[] = [];
  const skippedFiles: Array<{ path: string; reason: 'too_large' | 'unsupported' }> = [];
  let folderRoot = '';

  for (const file of rawFiles) {
    if (loaded.length >= 300) break;
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const cleanPath = normalizeWorkspacePath(rel || file.name);
    if (!cleanPath || isIgnoredRepoOrBundlePath(cleanPath)) continue;

    if (rel && !folderRoot && rel.includes('/')) {
      folderRoot = rel.split('/')[0];
    }

    if (isTextWorkspaceFile(cleanPath) || file.type.startsWith('text/')) {
      const content = (await file.text()).slice(0, 1_500_000);
      loaded.push({ path: cleanPath, content, isBinary: false });
    } else {
      const isExplicitFilePick = !rel;
      const mimeType =
        getBinaryMimeType(cleanPath) ||
        (file.type || (isExplicitFilePick ? 'application/octet-stream' : null));
      if (mimeType) {
        if (file.size <= MAX_BINARY_UPLOAD_BYTES) {
          const dataUrl =
            typeof FileReader !== 'undefined' && typeof Blob !== 'undefined'
              ? await blobToDataUrl(file.slice(0, file.size, mimeType), mimeType)
              : await arrayBufferToDataUrl(await file.arrayBuffer(), mimeType);
          loaded.push({
            path: cleanPath,
            content: '',
            isBinary: true,
            mimeType,
            dataUrl,
          });
        } else {
          skippedFiles.push({ path: cleanPath, reason: 'too_large' });
        }
      } else {
        skippedFiles.push({ path: cleanPath, reason: 'unsupported' });
      }
    }
  }

  if (loaded.length === 0) {
    if (skippedFiles.some((s) => s.reason === 'too_large')) {
      throw new Error(
        `Skipped ${skippedFiles[0].path} because binary assets are limited to 150 MB per file.`,
      );
    }
    if (skippedFiles.length > 0) {
      throw new Error(`Unsupported file format for "${skippedFiles[0].path}".`);
    }
    throw new Error('No readable files detected in selection.');
  }

  const inferredName = folderRoot
    ? folderRoot.replace(/[-_]+/g, ' ').trim()
    : loaded[0].path.split('/').pop()?.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() ||
      'Uploaded Site';

  return {
    projectName: inferredName || 'Uploaded Site',
    files: loaded,
    ...(skippedFiles.length > 0 ? { skippedFiles } : {}),
  };
}

export async function extractCodeFromZipFile(file: File): Promise<{
  projectName: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  detectedFiles: string[];
  files: WorkspaceFile[];
}> {
  const { projectName, files } = await extractWorkspaceZipFile(file);
  const { htmlCode, cssCode, jsCode } = derivePrimaryCodeFromFiles(files);
  const hasModernSources = files.some(
    (f) => !f.isBinary && /\.(tsx|jsx|ts|mts|cts|vue|mjs|html?|css|scss|less)$/i.test(f.path),
  );
  if (!htmlCode && !cssCode && !jsCode && !hasModernSources) {
    throw new Error('No .html, .css, .js, .tsx, .ts, or .vue files found inside that ZIP archive.');
  }
  return {
    projectName,
    htmlCode:
      htmlCode || '<!doctype html><html><head><title>Uploaded Site</title></head><body><div id="root"></div></body></html>',
    cssCode,
    jsCode,
    detectedFiles: files.map((f) => f.path),
    files,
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
      params.isModified ? `Build Note: Includes your custom browser edits from Lostatom Workspace.` : '',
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

  const cssFiles = textFiles.filter((f) => /\.(css|scss|less)$/i.test(f.path));
  const jsFiles = textFiles.filter(
    (f) =>
      /\.(m?js|jsx|ts|tsx|mts|cts|vue)$/i.test(f.path) &&
      !/(^|\/)(vite|tailwind|postcss|vitest|playwright|next|eslint)\.config\./i.test(f.path),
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

  if (resolvedHtml && hasMultiplePagesOrAssets && !needsPreviewBundle(files)) {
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
  <p style="color:#52525b;line-height:1.6;">Published directly from Lostatom Workspace.</p>
  ${fileItems ? `<ul style="margin-top:20px;line-height:1.8;">${fileItems}</ul>` : ''}
</body>
</html>`;
  }

  const pkgContent = textFiles.find((f) => /(^|\/)package\.json$/i.test(f.path))?.content || '';
  const hasVite = /\b"vite"\s*:/i.test(pkgContent) || textFiles.some((f) => /(^|\/)vite\.config\./i.test(f.path));
  const hasNext = /\b"next"\s*:/i.test(pkgContent) || textFiles.some((f) => /(^|\/)next\.config\./i.test(f.path));
  const hasVue = jsFiles.some((f) => /\.vue$/i.test(f.path)) || /\b"vue"\s*:/i.test(pkgContent);
  const hasReactOrTs = jsFiles.some((f) => /\.(tsx?|jsx)$/i.test(f.path));
  const hasPython = textFiles.some((f) => /\.pyw?$/i.test(f.path));
  const hasTailwind =
    /tailwindcss|cdn\.tailwindcss\.com/i.test(resolvedHtml) ||
    /@import\s+['"]tailwindcss|@tailwind\s+/i.test(combinedCss) ||
    /\b"tailwindcss"\s*:|"@tailwindcss\/vite"\s*:/i.test(pkgContent);

  let stackLabel = 'HTML · CSS · JS';
  if (hasNext) stackLabel = hasTailwind ? 'Next.js · Tailwind' : 'Next.js · React';
  else if (hasVue) stackLabel = hasVite ? 'Vue 3 · Vite' : 'Vue 3';
  else if (hasReactOrTs && hasVite) stackLabel = hasTailwind ? 'Vite · React · Tailwind' : 'Vite · React · TS';
  else if (hasReactOrTs && hasTailwind) stackLabel = 'React · TS · Tailwind';
  else if (hasReactOrTs) stackLabel = 'React · TypeScript';
  else if (hasTailwind) stackLabel = 'HTML · Tailwind CSS';
  else if (hasPython) stackLabel = 'Python · Web';
  else if (!combinedCss.trim() && !combinedJs.trim()) stackLabel = 'HTML5 · Static';

  return {
    htmlCode: resolvedHtml.slice(0, 200000),
    cssCode: (hasMultiplePagesOrAssets && primaryHtml.trim() && !needsPreviewBundle(files) ? '' : combinedCss).slice(0, 100000),
    jsCode: (hasMultiplePagesOrAssets && primaryHtml.trim() && !needsPreviewBundle(files) ? '' : combinedJs).slice(0, 100000),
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
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.stl': 'model/stl',
  '.ktx2': 'image/ktx2',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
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




