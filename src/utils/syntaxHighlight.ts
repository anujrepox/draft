export type CodeLanguage =
  | 'html'
  | 'xml'
  | 'css'
  | 'javascript'
  | 'typescript'
  | 'json'
  | 'svg'
  | 'python'
  | 'c'
  | 'cpp'
  | 'java'
  | 'markdown'
  | 'yaml'
  | 'sql'
  | 'shell'
  | 'text';

export type TokenType =
  | 'plain'
  | 'comment'
  | 'tag'
  | 'bracket'
  | 'attr'
  | 'string'
  | 'keyword'
  | 'property'
  | 'selector'
  | 'number'
  | 'function'
  | 'operator';

export interface SyntaxToken {
  type: TokenType;
  value: string;
}

export const LANGUAGE_LABELS: Record<CodeLanguage, string> = {
  html: 'HTML',
  xml: 'XML',
  css: 'CSS',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  json: 'JSON',
  svg: 'SVG',
  python: 'Python',
  c: 'C',
  cpp: 'C++',
  java: 'Java',
  markdown: 'Markdown',
  yaml: 'YAML / Config',
  sql: 'SQL',
  shell: 'Shell',
  text: 'Plain Text',
};

export function formatLanguageLabel(lang: CodeLanguage): string {
  return LANGUAGE_LABELS[lang];
}

export function languageFromFilePath(filePath: string): {
  language: CodeLanguage;
  hasKnownExtension: boolean;
} {
  const base = filePath.split('/').pop()?.trim().toLowerCase() || '';
  if (!base) {
    return { language: 'text', hasKnownExtension: false };
  }

  // Known extensionless config / dotfiles
  if (
    base.startsWith('.env') ||
    base === '.gitignore' ||
    base === '.htaccess' ||
    base === '.npmrc' ||
    base === '.editorconfig' ||
    base === '_headers' ||
    base === '_redirects'
  ) {
    return { language: 'yaml', hasKnownExtension: true };
  }
  if (base === 'dockerfile' || base === 'makefile') {
    return { language: 'shell', hasKnownExtension: true };
  }

  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0 && !base.includes('.')) {
    return { language: 'text', hasKnownExtension: false };
  }

  const ext = base.slice(dotIdx + 1);
  switch (ext) {
    case 'html':
    case 'htm':
    case 'ejs':
    case 'hbs':
    case 'astro':
      return { language: 'html', hasKnownExtension: true };
    case 'xml':
    case 'rss':
    case 'xhtml':
    case 'plist':
      return { language: 'xml', hasKnownExtension: true };
    case 'svg':
      return { language: 'svg', hasKnownExtension: true };
    case 'css':
    case 'scss':
    case 'sass':
    case 'less':
      return { language: 'css', hasKnownExtension: true };
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return { language: 'javascript', hasKnownExtension: true };
    case 'ts':
    case 'tsx':
    case 'mts':
    case 'cts':
      return { language: 'typescript', hasKnownExtension: true };
    case 'json':
    case 'jsonc':
    case 'webmanifest':
    case 'map':
      return { language: 'json', hasKnownExtension: true };
    case 'py':
    case 'pyw':
    case 'pyi':
      return { language: 'python', hasKnownExtension: true };
    case 'c':
    case 'h':
      return { language: 'c', hasKnownExtension: true };
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
    case 'hh':
    case 'hxx':
      return { language: 'cpp', hasKnownExtension: true };
    case 'java':
      return { language: 'java', hasKnownExtension: true };
    case 'md':
    case 'mdx':
    case 'markdown':
      return { language: 'markdown', hasKnownExtension: true };
    case 'yml':
    case 'yaml':
    case 'toml':
    case 'ini':
    case 'conf':
    case 'env':
      return { language: 'yaml', hasKnownExtension: true };
    case 'sql':
      return { language: 'sql', hasKnownExtension: true };
    case 'sh':
    case 'bash':
    case 'zsh':
      return { language: 'shell', hasKnownExtension: true };
    case 'txt':
    case 'log':
    case 'csv':
      return { language: 'text', hasKnownExtension: true };
    default:
      return { language: 'text', hasKnownExtension: false };
  }
}

export function detectCodeLanguage(
  code: string,
  hint: CodeLanguage = 'html',
  lockToHint = false,
): { language: CodeLanguage; label: string; isAutoDetected: boolean } {
  // When an explicit saved file extension is known (e.g. .tsx, .js, .css, .py, .md, .txt),
  // strictly honor the file's saved language instead of letting markup heuristics override it.
  if (lockToHint) {
    return { language: hint, label: LANGUAGE_LABELS[hint], isAutoDetected: false };
  }

  const sample = code.trim().slice(0, 6000);
  if (!sample) {
    return { language: hint, label: LANGUAGE_LABELS[hint], isAutoDetected: false };
  }

  // 1. Standalone SVG
  if (/^<svg[\s>]/i.test(sample) || (/<svg[\s>]/i.test(sample) && !/<html|<!doctype/i.test(sample))) {
    return { language: 'svg', label: LANGUAGE_LABELS.svg, isAutoDetected: true };
  }

  // 2. HTML document or markup fragments (avoid misclassifying JS/TS or C/C++ files)
  const looksLikeJsOrTs =
    /\b(import|export|interface|type|const|let|var|function)\b/.test(sample) || /=>/.test(sample);
  const looksLikeCLikePreproc = /^\s*#\s*(include|define|ifdef|ifndef|pragma)\b/m.test(sample);

  if (
    !looksLikeJsOrTs &&
    !looksLikeCLikePreproc &&
    (/<!doctype\s+html/i.test(sample) ||
      /<(html|head|body|meta|title|header|main|section|nav|footer|div|span|h[1-6]|p|a|ul|ol|li|button|form|input|script|style|img|link)[\s>/]/i.test(
        sample,
      ) ||
      /<\/[a-zA-Z][\w-]*>/.test(sample))
  ) {
    return { language: 'html', label: LANGUAGE_LABELS.html, isAutoDetected: true };
  }

  // 3. JSON object or array
  if (sample.startsWith('{') || sample.startsWith('[')) {
    try {
      JSON.parse(code.trim());
      return { language: 'json', label: LANGUAGE_LABELS.json, isAutoDetected: true };
    } catch {
      if (
        /^\s*[\[{]\s*"[^"\n]+"\s*:/m.test(sample) &&
        !/\b(function|const|let|var|import|export|=>)\b/.test(sample)
      ) {
        return { language: 'json', label: LANGUAGE_LABELS.json, isAutoDetected: true };
      }
    }
  }

  // 4. Python
  if (
    /^\s*def\s+[a-zA-Z_]\w*\s*\(/m.test(sample) ||
    (/^\s*(from\s+\S+\s+import\s+|import\s+[a-zA-Z_]\w*)/m.test(sample) && /:\s*$/m.test(sample)) ||
    /if\s+__name__\s*==\s*['"]__main__['"]/.test(sample)
  ) {
    return { language: 'python', label: LANGUAGE_LABELS.python, isAutoDetected: true };
  }

  // 5. SQL
  if (/^\s*(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(TABLE|INDEX|VIEW)|ALTER\s+TABLE)\b/im.test(sample)) {
    return { language: 'sql', label: LANGUAGE_LABELS.sql, isAutoDetected: true };
  }

  // 6. Shell script
  if (/^#!\/(?:usr\/bin\/env\s+)?(?:ba)?sh\b/m.test(sample)) {
    return { language: 'shell', label: LANGUAGE_LABELS.shell, isAutoDetected: true };
  }

  // 7. Java, C++, and C (evaluated before CSS/JS/TS so braces, `for`, `while`, `if` do not misclassify)
  const hasJsOnlyMarkers = /\b(function|let|var|export)\b/.test(sample) || /=>/.test(sample);
  const hasJavaMarkers =
    /^\s*package\s+[a-zA-Z_][\w.]*\s*;/m.test(sample) ||
    /^\s*import\s+(?:static\s+)?java(?:x)?\.[\w.*]+\s*;/m.test(sample) ||
    /\bpublic\s+static\s+void\s+main\s*\(\s*String\b/.test(sample) ||
    /\bSystem\.(?:out|err)\.(?:println|print|printf)\s*\(/.test(sample) ||
    /\bpublic\s+(?:class|interface|enum|record)\s+[A-Z_]\w*/.test(sample);

  if (hasJavaMarkers && !hasJsOnlyMarkers) {
    return { language: 'java', label: LANGUAGE_LABELS.java, isAutoDetected: true };
  }

  const hasCppMarkers =
    /#\s*include\s*<(?:iostream|fstream|sstream|vector|string|array|deque|list|map|set|unordered_map|unordered_set|algorithm|memory|utility|tuple|optional|variant|span|thread|mutex|chrono|cmath|cstdio|cstdlib|cstring|cassert|bits\/stdc\+\+\.h)>/.test(
      sample,
    ) ||
    /\bstd::/.test(sample) ||
    /\busing\s+namespace\s+[a-zA-Z_]\w*\s*;/.test(sample) ||
    /\b(?:cout|cerr|clog|cin)\s*(?:<<|>>)/.test(sample) ||
    /\btemplate\s*<\s*(?:typename|class)\b/.test(sample) ||
    /\b(?:nullptr|constexpr|consteval|constinit|noexcept|decltype|static_cast|dynamic_cast|reinterpret_cast|const_cast|override)\b/.test(
      sample,
    ) ||
    /\bclass\s+[A-Z_]\w*\s*(?::\s*(?:public|private|protected)\s+[A-Za-z_]\w*|\{)/.test(sample);

  if (hasCppMarkers && !hasJsOnlyMarkers) {
    return { language: 'cpp', label: LANGUAGE_LABELS.cpp, isAutoDetected: true };
  }

  const hasCMarkers =
    /#\s*include\s*(?:<[a-zA-Z0-9_./]+\.h>|"[^"\n]+\.h")/.test(sample) ||
    /^\s*#\s*(?:define|ifdef|ifndef|pragma)\b/m.test(sample) ||
    /\b(?:printf|fprintf|sprintf|snprintf|scanf|sscanf|malloc|calloc|realloc|free|memcpy|memset|strlen|strcmp)\s*\(/.test(
      sample,
    ) ||
    /\btypedef\s+(?:struct|enum|union)\b/.test(sample) ||
    /\bstruct\s+[a-zA-Z_]\w*\s*\{/.test(sample) ||
    /\b(?:int|void)\s+main\s*\(/.test(sample);

  if (hasCMarkers && !hasJsOnlyMarkers) {
    return { language: 'c', label: LANGUAGE_LABELS.c, isAutoDetected: true };
  }

  // 8. CSS stylesheet rules & custom properties
  const hasCssMarkers =
    /@(media|keyframes|import|font-face|layer|supports|custom-variant)\b/.test(sample) ||
    /:root\s*\{/.test(sample) ||
    /--[a-zA-Z0-9-]+\s*:/.test(sample) ||
    /(?:^|\n|\})\s*(?:[.#*:[a-zA-Z][^{};\n]*)\{[^{}]*:\s*[^;{}\n]+;?/m.test(sample);

  if (hasCssMarkers && !looksLikeJsOrTs) {
    return { language: 'css', label: LANGUAGE_LABELS.css, isAutoDetected: true };
  }

  // 9. TypeScript vs JavaScript
  const hasTsMarkers =
    /\b(interface|enum)\s+[A-Z]\w*/.test(sample) ||
    /\btype\s+[A-Z]\w*\s*=/.test(sample) ||
    /:\s*(string|number|boolean|void|unknown|never|any|React\.\w+)\b/.test(sample);

  if (hasTsMarkers) {
    return { language: 'typescript', label: LANGUAGE_LABELS.typescript, isAutoDetected: true };
  }

  if (
    looksLikeJsOrTs ||
    /\b(addEventListener|querySelector|classList|async|await|try|catch|for|while|if)\b/.test(sample)
  ) {
    return { language: 'javascript', label: LANGUAGE_LABELS.javascript, isAutoDetected: true };
  }

  // 10. Markdown headings / fenced code
  if (/^#{1,6}\s+\S+/m.test(sample) || /^```/m.test(sample)) {
    return { language: 'markdown', label: LANGUAGE_LABELS.markdown, isAutoDetected: true };
  }

  return { language: hint, label: LANGUAGE_LABELS[hint], isAutoDetected: false };
}

const JS_KEYWORDS = new Set([
  'const',
  'let',
  'var',
  'function',
  'return',
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'break',
  'continue',
  'default',
  'import',
  'from',
  'export',
  'as',
  'async',
  'await',
  'try',
  'catch',
  'finally',
  'throw',
  'new',
  'class',
  'extends',
  'super',
  'typeof',
  'instanceof',
  'in',
  'of',
  'delete',
  'void',
  'yield',
  'interface',
  'type',
  'enum',
  'implements',
  'readonly',
  'private',
  'public',
  'protected',
  'declare',
  'satisfies',
  'keyof',
]);

const TS_TYPES = new Set([
  'string',
  'number',
  'boolean',
  'unknown',
  'never',
  'any',
  'object',
  'symbol',
  'bigint',
  'Record',
  'Partial',
  'Required',
  'Readonly',
  'Pick',
  'Omit',
  'React',
]);

const JS_LITERALS = new Set([
  'true',
  'false',
  'null',
  'undefined',
  'NaN',
  'Infinity',
  'this',
  'window',
  'document',
  'console',
  'Math',
  'JSON',
  'Promise',
  'Array',
  'Object',
  'String',
  'Number',
]);

const CSS_KEYWORDS = new Set([
  'important',
  'auto',
  'none',
  'inherit',
  'initial',
  'unset',
  'flex',
  'grid',
  'block',
  'inline',
  'inline-block',
  'inline-flex',
  'relative',
  'absolute',
  'fixed',
  'sticky',
  'hidden',
  'visible',
  'scroll',
  'solid',
  'dashed',
  'dotted',
  'center',
  'space-between',
  'nowrap',
  'wrap',
  'pointer',
  'transparent',
  'currentColor',
  'ease',
  'ease-in-out',
]);

const PYTHON_KEYWORDS = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield',
  'match',
  'case',
]);

const PYTHON_BUILTINS = new Set([
  'self',
  'cls',
  'print',
  'len',
  'range',
  'int',
  'str',
  'float',
  'bool',
  'list',
  'dict',
  'set',
  'tuple',
  'enumerate',
  'zip',
  'map',
  'filter',
  'open',
  'super',
  'isinstance',
  'Exception',
]);

const SQL_KEYWORDS = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'AND',
  'OR',
  'NOT',
  'IN',
  'IS',
  'NULL',
  'AS',
  'ON',
  'JOIN',
  'INNER',
  'LEFT',
  'RIGHT',
  'FULL',
  'OUTER',
  'CROSS',
  'GROUP',
  'BY',
  'HAVING',
  'ORDER',
  'ASC',
  'DESC',
  'LIMIT',
  'OFFSET',
  'DISTINCT',
  'INSERT',
  'INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE',
  'CREATE',
  'ALTER',
  'DROP',
  'TABLE',
  'INDEX',
  'VIEW',
  'PRIMARY',
  'KEY',
  'FOREIGN',
  'REFERENCES',
  'UNIQUE',
  'DEFAULT',
  'CHECK',
  'CONSTRAINT',
  'IF',
  'EXISTS',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'UNION',
  'ALL',
  'LIKE',
  'ILIKE',
  'BETWEEN',
  'RETURNING',
  'TRUE',
  'FALSE',
]);

const SHELL_KEYWORDS = new Set([
  'if',
  'then',
  'elif',
  'else',
  'fi',
  'for',
  'in',
  'do',
  'done',
  'while',
  'until',
  'case',
  'esac',
  'function',
  'return',
  'exit',
  'export',
  'local',
  'readonly',
  'unset',
  'source',
  'echo',
  'printf',
  'cd',
  'ls',
  'mkdir',
  'rm',
  'cp',
  'mv',
  'cat',
  'grep',
  'sed',
  'awk',
  'curl',
  'npm',
  'npx',
  'yarn',
  'pnpm',
  'node',
  'python',
  'git',
  'docker',
  'sudo',
]);

const C_KEYWORDS = new Set([
  'auto',
  'break',
  'case',
  'const',
  'continue',
  'default',
  'do',
  'else',
  'enum',
  'extern',
  'for',
  'goto',
  'if',
  'inline',
  'register',
  'restrict',
  'return',
  'sizeof',
  'static',
  'struct',
  'switch',
  'typedef',
  'union',
  'volatile',
  'while',
  '_Alignas',
  '_Alignof',
  '_Atomic',
  '_Bool',
  '_Complex',
  '_Generic',
  '_Imaginary',
  '_Noreturn',
  '_Static_assert',
  '_Thread_local',
]);

const CPP_KEYWORDS = new Set([
  ...C_KEYWORDS,
  'alignas',
  'alignof',
  'and',
  'and_eq',
  'asm',
  'bitand',
  'bitor',
  'catch',
  'class',
  'compl',
  'concept',
  'consteval',
  'constexpr',
  'constinit',
  'const_cast',
  'co_await',
  'co_return',
  'co_yield',
  'decltype',
  'delete',
  'dynamic_cast',
  'explicit',
  'export',
  'final',
  'friend',
  'mutable',
  'namespace',
  'new',
  'noexcept',
  'not',
  'not_eq',
  'operator',
  'or',
  'or_eq',
  'override',
  'private',
  'protected',
  'public',
  'reinterpret_cast',
  'requires',
  'static_assert',
  'static_cast',
  'template',
  'this',
  'thread_local',
  'throw',
  'try',
  'typeid',
  'typename',
  'using',
  'virtual',
  'xor',
  'xor_eq',
]);

const C_TYPES = new Set([
  'void',
  'char',
  'short',
  'int',
  'long',
  'float',
  'double',
  'signed',
  'unsigned',
  'bool',
  'size_t',
  'ssize_t',
  'ptrdiff_t',
  'intptr_t',
  'uintptr_t',
  'int8_t',
  'int16_t',
  'int32_t',
  'int64_t',
  'uint8_t',
  'uint16_t',
  'uint32_t',
  'uint64_t',
  'FILE',
]);

const CPP_TYPES = new Set([
  ...C_TYPES,
  'wchar_t',
  'char8_t',
  'char16_t',
  'char32_t',
  'nullptr_t',
  'string',
  'string_view',
  'wstring',
  'vector',
  'array',
  'deque',
  'list',
  'map',
  'set',
  'unordered_map',
  'unordered_set',
  'pair',
  'tuple',
  'optional',
  'variant',
  'any',
  'span',
  'unique_ptr',
  'shared_ptr',
  'weak_ptr',
  'function',
  'thread',
  'mutex',
  'std',
]);

const C_LITERALS = new Set([
  'true',
  'false',
  'NULL',
  'nullptr',
  'EOF',
  'EXIT_SUCCESS',
  'EXIT_FAILURE',
  'stdin',
  'stdout',
  'stderr',
  'cin',
  'cout',
  'cerr',
  'clog',
  'endl',
]);

const JAVA_KEYWORDS = new Set([
  'abstract',
  'assert',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'default',
  'do',
  'else',
  'enum',
  'exports',
  'extends',
  'final',
  'finally',
  'for',
  'goto',
  'if',
  'implements',
  'import',
  'instanceof',
  'interface',
  'module',
  'native',
  'new',
  'non-sealed',
  'open',
  'opens',
  'package',
  'permits',
  'private',
  'protected',
  'provides',
  'public',
  'record',
  'requires',
  'return',
  'sealed',
  'static',
  'strictfp',
  'super',
  'switch',
  'synchronized',
  'this',
  'throw',
  'throws',
  'to',
  'transient',
  'transitive',
  'try',
  'uses',
  'var',
  'volatile',
  'while',
  'with',
  'yield',
]);

const JAVA_TYPES = new Set([
  'boolean',
  'byte',
  'char',
  'double',
  'float',
  'int',
  'long',
  'short',
  'void',
  'String',
  'Object',
  'Integer',
  'Long',
  'Double',
  'Float',
  'Boolean',
  'Character',
  'Byte',
  'Short',
  'Void',
  'Number',
  'Class',
  'System',
  'Math',
  'Scanner',
  'StringBuilder',
  'StringBuffer',
  'Arrays',
  'Collections',
  'List',
  'ArrayList',
  'LinkedList',
  'Map',
  'HashMap',
  'TreeMap',
  'Set',
  'HashSet',
  'TreeSet',
  'Queue',
  'Deque',
  'ArrayDeque',
  'Stack',
  'Optional',
  'Stream',
  'Exception',
  'RuntimeException',
  'IOException',
  'Thread',
  'Runnable',
  'Override',
]);

const JAVA_LITERALS = new Set(['true', 'false', 'null']);

function pushToken(tokens: SyntaxToken[], type: TokenType, value: string) {
  if (!value) return;
  const prev = tokens[tokens.length - 1];
  if (prev && prev.type === type) {
    prev.value += value;
  } else {
    tokens.push({ type, value });
  }
}

export function tokenizeJs(code: string, isTypeScript = false): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i];

    // Whitespace
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < len && /\s/.test(code[j])) j++;
      pushToken(tokens, 'plain', code.slice(i, j));
      i = j;
      continue;
    }

    // Single-line comment
    if (ch === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i + 2);
      const end = nl === -1 ? len : nl;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // Multi-line comment
    if (ch === '/' && code[i + 1] === '*') {
      const close = code.indexOf('*/', i + 2);
      const end = close === -1 ? len : close + 2;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // JSX tag recognition (e.g. <div>, <Component prop="x">, </div>)
    if (
      ch === '<' &&
      (code[i + 1] === '/' || /[a-zA-Z]/.test(code[i + 1] || '')) &&
      !/[a-zA-Z0-9_$)]/.test(code[i - 1] || '')
    ) {
      const isClosing = code[i + 1] === '/';
      let nameStart = i + (isClosing ? 2 : 1);
      let nameEnd = nameStart;
      while (nameEnd < len && /[a-zA-Z0-9_.-]/.test(code[nameEnd])) nameEnd++;
      const tagName = code.slice(nameStart, nameEnd);
      const afterName = code[nameEnd] || '';
      if (tagName && /[\s/>]/.test(afterName)) {
        pushToken(tokens, 'bracket', isClosing ? '</' : '<');
        pushToken(tokens, 'tag', tagName);
        i = nameEnd;
        continue;
      }
    }

    if (ch === '/' && code[i + 1] === '>') {
      pushToken(tokens, 'bracket', '/>');
      i += 2;
      continue;
    }

    // Strings & template literals
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === quote) {
          j++;
          break;
        }
        if (quote !== '`' && code[j] === '\n') {
          break;
        }
        j++;
      }
      pushToken(tokens, 'string', code.slice(i, j));
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[0-9a-fA-FxXoObB_.]/.test(code[j])) j++;
      pushToken(tokens, 'number', code.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers / keywords / TS types / function calls
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_$]/.test(code[j])) j++;
      const word = code.slice(i, j);
      const prevChar = i > 0 ? code[i - 1] : '';
      let lookahead = j;
      while (lookahead < len && code[lookahead] === ' ') lookahead++;
      const nextChar = lookahead < len ? code[lookahead] : '';

      if (JS_KEYWORDS.has(word)) {
        pushToken(tokens, 'keyword', word);
      } else if (isTypeScript && TS_TYPES.has(word)) {
        pushToken(tokens, 'tag', word);
      } else if (JS_LITERALS.has(word)) {
        pushToken(tokens, 'number', word);
      } else if (nextChar === '(') {
        pushToken(tokens, 'function', word);
      } else if (prevChar === '.') {
        pushToken(tokens, 'property', word);
      } else if (nextChar === '=' && code[lookahead + 1] !== '=') {
        pushToken(tokens, 'attr', word);
      } else {
        pushToken(tokens, 'plain', word);
      }
      i = j;
      continue;
    }

    // Brackets
    if ('{}()[]'.includes(ch)) {
      pushToken(tokens, 'bracket', ch);
      i++;
      continue;
    }

    // Operators / punctuation
    if ('=<>!+-*/%&|^~?:;,.'.includes(ch)) {
      let j = i + 1;
      while (j < len && '=<>!&|+-*/?:'.includes(code[j])) j++;
      pushToken(tokens, 'operator', code.slice(i, j));
      i = j;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i++;
  }

  return tokens;
}

export function tokenizeJson(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i];

    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < len && /\s/.test(code[j])) j++;
      pushToken(tokens, 'plain', code.slice(i, j));
      i = j;
      continue;
    }

    if (ch === '"') {
      let j = i + 1;
      while (j < len) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === '"' || code[j] === '\n') {
          if (code[j] === '"') j++;
          break;
        }
        j++;
      }
      let k = j;
      while (k < len && (code[k] === ' ' || code[k] === '\t')) k++;
      pushToken(tokens, code[k] === ':' ? 'attr' : 'string', code.slice(i, j));
      i = j;
      continue;
    }

    if (ch === '-' || /[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[0-9eE.+_-]/.test(code[j])) j++;
      pushToken(tokens, 'number', code.slice(i, j));
      i = j;
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z]/.test(code[j])) j++;
      const word = code.slice(i, j);
      pushToken(tokens, word === 'true' || word === 'false' || word === 'null' ? 'keyword' : 'plain', word);
      i = j;
      continue;
    }

    if ('{}[]'.includes(ch)) {
      pushToken(tokens, 'bracket', ch);
      i++;
      continue;
    }

    if (ch === ':' || ch === ',') {
      pushToken(tokens, 'operator', ch);
      i++;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i++;
  }

  return tokens;
}

export function tokenizeCss(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = code.length;
  let braceDepth = 0;

  while (i < len) {
    const ch = code[i];

    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < len && /\s/.test(code[j])) j++;
      pushToken(tokens, 'plain', code.slice(i, j));
      i = j;
      continue;
    }

    // Comment /* ... */
    if (ch === '/' && code[i + 1] === '*') {
      const close = code.indexOf('*/', i + 2);
      const end = close === -1 ? len : close + 2;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // SCSS/Less single-line comment // ...
    if (ch === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i + 2);
      const end = nl === -1 ? len : nl;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // String
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === quote || code[j] === '\n') {
          if (code[j] === quote) j++;
          break;
        }
        j++;
      }
      pushToken(tokens, 'string', code.slice(i, j));
      i = j;
      continue;
    }

    if (ch === '{') {
      braceDepth++;
      pushToken(tokens, 'bracket', ch);
      i++;
      continue;
    }

    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      pushToken(tokens, 'bracket', ch);
      i++;
      continue;
    }

    // @at-rules
    if (ch === '@') {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_-]/.test(code[j])) j++;
      pushToken(tokens, 'keyword', code.slice(i, j));
      i = j;
      continue;
    }

    // Inside declaration block
    if (braceDepth > 0) {
      // Hex color
      if (ch === '#' && /[0-9a-fA-F]/.test(code[i + 1] || '')) {
        let j = i + 1;
        while (j < len && /[0-9a-fA-F]/.test(code[j])) j++;
        pushToken(tokens, 'number', code.slice(i, j));
        i = j;
        continue;
      }

      // Numbers with optional CSS units (px, rem, em, %, vh, vw, s, ms, deg)
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] || ''))) {
        let j = i + 1;
        while (j < len && /[0-9.a-zA-Z%]/.test(code[j])) j++;
        pushToken(tokens, 'number', code.slice(i, j));
        i = j;
        continue;
      }

      if (/[a-zA-Z_-]/.test(ch)) {
        let j = i + 1;
        while (j < len && /[a-zA-Z0-9_-]/.test(code[j])) j++;
        const word = code.slice(i, j);
        let k = j;
        while (k < len && code[k] === ' ') k++;
        if (code[k] === ':') {
          pushToken(tokens, 'property', word);
        } else if (code[k] === '(') {
          pushToken(tokens, 'function', word);
        } else if (CSS_KEYWORDS.has(word)) {
          pushToken(tokens, 'keyword', word);
        } else {
          pushToken(tokens, 'plain', word);
        }
        i = j;
        continue;
      }

      if ('()[]'.includes(ch)) {
        pushToken(tokens, 'bracket', ch);
        i++;
        continue;
      }

      if (':;,!'.includes(ch)) {
        pushToken(tokens, 'operator', ch);
        i++;
        continue;
      }

      pushToken(tokens, 'plain', ch);
      i++;
      continue;
    }

    // Outside block: selectors
    if (ch === ',' || ch === '>') {
      pushToken(tokens, 'operator', ch);
      i++;
      continue;
    }

    let j = i + 1;
    while (j < len && !/[\s{}/"'@,>]/.test(code[j])) j++;
    pushToken(tokens, 'selector', code.slice(i, j));
    i = j;
  }

  return tokens;
}

export function tokenizeHtml(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = code.length;

  while (i < len) {
    // HTML comment <!-- ... -->
    if (code.startsWith('<!--', i)) {
      const close = code.indexOf('-->', i + 4);
      const end = close === -1 ? len : close + 3;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // Doctype / XML declaration <!doctype ...> or <?xml ...?>
    if (/^<!doctype\b/i.test(code.slice(i, i + 12)) || code.startsWith('<?', i)) {
      const isXmlPi = code.startsWith('<?', i);
      const close = code.indexOf(isXmlPi ? '?>' : '>', i + 2);
      if (close !== -1) {
        pushToken(tokens, 'bracket', isXmlPi ? '<?' : '<!');
        pushToken(tokens, 'keyword', code.slice(i + 2, close));
        pushToken(tokens, 'bracket', isXmlPi ? '?>' : '>');
        i = close + (isXmlPi ? 2 : 1);
        continue;
      }
    }

    // Tag <...>
    if (code[i] === '<' && (code[i + 1] === '/' || /[a-zA-Z!?]/.test(code[i + 1] || ''))) {
      const isClosing = code[i + 1] === '/';
      pushToken(tokens, 'bracket', isClosing ? '</' : '<');
      i += isClosing ? 2 : 1;

      // Tag name
      let nameEnd = i;
      while (nameEnd < len && /[a-zA-Z0-9:-]/.test(code[nameEnd])) nameEnd++;
      const tagName = code.slice(i, nameEnd);
      pushToken(tokens, 'tag', tagName);
      i = nameEnd;

      // Attributes until > or />
      while (i < len) {
        const ch = code[i];
        if (/\s/.test(ch)) {
          let j = i + 1;
          while (j < len && /\s/.test(code[j])) j++;
          pushToken(tokens, 'plain', code.slice(i, j));
          i = j;
          continue;
        }
        if (code.startsWith('/>', i)) {
          pushToken(tokens, 'bracket', '/>');
          i += 2;
          break;
        }
        if (ch === '>') {
          pushToken(tokens, 'bracket', '>');
          i += 1;
          break;
        }
        if (ch === '=') {
          pushToken(tokens, 'operator', '=');
          i++;
          continue;
        }
        if (ch === '"' || ch === "'") {
          const quote = ch;
          let j = i + 1;
          while (j < len) {
            if (code[j] === quote) {
              j++;
              break;
            }
            j++;
          }
          pushToken(tokens, 'string', code.slice(i, j));
          i = j;
          continue;
        }
        if (/[a-zA-Z0-9_:-]/.test(ch)) {
          let j = i + 1;
          while (j < len && /[a-zA-Z0-9_:-]/.test(code[j])) j++;
          pushToken(tokens, 'attr', code.slice(i, j));
          i = j;
          continue;
        }
        pushToken(tokens, 'plain', ch);
        i++;
      }

      // Highlight inline <style> and <script> contents cleanly
      const lowerTag = tagName.toLowerCase();
      if (!isClosing && (lowerTag === 'style' || lowerTag === 'script')) {
        const closeTagMatch = new RegExp(`</${lowerTag}\\s*>`, 'i').exec(code.slice(i));
        if (closeTagMatch) {
          const innerEnd = i + closeTagMatch.index;
          const innerCode = code.slice(i, innerEnd);
          const innerTokens = lowerTag === 'style' ? tokenizeCss(innerCode) : tokenizeJs(innerCode);
          for (const t of innerTokens) {
            pushToken(tokens, t.type, t.value);
          }
          i = innerEnd;
        }
      }
      continue;
    }

    // HTML entity (&amp;, &nbsp;, etc.)
    if (code[i] === '&') {
      const semi = code.indexOf(';', i + 1);
      if (semi !== -1 && semi - i <= 10 && /^&[#a-zA-Z0-9]+;$/.test(code.slice(i, semi + 1))) {
        pushToken(tokens, 'number', code.slice(i, semi + 1));
        i = semi + 1;
        continue;
      }
    }

    // Plain text up to next < or &
    let j = i + 1;
    while (j < len && code[j] !== '<' && code[j] !== '&') j++;
    pushToken(tokens, 'plain', code.slice(i, j));
    i = j;
  }

  return tokens;
}

export function tokenizePython(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i];

    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < len && /\s/.test(code[j])) j++;
      pushToken(tokens, 'plain', code.slice(i, j));
      i = j;
      continue;
    }

    // Comment # ...
    if (ch === '#') {
      const nl = code.indexOf('\n', i + 1);
      const end = nl === -1 ? len : nl;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // Decorator @...
    if (ch === '@' && (i === 0 || code[i - 1] === '\n' || /\s/.test(code[i - 1]))) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_.]/.test(code[j])) j++;
      pushToken(tokens, 'attr', code.slice(i, j));
      i = j;
      continue;
    }

    // Triple-quoted docstrings or regular strings (including f/r/b prefix)
    if (
      (ch === '"' || ch === "'") ||
      (/[fFrRbBuU]/.test(ch) && (code[i + 1] === '"' || code[i + 1] === "'"))
    ) {
      const prefixOffset = ch === '"' || ch === "'" ? 0 : 1;
      const quote = code[i + prefixOffset];
      const isTriple = code.slice(i + prefixOffset, i + prefixOffset + 3) === quote.repeat(3);
      let j = i + prefixOffset + (isTriple ? 3 : 1);
      while (j < len) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (isTriple) {
          if (code.slice(j, j + 3) === quote.repeat(3)) {
            j += 3;
            break;
          }
        } else {
          if (code[j] === quote || code[j] === '\n') {
            if (code[j] === quote) j++;
            break;
          }
        }
        j++;
      }
      pushToken(tokens, 'string', code.slice(i, j));
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[0-9a-fA-FxXoObB_.]/.test(code[j])) j++;
      pushToken(tokens, 'number', code.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers & keywords
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_]/.test(code[j])) j++;
      const word = code.slice(i, j);
      const prevChar = i > 0 ? code[i - 1] : '';
      let lookahead = j;
      while (lookahead < len && code[lookahead] === ' ') lookahead++;
      const nextChar = lookahead < len ? code[lookahead] : '';

      if (PYTHON_KEYWORDS.has(word)) {
        pushToken(tokens, 'keyword', word);
      } else if (PYTHON_BUILTINS.has(word)) {
        pushToken(tokens, 'tag', word);
      } else if (nextChar === '(') {
        pushToken(tokens, 'function', word);
      } else if (prevChar === '.') {
        pushToken(tokens, 'property', word);
      } else {
        pushToken(tokens, 'plain', word);
      }
      i = j;
      continue;
    }

    if ('{}()[]'.includes(ch)) {
      pushToken(tokens, 'bracket', ch);
      i++;
      continue;
    }

    if ('=<>!+-*/%&|^~:,'.includes(ch)) {
      let j = i + 1;
      while (j < len && '=<>!*/'.includes(code[j])) j++;
      pushToken(tokens, 'operator', code.slice(i, j));
      i = j;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i++;
  }

  return tokens;
}

export function tokenizeMarkdown(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const lines = code.split('\n');
  let inFence = false;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const suffix = idx < lines.length - 1 ? '\n' : '';

    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      pushToken(tokens, 'comment', line + suffix);
      continue;
    }

    if (inFence) {
      pushToken(tokens, 'string', line + suffix);
      continue;
    }

    if (/^\s*#{1,6}\s+/.test(line)) {
      pushToken(tokens, 'keyword', line + suffix);
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      pushToken(tokens, 'comment', line + suffix);
      continue;
    }

    // Inline markdown tokens: `code`, [text](url), **bold**, list bullet
    let i = 0;
    const len = line.length;
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const m = line.match(/^\s*([-*+]|\d+\.)\s+/);
      if (m) {
        pushToken(tokens, 'operator', m[0]);
        i = m[0].length;
      }
    }

    while (i < len) {
      const ch = line[i];
      if (ch === '`') {
        const close = line.indexOf('`', i + 1);
        if (close !== -1) {
          pushToken(tokens, 'string', line.slice(i, close + 1));
          i = close + 1;
          continue;
        }
      }
      if (ch === '[') {
        const closeBracket = line.indexOf(']', i + 1);
        if (closeBracket !== -1 && line[closeBracket + 1] === '(') {
          const closeParen = line.indexOf(')', closeBracket + 2);
          if (closeParen !== -1) {
            pushToken(tokens, 'tag', line.slice(i, closeBracket + 1));
            pushToken(tokens, 'attr', line.slice(closeBracket + 1, closeParen + 1));
            i = closeParen + 1;
            continue;
          }
        }
      }
      if (line.startsWith('**', i)) {
        const close = line.indexOf('**', i + 2);
        if (close !== -1) {
          pushToken(tokens, 'property', line.slice(i, close + 2));
          i = close + 2;
          continue;
        }
      }
      let j = i + 1;
      while (j < len && line[j] !== '`' && line[j] !== '[' && !line.startsWith('**', j)) {
        j++;
      }
      pushToken(tokens, 'plain', line.slice(i, j));
      i = j;
    }

    if (suffix) pushToken(tokens, 'plain', suffix);
  }

  return tokens;
}

export function tokenizeYaml(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const lines = code.split('\n');

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const suffix = idx < lines.length - 1 ? '\n' : '';
    const trimmed = line.trim();

    if (!trimmed) {
      pushToken(tokens, 'plain', line + suffix);
      continue;
    }

    if (trimmed.startsWith('#')) {
      pushToken(tokens, 'comment', line + suffix);
      continue;
    }

    // Section headers like [section] in TOML/INI
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      pushToken(tokens, 'keyword', line + suffix);
      continue;
    }

    const kvMatch = line.match(/^(\s*(?:-\s+)?)([a-zA-Z0-9_.-]+)(\s*[:=]\s*)(.*)$/);
    if (kvMatch) {
      const [, indent, key, sep, val] = kvMatch;
      if (indent) pushToken(tokens, 'operator', indent);
      pushToken(tokens, 'attr', key);
      pushToken(tokens, 'operator', sep);
      const valTrim = val.trim();
      if (valTrim === 'true' || valTrim === 'false' || valTrim === 'null') {
        pushToken(tokens, 'keyword', val);
      } else if (/^-?\d+(\.\d+)?$/.test(valTrim)) {
        pushToken(tokens, 'number', val);
      } else if (valTrim) {
        pushToken(tokens, 'string', val);
      }
      if (suffix) pushToken(tokens, 'plain', suffix);
      continue;
    }

    pushToken(tokens, 'plain', line + suffix);
  }

  return tokens;
}

export function tokenizeSql(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i];

    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < len && /\s/.test(code[j])) j++;
      pushToken(tokens, 'plain', code.slice(i, j));
      i = j;
      continue;
    }

    if (ch === '-' && code[i + 1] === '-') {
      const nl = code.indexOf('\n', i + 2);
      const end = nl === -1 ? len : nl;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    if (ch === '/' && code[i + 1] === '*') {
      const close = code.indexOf('*/', i + 2);
      const end = close === -1 ? len : close + 2;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    if (ch === "'" || ch === '"') {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (code[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      pushToken(tokens, 'string', code.slice(i, j));
      i = j;
      continue;
    }

    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[0-9.]/.test(code[j])) j++;
      pushToken(tokens, 'number', code.slice(i, j));
      i = j;
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_]/.test(code[j])) j++;
      const word = code.slice(i, j);
      if (SQL_KEYWORDS.has(word.toUpperCase())) {
        pushToken(tokens, 'keyword', word);
      } else if (code[j] === '(') {
        pushToken(tokens, 'function', word);
      } else {
        pushToken(tokens, 'plain', word);
      }
      i = j;
      continue;
    }

    if ('()[]'.includes(ch)) {
      pushToken(tokens, 'bracket', ch);
      i++;
      continue;
    }

    if ('=<>!+-*/%,;.'.includes(ch)) {
      pushToken(tokens, 'operator', ch);
      i++;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i++;
  }

  return tokens;
}

export function tokenizeShell(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i];

    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < len && /\s/.test(code[j])) j++;
      pushToken(tokens, 'plain', code.slice(i, j));
      i = j;
      continue;
    }

    if (ch === '#') {
      const nl = code.indexOf('\n', i + 1);
      const end = nl === -1 ? len : nl;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      pushToken(tokens, 'string', code.slice(i, j));
      i = j;
      continue;
    }

    if (ch === '$') {
      let j = i + 1;
      if (code[j] === '{') {
        const close = code.indexOf('}', j + 1);
        j = close === -1 ? len : close + 1;
      } else {
        while (j < len && /[a-zA-Z0-9_?]/.test(code[j])) j++;
      }
      pushToken(tokens, 'attr', code.slice(i, j));
      i = j;
      continue;
    }

    if (ch === '-' && /[a-zA-Z-]/.test(code[i + 1] || '')) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_-]/.test(code[j])) j++;
      pushToken(tokens, 'property', code.slice(i, j));
      i = j;
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_-]/.test(code[j])) j++;
      const word = code.slice(i, j);
      pushToken(tokens, SHELL_KEYWORDS.has(word) ? 'keyword' : 'plain', word);
      i = j;
      continue;
    }

    if ('{}()[]'.includes(ch)) {
      pushToken(tokens, 'bracket', ch);
      i++;
      continue;
    }

    if ('=|&;<>'.includes(ch)) {
      pushToken(tokens, 'operator', ch);
      i++;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i++;
  }

  return tokens;
}

export function tokenizeCLike(code: string, isCpp = false): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const keywords = isCpp ? CPP_KEYWORDS : C_KEYWORDS;
  const types = isCpp ? CPP_TYPES : C_TYPES;
  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i];

    // Whitespace
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < len && /\s/.test(code[j])) j++;
      pushToken(tokens, 'plain', code.slice(i, j));
      i = j;
      continue;
    }

    // Single-line comment
    if (ch === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i + 2);
      const end = nl === -1 ? len : nl;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // Multi-line block comment
    if (ch === '/' && code[i + 1] === '*') {
      const close = code.indexOf('*/', i + 2);
      const end = close === -1 ? len : close + 2;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // Preprocessor directive (#include, #define, #ifdef, #pragma...)
    if (ch === '#') {
      // Check if only spaces/tabs precede '#' on this line
      let k = i - 1;
      let atLineStart = true;
      while (k >= 0 && code[k] !== '\n') {
        if (code[k] !== ' ' && code[k] !== '\t') {
          atLineStart = false;
          break;
        }
        k--;
      }
      if (atLineStart) {
        let j = i + 1;
        while (j < len && (code[j] === ' ' || code[j] === '\t')) j++;
        while (j < len && /[a-zA-Z0-9_]/.test(code[j])) j++;
        const directive = code.slice(i, j);
        pushToken(tokens, 'keyword', directive);
        i = j;

        // If #include, highlight <header.h> or "header.h" nicely
        if (/^#\s*include$/.test(directive)) {
          let sp = i;
          while (sp < len && (code[sp] === ' ' || code[sp] === '\t')) sp++;
          if (sp > i) {
            pushToken(tokens, 'plain', code.slice(i, sp));
            i = sp;
          }
          if (code[i] === '<') {
            const close = code.indexOf('>', i + 1);
            const nl = code.indexOf('\n', i + 1);
            if (close !== -1 && (nl === -1 || close < nl)) {
              pushToken(tokens, 'string', code.slice(i, close + 1));
              i = close + 1;
            }
          }
        }
        continue;
      }
    }

    // C++ raw string literal: R"delim(...)delim"
    if (isCpp && ch === 'R' && code[i + 1] === '"') {
      const openParen = code.indexOf('(', i + 2);
      const nl = code.indexOf('\n', i + 2);
      if (openParen !== -1 && (nl === -1 || openParen < nl)) {
        const delim = code.slice(i + 2, openParen);
        if (!/[\s()\\]/.test(delim)) {
          const endMarker = `)${delim}"`;
          const closeIdx = code.indexOf(endMarker, openParen + 1);
          const end = closeIdx === -1 ? len : closeIdx + endMarker.length;
          pushToken(tokens, 'string', code.slice(i, end));
          i = end;
          continue;
        }
      }
    }

    // String or character literal (with optional L/u/U/u8 prefix)
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === quote || code[j] === '\n') {
          if (code[j] === quote) j++;
          break;
        }
        j++;
      }
      pushToken(tokens, 'string', code.slice(i, j));
      i = j;
      continue;
    }

    // Numbers (hex, binary, decimal, float with optional C++ digit separators ' and suffixes)
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] || ''))) {
      let j = i + 1;
      while (j < len && /[0-9a-fA-FxXbB.'_uUlLfF]/.test(code[j])) {
        if ((code[j] === 'e' || code[j] === 'E' || code[j] === 'p' || code[j] === 'P') && (code[j + 1] === '+' || code[j + 1] === '-')) {
          j += 2;
          continue;
        }
        j++;
      }
      pushToken(tokens, 'number', code.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers, keywords, types, literals, functions, properties
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_]/.test(code[j])) j++;
      const word = code.slice(i, j);

      let k = j;
      while (k < len && (code[k] === ' ' || code[k] === '\t')) k++;
      const isCall = code[k] === '(';
      const isScopePrefix = code[j] === ':' && code[j + 1] === ':';

      // Check preceded by . or ->
      let p = i - 1;
      while (p >= 0 && (code[p] === ' ' || code[p] === '\t')) p--;
      const isMember =
        (p >= 0 && code[p] === '.') || (p >= 1 && code[p] === '>' && code[p - 1] === '-');

      if (keywords.has(word)) {
        pushToken(tokens, 'keyword', word);
      } else if (types.has(word) || isScopePrefix) {
        pushToken(tokens, 'tag', word);
      } else if (C_LITERALS.has(word)) {
        pushToken(tokens, 'attr', word);
      } else if (isCall) {
        pushToken(tokens, 'function', word);
      } else if (isMember) {
        pushToken(tokens, 'property', word);
      } else {
        pushToken(tokens, 'plain', word);
      }
      i = j;
      continue;
    }

    if ('{}()[]'.includes(ch)) {
      pushToken(tokens, 'bracket', ch);
      i++;
      continue;
    }

    if ('+-*/%=<>!&|^~?:.;,'.includes(ch)) {
      pushToken(tokens, 'operator', ch);
      i++;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i++;
  }

  return tokens;
}

export function tokenizeJava(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i];

    // Whitespace
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < len && /\s/.test(code[j])) j++;
      pushToken(tokens, 'plain', code.slice(i, j));
      i = j;
      continue;
    }

    // Single-line comment
    if (ch === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i + 2);
      const end = nl === -1 ? len : nl;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // Multi-line / Javadoc comment
    if (ch === '/' && code[i + 1] === '*') {
      const close = code.indexOf('*/', i + 2);
      const end = close === -1 ? len : close + 2;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // Annotations (@Override, @SuppressWarnings, etc.)
    if (ch === '@' && /[a-zA-Z_]/.test(code[i + 1] || '')) {
      let j = i + 2;
      while (j < len && /[a-zA-Z0-9_.]/.test(code[j])) j++;
      pushToken(tokens, 'attr', code.slice(i, j));
      i = j;
      continue;
    }

    // Text blocks """...""" (Java 15+)
    if (ch === '"' && code[i + 1] === '"' && code[i + 2] === '"') {
      const close = code.indexOf('"""', i + 3);
      const end = close === -1 ? len : close + 3;
      pushToken(tokens, 'string', code.slice(i, end));
      i = end;
      continue;
    }

    // String or character literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === quote || code[j] === '\n') {
          if (code[j] === quote) j++;
          break;
        }
        j++;
      }
      pushToken(tokens, 'string', code.slice(i, j));
      i = j;
      continue;
    }

    // Numbers (hex, binary, decimal, float with optional underscores and l/L/f/F/d/D suffixes)
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] || ''))) {
      let j = i + 1;
      while (j < len && /[0-9a-fA-FxXbB._lLfFdD]/.test(code[j])) {
        if ((code[j] === 'e' || code[j] === 'E' || code[j] === 'p' || code[j] === 'P') && (code[j + 1] === '+' || code[j + 1] === '-')) {
          j += 2;
          continue;
        }
        j++;
      }
      pushToken(tokens, 'number', code.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers, keywords, types, literals, methods, properties
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_$]/.test(code[j])) j++;
      const word = code.slice(i, j);

      let k = j;
      while (k < len && (code[k] === ' ' || code[k] === '\t')) k++;
      const isCall = code[k] === '(';

      let p = i - 1;
      while (p >= 0 && (code[p] === ' ' || code[p] === '\t')) p--;
      const isMember = p >= 0 && code[p] === '.';

      if (JAVA_KEYWORDS.has(word)) {
        pushToken(tokens, 'keyword', word);
      } else if (JAVA_TYPES.has(word) || /^[A-Z][a-zA-Z0-9_]*$/.test(word)) {
        pushToken(tokens, 'tag', word);
      } else if (JAVA_LITERALS.has(word)) {
        pushToken(tokens, 'attr', word);
      } else if (isCall) {
        pushToken(tokens, 'function', word);
      } else if (isMember) {
        pushToken(tokens, 'property', word);
      } else {
        pushToken(tokens, 'plain', word);
      }
      i = j;
      continue;
    }

    if ('{}()[]'.includes(ch)) {
      pushToken(tokens, 'bracket', ch);
      i++;
      continue;
    }

    if ('+-*/%=<>!&|^~?:.;,'.includes(ch)) {
      pushToken(tokens, 'operator', ch);
      i++;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i++;
  }

  return tokens;
}

export function tokenizeCode(code: string, language: CodeLanguage): SyntaxToken[] {
  const MAX_HIGHLIGHT_CHARS = 100000;
  const head = code.slice(0, MAX_HIGHLIGHT_CHARS);
  const tail = code.slice(MAX_HIGHLIGHT_CHARS);

  let tokens: SyntaxToken[];
  switch (language) {
    case 'html':
    case 'xml':
    case 'svg':
      tokens = tokenizeHtml(head);
      break;
    case 'css':
      tokens = tokenizeCss(head);
      break;
    case 'json':
      tokens = tokenizeJson(head);
      break;
    case 'javascript':
      tokens = tokenizeJs(head, false);
      break;
    case 'typescript':
      tokens = tokenizeJs(head, true);
      break;
    case 'python':
      tokens = tokenizePython(head);
      break;
    case 'c':
      tokens = tokenizeCLike(head, false);
      break;
    case 'cpp':
      tokens = tokenizeCLike(head, true);
      break;
    case 'java':
      tokens = tokenizeJava(head);
      break;
    case 'markdown':
      tokens = tokenizeMarkdown(head);
      break;
    case 'yaml':
      tokens = tokenizeYaml(head);
      break;
    case 'sql':
      tokens = tokenizeSql(head);
      break;
    case 'shell':
      tokens = tokenizeShell(head);
      break;
    case 'text':
    default:
      tokens = [{ type: 'plain', value: head }];
  }

  if (tail) {
    pushToken(tokens, 'plain', tail);
  }
  return tokens;
}
