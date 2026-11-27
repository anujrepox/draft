import { normalizeWorkspacePath } from './zipDownload';

export interface ParsedStructureResult {
  folders: string[];
  files: string[];
  singleRootCandidate: string | null;
  ignoredLines: number;
}

const KNOWN_EXTENSIONLESS_FILES = new Set([
  'dockerfile',
  'makefile',
  'procfile',
  'readme',
  'license',
  'licence',
  'changelog',
  'authors',
  'cname',
  'gemfile',
  'rakefile',
  'vagrantfile',
  'brewfile',
  'podfile',
  '.env',
  '.gitignore',
  '.gitattributes',
  '.gitkeep',
  '.npmrc',
  '.nvmrc',
  '.editorconfig',
  '.prettierrc',
  '.eslintrc',
  '.dockerignore',
  '.htaccess',
]);

function stripMarkdownFence(raw: string): string {
  const norm = raw.replace(/\r\n/g, '\n').trim();
  const match = norm.match(
    /^```[a-zA-Z0-9_-]*[ \t]*\n([\s\S]*?)\n```$/,
  );
  return match ? match[1] : norm;
}

function stripInlineCommentAndDecorations(segment: string): string {
  let s = segment.trim();
  // Strip inline comments preceded by whitespace (` # ...`, ` // ...`, ` <!-- ...`)
  s = s.replace(/[ \t]+(?:#|\/\/|<!--).*$/, '').trim();
  // Strip parenthetical annotations after whitespace e.g. `App.tsx (entry)` or `Button.tsx — component`
  s = s.replace(/[ \t]+(?:\([^)]*\)|[—–-][ \t]+.+)$/, '').trim();
  // Strip surrounding quotes or backticks
  if (
    (s.startsWith('`') && s.endsWith('`')) ||
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

function isLikelyFileName(name: string): boolean {
  const base = name.split('/').pop() || name;
  const lower = base.toLowerCase();
  if (KNOWN_EXTENSIONLESS_FILES.has(lower)) return true;
  if (lower.startsWith('.') && lower.length > 1 && !lower.endsWith('/')) return true;
  // Has an extension like foo.ts, styles.css, index.html (dot not at start)
  const lastDot = base.lastIndexOf('.');
  return lastDot > 0 && lastDot < base.length - 1;
}

interface RawLineNode {
  indent: number;
  hasTreePrefix: boolean;
  rawPath: string;
  explicitDir: boolean;
  isTreeLeafOrFlat: boolean;
}

function parseRawLine(rawLine: string): RawLineNode | null {
  // Replace tabs with 4 spaces for consistent indent calculation
  const expanded = rawLine.replace(/\t/g, '    ');
  const trimmed = expanded.trim();
  if (!trimmed) return null;

  // Skip unix `tree` summary lines like "4 directories, 12 files" or pure ellipses/dividers
  if (/^\d+\s+director(y|ies)(,\s+\d+\s+files?)?$/i.test(trimmed)) return null;
  if (/^[.\-─━=]+$/.test(trimmed)) return null;

  // Match optional tree prefixes: `│   ├── `, `|   +-- `, `└── `, `- `, `* `, `1. `
  let hasTreePrefix = false;
  let contentStart = 0;

  // Tree ASCII/Unicode connectors
  const treePrefixMatch = expanded.match(
    /^([ \t│|]*?(?:[├└|+\\][─-]+|[│|])[ \t]*)+/,
  );
  if (treePrefixMatch && /[│├└|─+\\]/.test(treePrefixMatch[0])) {
    hasTreePrefix = true;
    contentStart = treePrefixMatch[0].length;
  } else {
    // Leading whitespace + optional markdown list bullet (`- `, `* `, `• `)
    const listMatch = expanded.match(/^([ ]*)(?:[-*•][ ]+|\d+\.[ ]+)?/);
    if (listMatch) {
      contentStart = listMatch[0].length;
      if (listMatch[0].trim().length > 0) {
        hasTreePrefix = true;
      }
    }
  }

  let remainder = expanded.slice(contentStart);
  remainder = stripInlineCommentAndDecorations(remainder);
  if (!remainder) return null;

  // Ignore root dot markers like `.` or `./`
  if (remainder === '.' || remainder === './' || remainder === '.\\') {
    return null;
  }

  const explicitDir = /[\\/]$/.test(remainder);
  const cleaned = normalizeWorkspacePath(remainder);
  if (!cleaned) return null;

  return {
    indent: contentStart,
    hasTreePrefix,
    rawPath: cleaned,
    explicitDir,
    isTreeLeafOrFlat: !explicitDir,
  };
}

export function parseProjectStructure(
  input: string,
  options?: {
    baseFolder?: string;
    stripSingleRoot?: boolean;
  },
): ParsedStructureResult {
  const body = stripMarkdownFence(input);
  if (!body) {
    return {
      folders: [],
      files: [],
      singleRootCandidate: null,
      ignoredLines: 0,
    };
  }

  const lines = body.split('\n');
  const nodes: RawLineNode[] = [];
  let ignoredLines = 0;

  for (const line of lines) {
    if (!line.trim()) continue;
    const parsed = parseRawLine(line);
    if (parsed) {
      nodes.push(parsed);
    } else {
      ignoredLines += 1;
    }
  }

  if (nodes.length === 0) {
    return {
      folders: [],
      files: [],
      singleRootCandidate: null,
      ignoredLines,
    };
  }

  // Reconstruct full paths using indentation stack
  interface StackEntry {
    indent: number;
    path: string;
  }
  const stack: StackEntry[] = [];
  const resolved: Array<{ path: string; isFolder: boolean }> = [];

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const nextNode = nodes[i + 1];
    const hasChildren = Boolean(nextNode && nextNode.indent > node.indent);

    // Pop stack entries at >= current indent
    while (stack.length > 0 && stack[stack.length - 1].indent >= node.indent) {
      stack.pop();
    }

    // If a node is at indent 0 without tree prefix and looks like a standalone multi-segment path,
    // use it as-is; otherwise join with parent path on the stack.
    const parentPath = stack.length > 0 ? stack[stack.length - 1].path : '';
    const fullPath = parentPath
      ? normalizeWorkspacePath(`${parentPath}/${node.rawPath}`)
      : node.rawPath;

    if (!fullPath) continue;

    const isFolder =
      node.explicitDir ||
      hasChildren ||
      (!isLikelyFileName(node.rawPath) && node.rawPath.indexOf('.') === -1 && hasChildren);

    resolved.push({ path: fullPath, isFolder });

    if (isFolder || hasChildren) {
      stack.push({ indent: node.indent, path: fullPath });
    }
  }

  // Detect if all entries sit inside a single top-level directory (e.g. `my-app/`)
  const topSegments = new Set(resolved.map((r) => r.path.split('/')[0]));
  let singleRootCandidate: string | null = null;
  if (topSegments.size === 1 && resolved.length > 1) {
    const candidate = Array.from(topSegments)[0];
    const firstEntry = resolved[0];
    if (firstEntry.path === candidate && firstEntry.isFolder) {
      singleRootCandidate = candidate;
    }
  }

  const basePrefix = options?.baseFolder ? normalizeWorkspacePath(options.baseFolder) : '';
  const shouldStripRoot = Boolean(options?.stripSingleRoot && singleRootCandidate);

  const folderSet = new Map<string, string>();
  const fileSet = new Map<string, string>();

  for (const item of resolved) {
    let targetPath = item.path;
    if (shouldStripRoot && singleRootCandidate) {
      if (targetPath === singleRootCandidate) {
        continue;
      }
      if (targetPath.startsWith(`${singleRootCandidate}/`)) {
        targetPath = targetPath.slice(singleRootCandidate.length + 1);
      }
    }

    if (basePrefix) {
      targetPath = normalizeWorkspacePath(`${basePrefix}/${targetPath}`);
    }
    if (!targetPath) continue;

    if (item.isFolder) {
      const key = targetPath.toLowerCase();
      if (!folderSet.has(key)) folderSet.set(key, targetPath);
    } else {
      const key = targetPath.toLowerCase();
      if (!fileSet.has(key)) fileSet.set(key, targetPath);
      // Ensure parent directories are recorded cleanly if needed
      const parts = targetPath.split('/');
      for (let p = 1; p < parts.length; p++) {
        const parent = parts.slice(0, p).join('/');
        const pKey = parent.toLowerCase();
        if (!folderSet.has(pKey)) folderSet.set(pKey, parent);
      }
    }
  }

  // Remove any folder whose exact path was later resolved as a file
  for (const fileKey of fileSet.keys()) {
    folderSet.delete(fileKey);
  }

  return {
    folders: Array.from(folderSet.values()),
    files: Array.from(fileSet.values()),
    singleRootCandidate,
    ignoredLines,
  };
}
