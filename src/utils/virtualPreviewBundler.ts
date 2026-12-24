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

export type TailwindDarkModeStrategy = 'media' | 'class' | 'data-theme';

export interface PreviewBundleSuccess {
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

export function detectTailwindDarkMode(
  files: Array<{ path: string; content: string; isBinary?: boolean }>,
): TailwindDarkModeStrategy {
  let hasClassToggle = false;
  for (const f of files) {
    if (f.isBinary || !f.content) continue;
    const lower = f.path.toLowerCase();
    if (/\.(css|scss|less)$/.test(lower)) {
      const customDarkMatch = f.content.match(/@custom-variant\s+dark\b([^;]*);/i);
      if (customDarkMatch) {
        if (/data-theme/i.test(customDarkMatch[1])) return 'data-theme';
        return 'class';
      }
      if (/\[data-theme\s*=\s*['"]?dark['"]?\]/i.test(f.content)) {
        hasClassToggle = true;
      }
    }
    if (/tailwind\.config\.(?:js|cjs|mjs|ts)$/i.test(lower)) {
      if (/\bdarkMode\s*:\s*\[[^\]]*data-theme/i.test(f.content)) {
        return 'data-theme';
      }
      if (
        /\bdarkMode\s*:\s*(?:['"](?:class|selector)['"]|\[\s*['"](?:class|selector|variant)['"])/i.test(
          f.content,
        )
      ) {
        return 'class';
      }
    }
    if (/\.(html?|js|jsx|ts|tsx|mjs|cjs|vue|svelte)$/i.test(lower)) {
      if (
        /classList\.(?:add|remove|toggle)\s*\(\s*['"]dark['"]/.test(f.content) ||
        /classList\.contains\s*\(\s*['"]dark['"]\s*\)/.test(f.content) ||
        /<html\b[^>]*\bclass\s*=\s*["'][^"']*\bdark\b/i.test(f.content)
      ) {
        hasClassToggle = true;
      }
    }
  }
  return hasClassToggle ? 'class' : 'media';
}

export function buildTailwindCdnTag(darkMode: TailwindDarkModeStrategy = 'media'): string {
  if (darkMode === 'data-theme') {
    return `<script src="https://cdn.tailwindcss.com"></script>\n  <script>window.tailwind = window.tailwind || {}; window.tailwind.config = Object.assign({}, window.tailwind.config || {}, { darkMode: ['selector', '[data-theme="dark"]'] });</script>`;
  }
  if (darkMode === 'class') {
    return `<script src="https://cdn.tailwindcss.com"></script>\n  <script>window.tailwind = window.tailwind || {}; window.tailwind.config = Object.assign({}, window.tailwind.config || {}, { darkMode: 'selector' });</script>`;
  }
  return `<script src="https://cdn.tailwindcss.com"></script>`;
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
  '.mts',
  '.cts',
  '.mjs',
  '.cjs',
  '.json',
  '.jsonc',
  '.css',
  '.scss',
  '.less',
  '.vue',
  '/index.tsx',
  '/index.ts',
  '/index.jsx',
  '/index.js',
  '/index.mts',
  '/index.mjs',
];

const NODE_BUILTIN_MODULES = new Set([
  'assert',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'crypto',
  'dgram',
  'dns',
  'events',
  'fs',
  'fs/promises',
  'http',
  'http2',
  'https',
  'inspector',
  'module',
  'net',
  'os',
  'path',
  'path/posix',
  'path/win32',
  'perf_hooks',
  'process',
  'querystring',
  'readline',
  'stream',
  'stream/promises',
  'string_decoder',
  'timers',
  'timers/promises',
  'tls',
  'tty',
  'url',
  'util',
  'v8',
  'vm',
  'worker_threads',
  'zlib',
]);

const NEXT_SHIM_SPECIFIERS = new Set([
  'next/link',
  'next/image',
  'next/navigation',
  'next/router',
  'next/head',
  'next/script',
  'next/dynamic',
  'next/headers',
  'next/server',
  'next/cache',
  'next/font/google',
  'next/font/local',
  'server-only',
  'client-only',
]);

const DEFAULT_NODE_BUILTIN_EXPORTS: Record<string, string[]> = {
  crypto: [
    'createHash',
    'createHmac',
    'randomBytes',
    'randomUUID',
    'randomInt',
    'timingSafeEqual',
    'scrypt',
    'scryptSync',
    'pbkdf2',
    'pbkdf2Sync',
    'webcrypto',
    'getRandomValues',
  ],
  fs: [
    'readFile',
    'readFileSync',
    'writeFile',
    'writeFileSync',
    'appendFile',
    'appendFileSync',
    'existsSync',
    'mkdir',
    'mkdirSync',
    'readdir',
    'readdirSync',
    'stat',
    'statSync',
    'unlink',
    'unlinkSync',
    'rm',
    'rmSync',
    'createReadStream',
    'createWriteStream',
    'promises',
  ],
  'fs/promises': [
    'readFile',
    'writeFile',
    'appendFile',
    'mkdir',
    'readdir',
    'stat',
    'unlink',
    'rm',
    'access',
    'copyFile',
  ],
  path: ['join', 'resolve', 'dirname', 'basename', 'extname', 'normalize', 'relative', 'parse', 'sep', 'posix'],
  'path/posix': ['join', 'resolve', 'dirname', 'basename', 'extname', 'normalize', 'relative', 'sep'],
  'path/win32': ['join', 'resolve', 'dirname', 'basename', 'extname', 'normalize', 'relative', 'sep'],
  os: ['tmpdir', 'homedir', 'platform', 'cpus', 'arch', 'EOL', 'hostname', 'type'],
  util: ['promisify', 'inspect', 'format', 'types', 'TextEncoder', 'TextDecoder'],
  events: ['EventEmitter'],
  buffer: ['Buffer', 'Blob'],
  url: ['fileURLToPath', 'pathToFileURL', 'URL', 'URLSearchParams', 'parse', 'format'],
  child_process: ['spawn', 'exec', 'execSync', 'spawnSync', 'fork', 'execFile'],
  stream: ['Readable', 'Writable', 'Transform', 'Duplex', 'PassThrough', 'pipeline'],
  'stream/promises': ['pipeline', 'finished'],
  http: ['createServer', 'request', 'get', 'Agent'],
  https: ['createServer', 'request', 'get', 'Agent'],
  zlib: ['gzip', 'gunzip', 'gzipSync', 'gunzipSync', 'deflate', 'inflate'],
};

function collectNodeStubNamedExports(
  fileMap: Map<string, VirtualBundleFile>,
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  const ensureSet = (mod: string): Set<string> => {
    const clean = mod.replace(/^node:/i, '');
    let set = map.get(clean);
    if (!set) {
      set = new Set(DEFAULT_NODE_BUILTIN_EXPORTS[clean] || []);
      map.set(clean, set);
    }
    return set;
  };
  for (const mod of Object.keys(DEFAULT_NODE_BUILTIN_EXPORTS)) {
    ensureSet(mod);
  }

  const importExportRe =
    /(?:^|\n|;)\s*(?:import|export)\s+(?:type\s+)?(?:[\w*$]+\s*,\s*)?\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g;

  for (const f of fileMap.values()) {
    if (f.isBinary || !/\.(?:tsx?|jsx?|mts|cts|mjs|cjs)$/i.test(f.path)) continue;
    let m: RegExpExecArray | null;
    importExportRe.lastIndex = 0;
    while ((m = importExportRe.exec(f.content)) !== null) {
      const spec = (m[2] || '').trim();
      const baseSpec = spec.replace(/^node:/i, '');
      if (!spec.startsWith('node:') && !NODE_BUILTIN_MODULES.has(baseSpec)) continue;
      const targetSet = ensureSet(baseSpec);
      for (const rawPart of m[1].split(',')) {
        const cleaned = rawPart.trim().replace(/^type\s+/, '');
        if (!cleaned) continue;
        const origName = cleaned.split(/\s+as\s+/)[0]?.trim() || '';
        if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(origName) && origName !== 'default') {
          targetSet.add(origName);
        }
      }
    }
  }
  return map;
}

const SERVER_OR_CONFIG_FILE_RE =
  /(^|\/)(server|backend|vite\.config|tailwind\.config|postcss\.config|vitest\.config|playwright\.config|next\.config|eslint\.config|drizzle\.config|tailwind|postcss|playwright)\.(ts|tsx|js|jsx|mjs|cjs)$/i;

interface PathAliasRule {
  prefix: string;
  exact: boolean;
  targets: string[];
}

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

function buildSuffixIndex(fileMap: Map<string, VirtualBundleFile>): Map<string, VirtualBundleFile> {
  const suffixMap = new Map<string, VirtualBundleFile>();
  // Sort shallowest paths first so shallow files win if duplicate suffixes exist
  const entries = Array.from(fileMap.entries()).sort(
    ([a], [b]) => a.split('/').length - b.split('/').length || a.localeCompare(b),
  );
  for (const [key, val] of entries) {
    const parts = key.toLowerCase().split('/');
    for (let i = 0; i < parts.length; i += 1) {
      const sub = parts.slice(i).join('/');
      if (!suffixMap.has(sub)) {
        suffixMap.set(sub, val);
      }
    }
  }
  return suffixMap;
}

function stripJsonCommentsAndTrailingCommas(raw: string): string {
  let out = '';
  let inStr = false;
  let strChar = '';
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (inStr) {
      out += ch;
      if (ch === '\\' && i + 1 < raw.length) {
        out += raw[i + 1];
        i += 2;
        continue;
      }
      if (ch === strChar) inStr = false;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = true;
      strChar = ch;
      out += ch;
      i++;
      continue;
    }
    if (ch === '/' && raw[i + 1] === '/') {
      while (i < raw.length && raw[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && raw[i + 1] === '*') {
      const end = raw.indexOf('*/', i + 2);
      i = end === -1 ? raw.length : end + 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function extractProjectPathAliases(fileMap: Map<string, VirtualBundleFile>): {
  baseUrls: string[];
  aliases: PathAliasRule[];
} {
  const baseUrls: string[] = [];
  const aliases: PathAliasRule[] = [];

  for (const cfgName of ['tsconfig.app.json', 'tsconfig.json', 'jsconfig.json']) {
    const cfg =
      fileMap.get(cfgName) ||
      Array.from(fileMap.values()).find(
        (f) => !f.isBinary && f.path.toLowerCase().endsWith(`/${cfgName}`),
      );
    if (!cfg || cfg.isBinary) continue;
    try {
      const parsed = JSON.parse(stripJsonCommentsAndTrailingCommas(cfg.content)) as {
        compilerOptions?: {
          baseUrl?: unknown;
          paths?: Record<string, unknown>;
        };
      };
      const cfgDir = cfg.path.includes('/') ? cfg.path.slice(0, cfg.path.lastIndexOf('/')) : '';
      const rawBase =
        typeof parsed.compilerOptions?.baseUrl === 'string'
          ? parsed.compilerOptions.baseUrl
          : '.';
      const resolvedBase = sanitizeVirtualPath(
        cfgDir ? `${cfgDir}/${rawBase}` : rawBase,
      );
      if (resolvedBase && !baseUrls.includes(resolvedBase)) {
        baseUrls.push(resolvedBase);
      }
      const pathsObj = parsed.compilerOptions?.paths;
      if (pathsObj && typeof pathsObj === 'object') {
        for (const [pattern, targetList] of Object.entries(pathsObj)) {
          if (!Array.isArray(targetList)) continue;
          const isWild = pattern.endsWith('/*');
          const prefix = isWild ? pattern.slice(0, -1) : pattern;
          const targets = targetList
            .filter((t): t is string => typeof t === 'string')
            .map((t) => {
              const cleanT = isWild && t.endsWith('/*') ? t.slice(0, -1) : t;
              return sanitizeVirtualPath(resolvedBase ? `${resolvedBase}/${cleanT}` : cleanT);
            })
            .filter(Boolean);
          if (prefix && targets.length > 0) {
            aliases.push({ prefix, exact: !isWild, targets });
          }
        }
      }
    } catch {
      // ignore malformed tsconfig/jsconfig
    }
  }

  for (const viteCfgName of ['vite.config.ts', 'vite.config.js', 'vite.config.mjs']) {
    const cfg =
      fileMap.get(viteCfgName) ||
      Array.from(fileMap.values()).find(
        (f) => !f.isBinary && f.path.toLowerCase().endsWith(`/${viteCfgName}`),
      );
    if (!cfg || cfg.isBinary) continue;
    const aliasMatches = cfg.content.matchAll(
      /['"]([^'"]+)['"]\s*:\s*(?:path\.resolve\([^,]+,\s*['"]([^'"]+)['"]\)|new\s+URL\(\s*['"]([^'"]+)['"][^)]*\)|['"]([^'"]+)['"])/g,
    );
    for (const m of aliasMatches) {
      const key = (m[1] || '').trim();
      const rawTarget = (m[2] || m[3] || m[4] || '').trim();
      if (!key || !rawTarget) continue;
      const normalizedTarget = sanitizeVirtualPath(rawTarget.replace(/^\.\//, ''));
      if (!normalizedTarget) continue;
      const prefix = key.endsWith('/') ? key : `${key}/`;
      aliases.push({ prefix, exact: false, targets: [`${normalizedTarget}/`] });
      aliases.push({ prefix: key, exact: true, targets: [normalizedTarget] });
    }
  }

  return { baseUrls, aliases };
}

function parseWorkspaceEnvVars(fileMap: Map<string, VirtualBundleFile>): Record<string, string> {
  const vars: Record<string, string> = {};
  const envPriority = ['.env', '.env.development', '.env.local', '.env.development.local'];
  for (const envName of envPriority) {
    const file =
      fileMap.get(envName) ||
      Array.from(fileMap.values()).find(
        (f) => !f.isBinary && f.path.toLowerCase().endsWith(`/${envName}`),
      );
    if (!file || file.isBinary) continue;
    for (const rawLine of file.content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim().replace(/^export\s+/, '');
      if (!/^(?:VITE_|PUBLIC_|NEXT_PUBLIC_|REACT_APP_)[A-Z0-9_]+$/i.test(key)) continue;
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      vars[key] = val;
    }
  }
  return vars;
}

function findVirtualFile(
  fileMap: Map<string, VirtualBundleFile>,
  lowerMap: Map<string, string>,
  suffixMap: Map<string, VirtualBundleFile>,
  baseFilePath: string,
  specifier: string,
  aliasConfig?: { baseUrls: string[]; aliases: PathAliasRule[] },
): VirtualBundleFile | undefined {
  const cleanSpec = specifier.split('?')[0].split('#')[0].trim();
  if (!cleanSpec) return undefined;

  const candidateBases: string[] = [];

  if (aliasConfig?.aliases.length) {
    for (const rule of aliasConfig.aliases) {
      if (rule.exact && cleanSpec === rule.prefix) {
        for (const t of rule.targets) candidateBases.push(t);
      } else if (!rule.exact && cleanSpec.startsWith(rule.prefix)) {
        const rest = cleanSpec.slice(rule.prefix.length);
        for (const t of rule.targets) {
          const base = t.endsWith('/') ? `${t}${rest}` : `${t}/${rest}`;
          candidateBases.push(sanitizeVirtualPath(base));
        }
      }
    }
  }

  if (cleanSpec.startsWith('@/') || cleanSpec.startsWith('~/')) {
    const sub = sanitizeVirtualPath(cleanSpec.slice(2));
    if (sub) {
      const importerTop = baseFilePath.includes('/') ? baseFilePath.split('/')[0] : '';
      if (importerTop && importerTop.toLowerCase() !== 'src') {
        candidateBases.push(`${importerTop}/src/${sub}`, `${importerTop}/${sub}`);
      }
      candidateBases.push(`src/${sub}`, sub);
    }
  } else if (cleanSpec.startsWith('/') || cleanSpec.startsWith('.')) {
    const relResolved = resolveVirtualRelativePath(baseFilePath, cleanSpec);
    if (relResolved) candidateBases.push(relResolved);
    if (cleanSpec.startsWith('/')) {
      const stripped = sanitizeVirtualPath(cleanSpec);
      if (stripped) {
        const importerTop = baseFilePath.includes('/') ? baseFilePath.split('/')[0] : '';
        if (importerTop && importerTop.toLowerCase() !== 'src' && !stripped.toLowerCase().startsWith(`${importerTop.toLowerCase()}/`)) {
          candidateBases.push(
            `${importerTop}/${stripped}`,
            `${importerTop}/public/${stripped}`,
            `${importerTop}/src/${stripped}`,
          );
        }
        if (!candidateBases.includes(stripped)) candidateBases.push(stripped);
        if (!stripped.startsWith('public/')) candidateBases.push(`public/${stripped}`);
        if (!stripped.startsWith('src/')) candidateBases.push(`src/${stripped}`);
      }
    }
  } else {
    // Support bare local module imports under baseUrl, importerTop, src/, or public/
    const stripped = sanitizeVirtualPath(cleanSpec);
    if (stripped) {
      for (const bu of aliasConfig?.baseUrls || []) {
        candidateBases.push(sanitizeVirtualPath(`${bu}/${stripped}`));
      }
      const importerTop = baseFilePath.includes('/') ? baseFilePath.split('/')[0] : '';
      if (
        importerTop &&
        importerTop.toLowerCase() !== 'src' &&
        importerTop.toLowerCase() !== 'public' &&
        !stripped.toLowerCase().startsWith(`${importerTop.toLowerCase()}/`)
      ) {
        candidateBases.push(
          `${importerTop}/${stripped}`,
          `${importerTop}/src/${stripped}`,
          `${importerTop}/public/${stripped}`,
        );
      }
      candidateBases.push(stripped, `src/${stripped}`, `public/${stripped}`);
    }
  }

  for (const base of candidateBases) {
    if (!base) continue;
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
  if (bare && (cleanSpec.startsWith('.') || cleanSpec.startsWith('/') || cleanSpec.startsWith('@/') || cleanSpec.startsWith('~/'))) {
    const bareLower = bare.toLowerCase();
    for (const ext of CODE_TRY_EXTENSIONS) {
      const hit = suffixMap.get(`${bareLower}${ext}`);
      if (hit) return hit;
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
  css = css.replace(/@plugin\s+['"][^'"]+['"]\s*(?:\{[\s\S]*?\}|;)/gi, () => {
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

function shortStableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 6);
}

function transformCssModule(
  filePath: string,
  rawCss: string,
): { css: string; exportsObj: Record<string, string>; detectedTailwind: boolean } {
  const { css: cleanCss, detectedTailwind } = sanitizeCssForEsbuild(rawCss);
  const hash = shortStableHash(filePath);
  const exportsObj: Record<string, string> = {};

  // Scope class names in selectors outside declarations/comments/urls
  let out = '';
  let i = 0;
  let braceDepth = 0;
  let inGlobal = false;
  const len = cleanCss.length;

  while (i < len) {
    const ch = cleanCss[i];
    if (ch === '/' && cleanCss[i + 1] === '*') {
      const end = cleanCss.indexOf('*/', i + 2);
      const sliceEnd = end === -1 ? len : end + 2;
      out += cleanCss.slice(i, sliceEnd);
      i = sliceEnd;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      const start = i;
      i++;
      while (i < len) {
        if (cleanCss[i] === '\\') {
          i += 2;
          continue;
        }
        if (cleanCss[i] === q) {
          i++;
          break;
        }
        i++;
      }
      out += cleanCss.slice(start, i);
      continue;
    }
    if (ch === '{') {
      braceDepth++;
      out += ch;
      i++;
      continue;
    }
    if (ch === '}') {
      if (braceDepth > 0) braceDepth--;
      if (braceDepth === 0) inGlobal = false;
      out += ch;
      i++;
      continue;
    }
    if (braceDepth === 0 && cleanCss.startsWith(':global(', i)) {
      inGlobal = true;
      out += ':global(';
      i += 8;
      continue;
    }
    if (braceDepth === 0 && ch === '.' && !inGlobal) {
      const m = cleanCss.slice(i + 1).match(/^([A-Za-z_-][A-Za-z0-9_-]*)/);
      if (m) {
        const clsName = m[1];
        const scoped = `${clsName}_m_${hash}`;
        exportsObj[clsName] = scoped;
        out += `.${scoped}`;
        i += 1 + clsName.length;
        continue;
      }
    }
    out += ch;
    i++;
  }

  return { css: out, exportsObj, detectedTailwind };
}

function compileVueSfcToModule(
  filePath: string,
  rawSfc: string,
): { code: string; cssChunks: string[] } {
  const cssChunks: string[] = [];
  const styleRe = /<style\b([^>]*)>([\s\S]*?)<\/style>/gi;
  let styleMatch: RegExpExecArray | null;
  while ((styleMatch = styleRe.exec(rawSfc)) !== null) {
    const body = (styleMatch[2] || '').trim();
    if (body) cssChunks.push(body);
  }

  const templateMatch = rawSfc.match(/<template\b[^>]*>([\s\S]*?)<\/template>/i);
  const templateHtml = (templateMatch?.[1] || '<div></div>').trim();

  const scriptSetupMatch = rawSfc.match(/<script\b([^>]*\bsetup\b[^>]*)>([\s\S]*?)<\/script>/i);
  const scriptStdMatch = rawSfc.match(/<script\b((?:(?!\bsetup\b)[^>])*)>([\s\S]*?)<\/script>/i);

  if (scriptSetupMatch) {
    const rawScript = (scriptSetupMatch[2] || '').trim();
    const importLines: string[] = [];
    const bodyLines: string[] = [];
    const exposedNames = new Set<string>();

    for (const line of rawScript.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (/^import\s+/.test(trimmed)) {
        importLines.push(line);
        const defMatch = trimmed.match(/^import\s+([A-Za-z_$][\w$]*)/);
        if (defMatch) exposedNames.add(defMatch[1]);
        const namedMatch = trimmed.match(/\{([^}]+)\}/);
        if (namedMatch) {
          for (const part of namedMatch[1].split(',')) {
            const asParts = part.trim().split(/\s+as\s+/);
            const ident = (asParts[1] || asParts[0] || '').trim();
            if (/^[A-Za-z_$][\w$]*$/.test(ident)) exposedNames.add(ident);
          }
        }
      } else {
        bodyLines.push(line);
        const declMatch = trimmed.match(
          /^(?:export\s+)?(?:const|let|var|async\s+function|function)\s+([A-Za-z_$][\w$]*)/,
        );
        if (declMatch) exposedNames.add(declMatch[1]);
      }
    }

    const cleanBody = bodyLines
      .join('\n')
      .replace(/\bdefineProps\s*(?:<[^>]+>)?\s*\(([^)]*)\)/g, '(__props)')
      .replace(/\bdefineEmits\s*(?:<[^>]+>)?\s*\(([^)]*)\)/g, '(() => __emit)');

    const returnKeys = Array.from(exposedNames).join(', ');
    const code = `
${importLines.join('\n')}
const __sfc_comp = {
  name: ${JSON.stringify(filePath.split('/').pop()?.replace(/\.vue$/i, '') || 'VueComponent')},
  setup(__props, { emit: __emit }) {
    ${cleanBody}
    return { ${returnKeys} };
  },
  template: ${JSON.stringify(templateHtml)},
};
export default __sfc_comp;
`;
    return { code, cssChunks };
  }

  if (scriptStdMatch) {
    const rawScript = (scriptStdMatch[2] || '').trim();
    if (/export\s+default\s+/m.test(rawScript)) {
      const transformed = rawScript.replace(
        /export\s+default\s+/,
        'const __sfc_default = ',
      );
      const code = `
${transformed}
if (__sfc_default && typeof __sfc_default === 'object' && !__sfc_default.template) {
  __sfc_default.template = ${JSON.stringify(templateHtml)};
}
export default __sfc_default;
`;
      return { code, cssChunks };
    }
    return {
      code: `${rawScript}\nexport default { template: ${JSON.stringify(templateHtml)} };`,
      cssChunks,
    };
  }

  return {
    code: `export default { template: ${JSON.stringify(templateHtml)} };`,
    cssChunks,
  };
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
          if (!charsetRule) {
            charsetRule = rawCss.slice(i, end).trim();
          }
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

function pickHtmlEntry(
  fileMap: Map<string, VirtualBundleFile>,
  requestedEntryPath?: string | null,
): VirtualBundleFile | undefined {
  const htmlFiles = Array.from(fileMap.values())
    .filter((f) => !f.isBinary && /\.html?$/i.test(f.path))
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length);

  if (requestedEntryPath && /\.html?$/i.test(requestedEntryPath)) {
    const reqLower = sanitizeVirtualPath(requestedEntryPath).toLowerCase();
    const match = htmlFiles.find((f) => f.path.toLowerCase() === reqLower);
    if (match) return match;
  }

  if (requestedEntryPath && /\.(tsx?|jsx|mts|cts|mjs|js|vue)$/i.test(requestedEntryPath)) {
    return (
      htmlFiles.find((f) => f.path.toLowerCase() === 'index.html') ||
      htmlFiles.find((f) => f.path.toLowerCase() === 'public/index.html')
    );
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
  suffixMap: Map<string, VirtualBundleFile>,
  aliasConfig: { baseUrls: string[]; aliases: PathAliasRule[] },
  htmlFile?: VirtualBundleFile,
  requestedEntryPath?: string | null,
): {
  entryFile?: VirtualBundleFile;
  extraEntryFiles: VirtualBundleFile[];
  inlineHtmlModuleCode?: string;
  wrapAsAppDefault: boolean;
  htmlScriptSrcs: string[];
} {
  const htmlScriptSrcs: string[] = [];
  const htmlMatchedFiles: VirtualBundleFile[] = [];

  const ESM_IMPORT_EXPORT_RE =
    /(?:^|[;\n\r])\s*(?:import|export)\s+(?:type\s+)?(?:[*{\w$]|['"(])|\bimport\s*\(\s*['"]/m;

  const isFrameworkAppCandidate = (f: VirtualBundleFile): boolean => {
    if (f.isBinary) return false;
    if (/\.(tsx|jsx|vue)$/i.test(f.path)) return true;
    if (/(^|\/)(?:App|main|index)\.(ts|js|mjs)$/i.test(f.path)) {
      return /\bfrom\s+['"](?:react|react-dom|vue)(?:\/[^'"]*)?['"]/.test(f.content);
    }
    return false;
  };

  const shouldWrapFileAsAppDefault = (f: VirtualBundleFile): boolean => {
    if (/\.(tsx|jsx|vue)$/i.test(f.path)) {
      return !/(?:createRoot|hydrateRoot|ReactDOM\.render|createApp)\s*\(/.test(f.content);
    }
    if (/(^|\/)App\.(ts|js)$/i.test(f.path)) {
      return (
        (/\bfrom\s+['"](?:react|vue)['"]/.test(f.content) ||
          /export\s+default\s+function\b/.test(f.content)) &&
        !/(?:createRoot|hydrateRoot|ReactDOM\.render|createApp)\s*\(/.test(f.content)
      );
    }
    return false;
  };

  if (requestedEntryPath && /\.(tsx?|jsx|mts|cts|mjs|js|vue)$/i.test(requestedEntryPath)) {
    const reqClean = sanitizeVirtualPath(requestedEntryPath);
    const reqHit =
      fileMap.get(reqClean) || fileMap.get(lowerMap.get(reqClean.toLowerCase()) || '');
    if (reqHit && !reqHit.isBinary) {
      const isMainStyle = /(^|\/)(?:main|index)\.(tsx?|jsx|mts|mjs|js)$/i.test(reqHit.path);
      return {
        entryFile: reqHit,
        extraEntryFiles: [],
        wrapAsAppDefault: !isMainStyle && shouldWrapFileAsAppDefault(reqHit),
        htmlScriptSrcs,
      };
    }
  }

  if (htmlFile) {
    const scriptTags = htmlFile.content.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi);
    let inlineHtmlModuleCode = '';
    const classicMatchedFiles: VirtualBundleFile[] = [];
    let hasClassicLocalScript = false;

    for (const tagMatch of scriptTags) {
      const attrs = tagMatch[1] || '';
      const body = (tagMatch[2] || '').trim();
      const srcMatch =
        attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i) ||
        attrs.match(/\bsrc\s*=\s*([^\s>]+)/i);
      const src = (srcMatch?.[1] || '').trim();
      const isModule = /\btype\s*=\s*(?:["']module["']|module\b)/i.test(attrs);
      const isCompiledExt = /\.(?:tsx?|jsx|mts|vue)$/i.test(src);

      if (!src) {
        if (isModule && body && /\bimport(?:\s+|\s*\()/.test(body)) {
          inlineHtmlModuleCode += `${body}\n`;
        }
        continue;
      }
      if (/^(?:https?:)?\/\//i.test(src)) continue;

      const found = findVirtualFile(
        fileMap,
        lowerMap,
        suffixMap,
        htmlFile.path,
        src,
        aliasConfig,
      );
      const scriptUsesEsm = Boolean(found && !found.isBinary && ESM_IMPORT_EXPORT_RE.test(found.content));

      if (!isModule && !isCompiledExt && !scriptUsesEsm) {
        hasClassicLocalScript = true;
        if (found && !found.isBinary && !classicMatchedFiles.some((f) => f.path === found.path)) {
          classicMatchedFiles.push(found);
        }
        continue;
      }

      if (!htmlScriptSrcs.includes(src)) htmlScriptSrcs.push(src);
      if (found && !found.isBinary && !htmlMatchedFiles.some((f) => f.path === found.path)) {
        htmlMatchedFiles.push(found);
      }
    }

    if (htmlMatchedFiles.length > 0) {
      const first = htmlMatchedFiles[0];
      return {
        entryFile: first,
        extraEntryFiles: htmlMatchedFiles.slice(1),
        inlineHtmlModuleCode: inlineHtmlModuleCode.trim() || undefined,
        wrapAsAppDefault:
          htmlMatchedFiles.length === 1 &&
          !inlineHtmlModuleCode.trim() &&
          /(^|\/)App\.(tsx|jsx|ts|js|vue)$/i.test(first.path) &&
          shouldWrapFileAsAppDefault(first),
        htmlScriptSrcs,
      };
    }

    if (inlineHtmlModuleCode.trim()) {
      return {
        entryFile: { path: htmlFile.path, content: inlineHtmlModuleCode },
        extraEntryFiles: [],
        inlineHtmlModuleCode,
        wrapAsAppDefault: false,
        htmlScriptSrcs,
      };
    }

    // Classic HTML page with explicit local classic <script src="..."> tags:
    // render directly with its own classic scripts & CSS unless it's a root/CRA shell loading helper scripts alongside a framework app.
    if (hasClassicLocalScript) {
      const hasRootMount = /\bid\s*=\s*["'](?:root|app|__next)["']/i.test(htmlFile.content);
      const hasFrameworkApp = Array.from(fileMap.values()).some(isFrameworkAppCandidate);
      const isIndexHtml = /(?:^|\/)index\.html?$/i.test(htmlFile.path);
      const classicOwnsMainEntry = classicMatchedFiles.some((f) =>
        /(?:^|\/)(?:main|index|app|script)\.(?:m?js|cjs)$/i.test(f.path),
      );
      if (!hasRootMount || !hasFrameworkApp || !isIndexHtml || classicOwnsMainEntry) {
        return {
          entryFile: undefined,
          extraEntryFiles: [],
          wrapAsAppDefault: false,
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
    'src/main.js',
    'src/index.js',
    'main.js',
    'index.js',
  ];

  for (const p of preferredPaths) {
    const exact = fileMap.get(p) || fileMap.get(lowerMap.get(p.toLowerCase()) || '');
    if (exact && !exact.isBinary) {
      return { entryFile: exact, extraEntryFiles: [], wrapAsAppDefault: false, htmlScriptSrcs };
    }
  }

  for (const p of preferredPaths) {
    const subMatch = suffixMap.get(p.toLowerCase());
    if (subMatch && !subMatch.isBinary) {
      return { entryFile: subMatch, extraEntryFiles: [], wrapAsAppDefault: false, htmlScriptSrcs };
    }
  }

  const appCandidates = [
    'src/App.tsx',
    'App.tsx',
    'src/App.jsx',
    'App.jsx',
    'src/App.vue',
    'App.vue',
    'src/app/page.tsx',
    'app/page.tsx',
    'src/app/page.jsx',
    'app/page.jsx',
    'src/pages/index.tsx',
    'pages/index.tsx',
    'src/pages/index.jsx',
    'pages/index.jsx',
  ];
  for (const p of appCandidates) {
    const exact = fileMap.get(p) || fileMap.get(lowerMap.get(p.toLowerCase()) || '');
    if (exact && !exact.isBinary) {
      return { entryFile: exact, extraEntryFiles: [], wrapAsAppDefault: true, htmlScriptSrcs };
    }
  }

  for (const p of appCandidates) {
    const subMatch = suffixMap.get(p.toLowerCase());
    if (subMatch && !subMatch.isBinary) {
      return { entryFile: subMatch, extraEntryFiles: [], wrapAsAppDefault: true, htmlScriptSrcs };
    }
  }

  const secondaryScriptPaths = [
    'src/app.ts',
    'app.ts',
    'src/app.js',
    'app.js',
    'src/script.ts',
    'script.ts',
    'src/script.js',
    'script.js',
  ];
  for (const p of secondaryScriptPaths) {
    const exact = fileMap.get(p) || fileMap.get(lowerMap.get(p.toLowerCase()) || '');
    if (exact && !exact.isBinary) {
      return { entryFile: exact, extraEntryFiles: [], wrapAsAppDefault: false, htmlScriptSrcs };
    }
  }
  for (const p of secondaryScriptPaths) {
    const subMatch = suffixMap.get(p.toLowerCase());
    if (subMatch && !subMatch.isBinary) {
      return { entryFile: subMatch, extraEntryFiles: [], wrapAsAppDefault: false, htmlScriptSrcs };
    }
  }

  const isClientCandidate = (f: VirtualBundleFile) =>
    !f.isBinary &&
    !/\.d\.ts$/i.test(f.path) &&
    !SERVER_OR_CONFIG_FILE_RE.test(f.path) &&
    !/(?:^|\/)(?:server|backend|api|scripts)\//i.test(f.path);

  const firstTsxOrJsx = Array.from(fileMap.values()).find(
    (f) => isClientCandidate(f) && /\.(tsx|jsx|vue)$/i.test(f.path),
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
    (f) => isClientCandidate(f) && /\.(ts|mts|js|mjs)$/i.test(f.path),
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

  const suffixMap = buildSuffixIndex(fileMap);
  const aliasConfig = extractProjectPathAliases(fileMap);
  const envVars = parseWorkspaceEnvVars(fileMap);
  const htmlFile = pickHtmlEntry(fileMap, requestedEntryPath);
  const { entryFile, extraEntryFiles, inlineHtmlModuleCode, wrapAsAppDefault, htmlScriptSrcs } =
    pickCodeEntry(fileMap, lowerMap, suffixMap, aliasConfig, htmlFile, requestedEntryPath);

  if (!entryFile && !htmlFile) {
    return {
      ok: false,
      errors: [
        {
          file: 'workspace',
          line: 1,
          column: 1,
          text: 'Could not find a .tsx, .ts, .jsx, .js, or .vue entry file (e.g. index.tsx, src/main.tsx, or App.tsx).',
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

  let usesTailwind = Boolean(
    pkgDeps.tailwindcss || pkgDeps['@tailwindcss/vite'] || pkgDeps['@tailwindcss/postcss'],
  );
  const tailwindDarkMode = detectTailwindDarkMode(rawFiles);
  for (const f of fileMap.values()) {
    if (f.isBinary) continue;
    if (/\.html?$/i.test(f.path) && /cdn\.tailwindcss\.com/i.test(f.content)) {
      usesTailwind = true;
    }
    if (
      /\.(tsx|jsx|vue|html?)$/i.test(f.path) &&
      /\bclass(?:Name)?\s*=/.test(f.content) &&
      /\b(?:px-\d|py-\d|gap-\d|items-center|justify-between|rounded-(?:md|lg|xl|full)|text-(?:xs|sm|base|lg|xl|2xl)|bg-(?:white|black|slate|zinc|gray|neutral|blue|indigo|emerald|red)-\d{2,3}|dark:)/.test(
        f.content,
      )
    ) {
      usesTailwind = true;
    }
    if (
      /\.(css|scss|less)$/i.test(f.path) &&
      /@import\s+['"]tailwindcss|@tailwind|@theme|@custom-variant/i.test(f.content)
    ) {
      usesTailwind = true;
    }
  }

  const loadedCssPaths = new Set<string>();
  const resolveLinkedCssRecursively = (
    rawCss: string,
    cssPath: string,
    visited = new Set<string>(),
  ): string => {
    visited.add(cssPath.toLowerCase());
    const sanitized = sanitizeCssForEsbuild(rawCss);
    if (sanitized.detectedTailwind) usesTailwind = true;
    let resolved = sanitized.css.replace(
      /@import\s+(?:url\(\s*(['"]?)([^)'"]+)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*);/gi,
      (full, _q1, urlPath: string | undefined, _q2, strPath: string | undefined, media: string) => {
        const ref = (urlPath || strPath || '').trim();
        if (!ref || /^(https?:|data:|blob:|\/\/)/i.test(ref)) return full;
        const target = findVirtualFile(
          fileMap,
          lowerMap,
          suffixMap,
          cssPath,
          ref,
          aliasConfig,
        );
        if (!target || target.isBinary || visited.has(target.path.toLowerCase())) {
          return full;
        }
        const nested = resolveLinkedCssRecursively(target.content, target.path, new Set(visited));
        const cleanMedia = (media || '').trim();
        return cleanMedia ? `@media ${cleanMedia} {\n${nested}\n}` : nested;
      },
    );
    resolved = resolved.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (full, quote, rawUrl: string) => {
      if (!rawUrl || /^(https?:|data:|blob:|\/\/|#)/i.test(rawUrl.trim())) return full;
      const target = findVirtualFile(
        fileMap,
        lowerMap,
        suffixMap,
        cssPath,
        rawUrl,
        aliasConfig,
      );
      if (!target) return full;
      if (target.dataUrl) {
        return `url(${quote || '"'}${target.dataUrl}${quote || '"'})`;
      }
      if (/\.svg$/i.test(target.path) && target.content) {
        return `url("${`data:image/svg+xml;utf8,${encodeURIComponent(target.content).replace(/'/g, '%27')}`}")`;
      }
      if (target.isBinary) {
        return `url(${quote || '"'}/${target.path}${quote || '"'})`;
      }
      return full;
    });
    return resolved;
  };

  const collectHtmlAndFallbackCss = (initialCss: string): string => {
    let combined = initialCss;
    if (htmlFile) {
      const linkedCssBlocks: string[] = [];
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
        const cssTarget = findVirtualFile(
          fileMap,
          lowerMap,
          suffixMap,
          htmlFile.path,
          href,
          aliasConfig,
        );
        if (cssTarget && !cssTarget.isBinary) {
          loadedCssPaths.add(cssTarget.path.toLowerCase());
          linkedCssBlocks.push(resolveLinkedCssRecursively(cssTarget.content, cssTarget.path));
        }
      }
      if (linkedCssBlocks.length > 0) {
        combined = `${linkedCssBlocks.join('\n')}\n${combined}`;
      }
    }

    if (loadedCssPaths.size === 0) {
      const unlinkedCssBlocks: string[] = [];
      for (const f of fileMap.values()) {
        const lower = f.path.toLowerCase();
        if (
          f.isBinary ||
          !/\.(css|scss|less)$/i.test(lower) ||
          /\.module\.(css|scss|less)$/i.test(lower) ||
          loadedCssPaths.has(lower)
        ) {
          continue;
        }
        loadedCssPaths.add(lower);
        unlinkedCssBlocks.push(resolveLinkedCssRecursively(f.content, f.path));
      }
      if (unlinkedCssBlocks.length > 0) {
        combined = `${unlinkedCssBlocks.join('\n')}\n${combined}`;
      }
    }

    return hoistCssAtImports(combined);
  };

  const buildBaseImportMap = (): Record<string, string> => ({
    react: `https://esm.sh/react@${reactVer}`,
    'react/': `https://esm.sh/react@${reactVer}/`,
    'react-dom': `https://esm.sh/react-dom@${reactDomVer}?deps=react@${reactVer}`,
    'react-dom/': `https://esm.sh/react-dom@${reactDomVer}/?deps=react@${reactVer}`,
    'react-dom/client': `https://esm.sh/react-dom@${reactDomVer}/client?deps=react@${reactVer}`,
  });

  if (!entryFile && htmlFile) {
    return {
      ok: true,
      entryPoint: htmlFile.path,
      bundledFromHtml: htmlFile.path,
      jsCode: '',
      cssCode: collectHtmlAndFallbackCss(''),
      importMap: buildBaseImportMap(),
      usesTailwind,
      tailwindDarkMode,
      inlinedEntrySrcs: htmlScriptSrcs,
      warnings: [],
    };
  }

  if (!entryFile) {
    return {
      ok: false,
      errors: [
        {
          file: 'workspace',
          line: 1,
          column: 1,
          text: 'Could not find a .tsx, .ts, .jsx, .js, or .vue entry file (e.g. index.tsx, src/main.tsx, or App.tsx).',
        },
      ],
    };
  }

  const bareSpecifiers = new Set<string>([
    'react',
    'react/jsx-runtime',
    'react/jsx-dev-runtime',
    'react-dom',
    'react-dom/client',
  ]);
  const stubbedNodeWarnings = new Set<string>();
  const extraCssChunks: string[] = [];

  const VIRTUAL_WRAPPER_PATH = '__draftline_preview_entry__.tsx';
  const VIRTUAL_INLINE_ENTRY_PATH = '__draftline_inline_html_module__.tsx';
  const nodeStubNamedExports = collectNodeStubNamedExports(fileMap);

  const isVueEntry = /\.vue$/i.test(entryFile.path) || Boolean(pkgDeps.vue);
  if (isVueEntry) {
    bareSpecifiers.add('vue');
  }

  const virtualPlugin: VirtualEsbuildPlugin = {
    name: 'draftline-virtual-fs',
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (args.path === VIRTUAL_WRAPPER_PATH) {
          return { path: VIRTUAL_WRAPPER_PATH, namespace: 'virtual-wrapper' };
        }
        if (args.path === VIRTUAL_INLINE_ENTRY_PATH) {
          return { path: VIRTUAL_INLINE_ENTRY_PATH, namespace: 'virtual-inline-entry' };
        }

        const isRootResolve =
          args.kind === 'entry-point' ||
          !args.importer ||
          args.importer === VIRTUAL_WRAPPER_PATH;
        const importerPath =
          args.importer === VIRTUAL_INLINE_ENTRY_PATH
            ? htmlFile?.path || ''
            : isRootResolve
              ? ''
              : args.importer;

        const trimmedPath = args.path.trim();
        if (
          trimmedPath.startsWith('#') ||
          /^(?:https?:)?\/\//i.test(trimmedPath) ||
          /^(?:data|blob|mailto|tel):/i.test(trimmedPath)
        ) {
          return { path: trimmedPath, external: true };
        }

        const qIdx = trimmedPath.indexOf('?');
        const cleanSpec = qIdx === -1 ? trimmedPath : trimmedPath.slice(0, qIdx);
        const queryStr = qIdx === -1 ? '' : trimmedPath.slice(qIdx + 1);
        const queryParams = queryStr ? new URLSearchParams(queryStr) : null;

        const isCssResource = args.kind === 'import-rule' || args.kind === 'url-token';

        // Try resolving local project file (relative, /, @/, ~/, tsconfig paths, or bare local module)
        const localHit = findVirtualFile(
          fileMap,
          lowerMap,
          suffixMap,
          importerPath,
          trimmedPath,
          aliasConfig,
        );

        const looksExplicitlyLocal =
          cleanSpec.startsWith('.') ||
          cleanSpec.startsWith('/') ||
          cleanSpec.startsWith('@/') ||
          cleanSpec.startsWith('~/') ||
          aliasConfig.aliases.some((rule) =>
            rule.exact ? cleanSpec === rule.prefix : cleanSpec.startsWith(rule.prefix),
          );

        if (localHit) {
          if (args.kind === 'url-token') {
            if (localHit.dataUrl) {
              return { path: localHit.dataUrl, external: true };
            }
            if (/\.svg$/i.test(localHit.path) && localHit.content) {
              return {
                path: `data:image/svg+xml;utf8,${encodeURIComponent(localHit.content).replace(/'/g, '%27')}`,
                external: true,
              };
            }
            if (localHit.isBinary) {
              return { path: `/${localHit.path}`, external: true };
            }
          }
          if (queryParams?.has('raw')) {
            return { path: localHit.path, namespace: 'virtual-raw' };
          }
          if (queryParams?.has('url')) {
            return { path: localHit.path, namespace: 'virtual-url' };
          }
          if (
            /\.svg$/i.test(localHit.path) &&
            (queryParams?.has('react') || queryParams?.has('svgr'))
          ) {
            return { path: localHit.path, namespace: 'virtual-svgr' };
          }
          return { path: localHit.path, namespace: 'virtual' };
        }

        if (looksExplicitlyLocal) {
          if (isCssResource) {
            return { path: trimmedPath, external: true };
          }
          return {
            errors: [
              {
                text: `Cannot resolve "${args.path}" from "${importerPath || entryFile.path}"`,
              },
            ],
          };
        }

        if (isCssResource) {
          if (SAFE_NPM_SPEC_RE.test(cleanSpec)) {
            const rootPkg = getPackageRootName(cleanSpec);
            const ver = pkgDeps[rootPkg];
            const subPath = cleanSpec.slice(rootPkg.length);
            const pinnedPkg = ver ? `${rootPkg}@${ver}` : rootPkg;
            const querySuffix = queryStr ? `?${queryStr}` : '';
            return {
              path: `https://cdn.jsdelivr.net/npm/${pinnedPkg}${subPath}${querySuffix}`,
              external: true,
            };
          }
          return { path: trimmedPath, external: true };
        }

        if (cleanSpec.startsWith('node:') || NODE_BUILTIN_MODULES.has(cleanSpec)) {
          stubbedNodeWarnings.add(
            `Node module "${args.path}" imported in browser preview (${importerPath || entryFile.path}) was stubbed.`,
          );
          return { path: cleanSpec, namespace: 'virtual-node-stub' };
        }

        if (NEXT_SHIM_SPECIFIERS.has(cleanSpec)) {
          return { path: cleanSpec, namespace: 'virtual-next-shim' };
        }

        if (cleanSpec === 'react-router-dom' || cleanSpec === 'react-router') {
          bareSpecifiers.add(cleanSpec);
          return { path: cleanSpec, namespace: 'virtual-rrdom-proxy' };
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

        if (
          /\.(css|scss|less)$/i.test(cleanSpec) ||
          /^swiper\/css(?:\/|$)/i.test(cleanSpec) ||
          /^animate\.css$/i.test(cleanSpec)
        ) {
          return { path: cleanSpec, namespace: 'virtual-npm-css' };
        }

        bareSpecifiers.add(cleanSpec);
        return { path: cleanSpec, external: true };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-node-stub' }, (args) => {
        const modKey = args.path.replace(/^node:/i, '');
        const namedSet = new Set(nodeStubNamedExports.get(modKey) || []);
        const runtimeHelpers = `
const noop = () => undefined;
const proxy = new Proxy(noop, {
  get: (_t, prop) => (prop === '__esModule' ? true : prop === 'default' ? proxy : proxy),
  apply: () => ({}),
  construct: () => ({}),
});
const __toBufLike = (bytes) => ({
  byteLength: bytes.length,
  length: bytes.length,
  toString(enc) {
    if (enc === 'hex') {
      let out = '';
      for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
      return out;
    }
    if (enc === 'base64') {
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      try { return btoa(bin); } catch { return ''; }
    }
    try { return new TextDecoder().decode(bytes); } catch { return ''; }
  },
  slice: (a, b) => __toBufLike(bytes.slice(a, b)),
});
const __builtins = {};
if (${JSON.stringify(modKey)} === 'crypto') {
  __builtins.randomBytes = (size) => {
    const n = Math.max(0, Number(size) || 0);
    const arr = new Uint8Array(n);
    try {
      if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues) {
        globalThis.crypto.getRandomValues(arr);
      } else {
        for (let i = 0; i < n; i++) arr[i] = Math.floor(Math.random() * 256);
      }
    } catch {}
    return __toBufLike(arr);
  };
  __builtins.randomUUID = () => {
    try {
      if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.randomUUID) {
        return globalThis.crypto.randomUUID();
      }
    } catch {}
    return '00000000-0000-4000-8000-000000000000';
  };
  __builtins.createHash = (_alg) => {
    let data = '';
    const hasher = {
      update(chunk) {
        data += typeof chunk === 'string' ? chunk : String(chunk || '');
        return hasher;
      },
      digest(enc) {
        let h = 2166136261;
        for (let i = 0; i < data.length; i++) {
          h ^= data.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        const bytes = new Uint8Array(32);
        for (let i = 0; i < 32; i++) bytes[i] = ((h >>> ((i % 4) * 8)) + i * 31) & 0xff;
        return enc ? __toBufLike(bytes).toString(enc) : __toBufLike(bytes);
      },
    };
    return hasher;
  };
  __builtins.createHmac = (_alg, _key) => __builtins.createHash(_alg);
  __builtins.timingSafeEqual = (a, b) => String(a) === String(b);
}
if (${JSON.stringify(modKey)} === 'events') {
  __builtins.EventEmitter = class EventEmitter {
    constructor() { this._l = {}; }
    on(e, fn) { (this._l[e] = this._l[e] || []).push(fn); return this; }
    once(e, fn) { const w = (...a) => { this.off(e, w); fn(...a); }; return this.on(e, w); }
    off(e, fn) { if (this._l[e]) this._l[e] = this._l[e].filter((x) => x !== fn); return this; }
    emit(e, ...a) { (this._l[e] || []).forEach((fn) => { try { fn(...a); } catch {} }); return true; }
  };
}
if (${JSON.stringify(modKey)} === 'path' || ${JSON.stringify(modKey)} === 'path/posix' || ${JSON.stringify(modKey)} === 'path/win32') {
  __builtins.sep = '/';
  __builtins.join = (...parts) => parts.filter(Boolean).join('/').replace(/\\/+/g, '/');
  __builtins.resolve = (...parts) => '/' + __builtins.join(...parts).replace(/^\\/+/g, '');
  __builtins.dirname = (p) => { const s = String(p || ''); const idx = s.lastIndexOf('/'); return idx <= 0 ? (idx === 0 ? '/' : '.') : s.slice(0, idx); };
  __builtins.basename = (p, ext) => { const s = String(p || '').split('/').pop() || ''; return ext && s.endsWith(ext) ? s.slice(0, -ext.length) : s; };
  __builtins.extname = (p) => { const b = __builtins.basename(p); const idx = b.lastIndexOf('.'); return idx > 0 ? b.slice(idx) : ''; };
}
`;
        const namedLines = Array.from(namedSet)
          .filter((id) => id !== 'default' && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(id))
          .map((id) => `export const ${id} = ${id} in __builtins ? __builtins.${id} : proxy;`)
          .join('\n');
        return {
          contents: `${runtimeHelpers}\n${namedLines}\nexport default proxy;\n`,
          loader: 'js',
        };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-next-shim' }, (args) => {
        if (args.path === 'next/link') {
          return {
            contents: `
import React from 'react';
export default function Link({ href, children, onClick, ...rest }) {
  const safeHref = typeof href === 'string' ? href : (href && href.pathname) || '#';
  return React.createElement('a', {
    href: safeHref,
    onClick: function(e) {
      if (onClick) onClick(e);
      if (!e.defaultPrevented && window.__draftlineNavigate && safeHref && safeHref.charAt(0) === '/') {
        e.preventDefault();
        window.__draftlineNavigate(safeHref);
      }
    },
    ...rest,
  }, children);
}
`,
            loader: 'js',
          };
        }
        if (args.path === 'next/image') {
          return {
            contents: `
import React from 'react';
export default function Image({ src, alt = '', width, height, fill, priority, quality, placeholder, blurDataURL, loader, unoptimized, style, ...rest }) {
  const resolvedSrc = typeof src === 'string' ? src : (src && src.src) || '';
  const mergedStyle = fill
    ? { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', ...(style || {}) }
    : style;
  return React.createElement('img', { src: resolvedSrc, alt, width, height, style: mergedStyle, ...rest });
}
`,
            loader: 'js',
          };
        }
        if (args.path === 'next/navigation' || args.path === 'next/router') {
          return {
            contents: `
export function useRouter() {
  return {
    push: function(url) { if (window.__draftlineNavigate) window.__draftlineNavigate(url); },
    replace: function(url) { if (window.__draftlineNavigate) window.__draftlineNavigate(url); },
    back: function() { try { window.history.back(); } catch {} },
    forward: function() { try { window.history.forward(); } catch {} },
    refresh: function() {},
    prefetch: async function() {},
    pathname: '/',
    asPath: '/',
    query: {},
  };
}
export function usePathname() {
  try {
    var p = window.location.pathname || '/';
    return p === 'srcdoc' || p === '/srcdoc' ? '/' : p;
  } catch { return '/'; }
}
export function useSearchParams() {
  try { return new URLSearchParams(window.location.search || ''); } catch { return new URLSearchParams(); }
}
export function useParams() { return {}; }
export function redirect(url) { if (window.__draftlineNavigate) window.__draftlineNavigate(url); }
export function notFound() { return null; }
export default useRouter;
`,
            loader: 'js',
          };
        }
        if (args.path === 'next/headers') {
          return {
            contents: `
export async function cookies() {
  const store = new Map();
  return {
    get: (k) => store.get(k),
    getAll: () => [],
    has: (k) => store.has(k),
    set: (k, v) => { store.set(k, { name: k, value: String(v || '') }); },
    delete: (k) => { store.delete(k); },
  };
}
export async function headers() {
  return new Headers();
}
export async function draftMode() {
  return { isEnabled: false, enable() {}, disable() {} };
}
export default { cookies, headers, draftMode };
`,
            loader: 'js',
          };
        }
        if (args.path === 'next/server') {
          return {
            contents: `
export class NextRequest extends Request {}
export class NextResponse extends Response {
  static json(body, init) {
    return new Response(JSON.stringify(body), {
      ...(init || {}),
      headers: { 'content-type': 'application/json', ...((init && init.headers) || {}) },
    });
  }
  static redirect(url, status) {
    return new Response(null, { status: typeof status === 'number' ? status : 307, headers: { location: String(url) } });
  }
  static next() { return new Response(null, { status: 200 }); }
}
export function userAgent() { return { isBot: false, browser: {}, device: {}, os: {} }; }
export function after(fn) { try { if (typeof fn === 'function') Promise.resolve().then(fn); } catch {} }
export default { NextRequest, NextResponse, userAgent, after };
`,
            loader: 'js',
          };
        }
        if (args.path === 'next/cache') {
          return {
            contents: `
export function revalidatePath() {}
export function revalidateTag() {}
export function unstable_cache(fn) { return fn; }
export function unstable_noStore() {}
export function cacheLife() {}
export function cacheTag() {}
export default {};
`,
            loader: 'js',
          };
        }
        if (args.path === 'server-only' || args.path === 'client-only') {
          return { contents: 'export default {};', loader: 'js' };
        }
        if (args.path === 'next/head') {
          return {
            contents: `
import React from 'react';
export default function Head({ children }) { return null; }
`,
            loader: 'js',
          };
        }
        if (args.path === 'next/script') {
          return {
            contents: `
import React from 'react';
export default function Script() { return null; }
`,
            loader: 'js',
          };
        }
        if (args.path === 'next/dynamic') {
          return {
            contents: `
import React from 'react';
export default function dynamic(loader) {
  return React.lazy(loader);
}
`,
            loader: 'js',
          };
        }
        // next/font/google or next/font/local
        return {
          contents: `
const fontProxy = new Proxy({}, {
  get: function(_t, prop) {
    if (prop === '__esModule') return true;
    return function() {
      return { className: '', style: { fontFamily: String(prop).replace(/_/g, ' ') + ', system-ui, sans-serif' }, variable: '--font-next' };
    };
  },
});
export default fontProxy;
export const Inter = fontProxy.Inter;
export const Plus_Jakarta_Sans = fontProxy.Plus_Jakarta_Sans;
export const DM_Sans = fontProxy.DM_Sans;
export const JetBrains_Mono = fontProxy.JetBrains_Mono;
export const Orbitron = fontProxy.Orbitron;
`,
          loader: 'js',
        };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-rrdom-proxy' }, (args) => {
        const rootPkg = args.path;
        const ver = pkgDeps[rootPkg];
        const pinnedPkg = ver ? `${rootPkg}@${ver}` : rootPkg;
        const cdnUrl = `https://esm.sh/${pinnedPkg}?deps=react@${reactVer},react-dom@${reactDomVer}`;
        // Transparently swap BrowserRouter -> MemoryRouter when running inside sandboxed srcdoc or /local-preview/:token/
        const contents = `
import React from 'react';
import * as OriginalRouterMod from ${JSON.stringify(cdnUrl)};
export * from ${JSON.stringify(cdnUrl)};
export function BrowserRouter(props) {
  var isSandboxedFrame = false;
  try {
    var href = window.location.href || '';
    var path = window.location.pathname || '';
    isSandboxedFrame =
      href === 'about:srcdoc' ||
      href.indexOf('about:') === 0 ||
      path === 'srcdoc' ||
      path === '/srcdoc' ||
      path.indexOf('/local-preview/') === 0;
  } catch {}
  if (isSandboxedFrame && OriginalRouterMod.MemoryRouter) {
    return React.createElement(OriginalRouterMod.MemoryRouter, {
      initialEntries: ['/'],
      children: props.children,
    });
  }
  return React.createElement(OriginalRouterMod.BrowserRouter, props);
}
`;
        return { contents, loader: 'js' };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-npm-url' }, (args) => {
        const rootPkg = getPackageRootName(args.path);
        const ver = pkgDeps[rootPkg];
        const subPath = args.path.slice(rootPkg.length);
        const pinnedPkg = ver ? `${rootPkg}@${ver}` : rootPkg;
        const cdnUrl = `https://cdn.jsdelivr.net/npm/${pinnedPkg}${subPath}`;
        const isEsmWorkerScript = /\.mjs$/i.test(args.path);
        if (isEsmWorkerScript) {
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

      build.onLoad({ filter: /.*/, namespace: 'virtual-npm-css' }, (args) => {
        const rootPkg = getPackageRootName(args.path);
        const ver = pkgDeps[rootPkg];
        let subPath = args.path.slice(rootPkg.length);
        const pinnedPkg = ver ? `${rootPkg}@${ver}` : rootPkg;
        if (rootPkg === 'swiper' && /^\/css$/i.test(subPath)) {
          subPath = '/swiper-bundle.min.css';
        } else if (rootPkg === 'swiper' && /^\/css\/([a-z0-9-]+)$/i.test(subPath)) {
          const mod = subPath.slice('/css/'.length);
          subPath = `/modules/${mod}.min.css`;
        } else if (!subPath && !/\.(css|scss|less)$/i.test(rootPkg)) {
          subPath = '';
        }
        const cdnUrl = `https://cdn.jsdelivr.net/npm/${pinnedPkg}${subPath}`;
        const contents = `
if (typeof document !== 'undefined') {
  const href = ${JSON.stringify(cdnUrl)};
  if (!document.querySelector('link[rel="stylesheet"][href="' + href + '"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
  }
}
export default {};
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
        if (file.isBinary) {
          return { contents: `export default ${JSON.stringify(`/${file.path}`)};`, loader: 'js' };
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

      build.onLoad({ filter: /.*/, namespace: 'virtual-svgr' }, (args) => {
        const file = fileMap.get(args.path);
        if (!file) {
          return { errors: [{ text: `Virtual file not found: ${args.path}` }] };
        }
        const contents = `
import React from 'react';
const svgMarkup = ${JSON.stringify(file.content)};
export function ReactComponent(props) {
  return React.createElement('span', {
    ...props,
    style: { display: 'inline-flex', alignItems: 'center', lineHeight: 0, ...(props && props.style) },
    dangerouslySetInnerHTML: { __html: svgMarkup },
  });
}
export default ReactComponent;
`;
        return { contents, loader: 'js' };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-inline-entry' }, () => {
        return {
          contents: inlineHtmlModuleCode || '',
          loader: 'tsx',
        };
      });

      build.onLoad({ filter: /.*/, namespace: 'virtual-wrapper' }, () => {
        if (extraEntryFiles.length > 0 || (inlineHtmlModuleCode && entryFile.path !== htmlFile?.path)) {
          const allEntries = [entryFile, ...extraEntryFiles];
          const importLines = allEntries.map((f) => `import ${JSON.stringify(`./${f.path}`)};`);
          if (inlineHtmlModuleCode) {
            importLines.push(`import ${JSON.stringify(VIRTUAL_INLINE_ENTRY_PATH)};`);
          }
          return { contents: importLines.join('\n'), loader: 'tsx' };
        }
        const importTarget = `./${entryFile.path}`;
        const isVueTarget = /\.vue$/i.test(entryFile.path);
        if (isVueTarget) {
          const code = `
import { createApp } from 'vue';
import * as EntryMod from ${JSON.stringify(importTarget)};
const RootComp = EntryMod.default || EntryMod;
const mountNode = document.getElementById('app') || document.getElementById('root') || document.body.appendChild(document.createElement('div'));
if (RootComp && mountNode) {
  createApp(RootComp).mount(mountNode);
}
`;
          return { contents: code, loader: 'js' };
        }
        const code = `
import React from 'react';
import * as ReactDOMClient from 'react-dom/client';
import * as ReactDOMLegacy from 'react-dom';
import * as EntryMod from ${JSON.stringify(importTarget)};

class PreviewErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error: error || new Error('Runtime render error') };
  }
  render() {
    if (this.state.error) {
      var msg = this.state.error && (this.state.error.message || String(this.state.error));
      return React.createElement('div', {
        style: {
          margin: '32px auto',
          maxWidth: '620px',
          padding: '20px',
          borderRadius: '10px',
          border: '1px solid #fecaca',
          background: '#fef2f2',
          color: '#7f1d1d',
          fontFamily: 'ui-sans-serif, system-ui, sans-serif',
          fontSize: '13px',
          lineHeight: 1.5,
        }
      }, [
        React.createElement('div', { key: 't', style: { fontWeight: 700, marginBottom: '6px' } }, 'Preview Runtime Error'),
        React.createElement('pre', { key: 'm', style: { margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, monospace', fontSize: '12px' } }, msg)
      ]);
    }
    return this.props.children;
  }
}

const findExportedComponent = (mod) => {
  if (!mod) return null;
  if (typeof mod.default === 'function') return mod.default;
  if (typeof mod.App === 'function') return mod.App;
  if (typeof mod.Page === 'function') return mod.Page;
  if (typeof mod.Home === 'function') return mod.Home;
  const keys = Object.keys(mod);
  for (let i = 0; i < keys.length; i++) {
    const val = mod[keys[i]];
    if (typeof val === 'function' && /^[A-Z]/.test(keys[i])) {
      return val;
    }
  }
  return mod.default || null;
};

const RootComponent = findExportedComponent(EntryMod);
const mountNode = document.getElementById('root') || document.getElementById('app') || document.body.appendChild(document.createElement('div'));
if (RootComponent && mountNode && !mountNode.hasChildNodes()) {
  const el = React.createElement(PreviewErrorBoundary, null, React.createElement(RootComponent));
  if (typeof ReactDOMClient.createRoot === 'function') {
    ReactDOMClient.createRoot(mountNode).render(el);
  } else if (typeof ReactDOMLegacy.render === 'function') {
    ReactDOMLegacy.render(el, mountNode);
  }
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
          const exported = file.dataUrl || `/${file.path}`;
          return {
            contents: `export default ${JSON.stringify(exported)};`,
            loader: 'js',
          };
        }
        if (lower.endsWith('.svg')) {
          const uri = file.dataUrl
            ? file.dataUrl
            : `data:image/svg+xml;utf8,${encodeURIComponent(file.content).replace(/'/g, '%27')}`;
          const contents = `
import React from 'react';
const svgUri = ${JSON.stringify(uri)};
const svgMarkup = ${JSON.stringify(file.content || '')};
export function ReactComponent(props) {
  if (!svgMarkup) return React.createElement('img', { src: svgUri, alt: '', ...props });
  return React.createElement('span', {
    ...props,
    style: { display: 'inline-flex', alignItems: 'center', lineHeight: 0, ...(props && props.style) },
    dangerouslySetInnerHTML: { __html: svgMarkup },
  });
}
export default svgUri;
`;
          return {
            contents,
            loader: 'js',
          };
        }
        if (/\.module\.(css|scss|sass|less)$/i.test(lower)) {
          loadedCssPaths.add(lower);
          const modRes = transformCssModule(file.path, file.content);
          if (modRes.detectedTailwind) usesTailwind = true;
          if (modRes.css.trim()) {
            extraCssChunks.push(modRes.css);
          }
          const namedExports = Object.entries(modRes.exportsObj)
            .filter(([k]) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k))
            .map(([k, v]) => `export const ${k} = ${JSON.stringify(v)};`)
            .join('\n');
          return {
            contents: `const styles = ${JSON.stringify(modRes.exportsObj)};\n${namedExports}\nexport default styles;\n`,
            loader: 'js',
          };
        }
        if (lower.endsWith('.css') || lower.endsWith('.scss') || lower.endsWith('.less')) {
          loadedCssPaths.add(lower);
          const sanitized = sanitizeCssForEsbuild(file.content);
          if (sanitized.detectedTailwind) usesTailwind = true;
          return {
            contents: sanitized.css,
            loader: 'css',
          };
        }
        if (lower.endsWith('.vue')) {
          bareSpecifiers.add('vue');
          const compiled = compileVueSfcToModule(file.path, file.content);
          for (const cssBody of compiled.cssChunks) {
            const sanitized = sanitizeCssForEsbuild(cssBody);
            if (sanitized.detectedTailwind) usesTailwind = true;
            if (sanitized.css.trim()) extraCssChunks.push(sanitized.css);
          }
          return { contents: compiled.code, loader: 'ts' };
        }
        if (lower.endsWith('.json') || lower.endsWith('.gltf')) {
          return { contents: file.content, loader: 'json' };
        }
        if (lower.endsWith('.jsonc')) {
          return {
            contents: stripJsonCommentsAndTrailingCommas(file.content),
            loader: 'json',
          };
        }
        if (lower.endsWith('.tsx')) {
          return { contents: file.content, loader: 'tsx' };
        }
        if (lower.endsWith('.ts') || lower.endsWith('.mts') || lower.endsWith('.cts')) {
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
    const hasExternalHtmlScripts = entryFile.path !== htmlFile?.path || extraEntryFiles.length > 0;
    const esbuildEntry =
      inlineHtmlModuleCode && !hasExternalHtmlScripts
        ? VIRTUAL_INLINE_ENTRY_PATH
        : wrapAsAppDefault || extraEntryFiles.length > 0 || (inlineHtmlModuleCode && hasExternalHtmlScripts)
          ? VIRTUAL_WRAPPER_PATH
          : `./${entryFile.path}`;

    const mergedImportMetaEnv = {
      DEV: true,
      PROD: false,
      MODE: 'development',
      BASE_URL: '/',
      SSR: false,
      ...envVars,
    };
    const mergedProcessEnv = {
      NODE_ENV: 'development',
      ...envVars,
    };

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
        'process.env': JSON.stringify(mergedProcessEnv),
        'import.meta.env': JSON.stringify(mergedImportMetaEnv),
      },
      plugins: [virtualPlugin],
      logLevel: 'silent',
    });

    const jsOutput = result.outputFiles.find((f) => f.path.endsWith('.js'));
    const cssOutputs = result.outputFiles.filter((f) => f.path.endsWith('.css'));

    let combinedCss = collectHtmlAndFallbackCss(
      [...cssOutputs.map((f) => f.text), ...extraCssChunks].filter(Boolean).join('\n'),
    );

    const importMap: Record<string, string> = buildBaseImportMap();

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
      if (spec === 'vue') {
        const vueVer = pkgDeps.vue || '3';
        importMap.vue = `https://esm.sh/vue@${vueVer}/dist/vue.esm-bundler.js`;
        importMap['vue/'] = `https://esm.sh/vue@${vueVer}/`;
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
      tailwindDarkMode,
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
