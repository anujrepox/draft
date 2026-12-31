export interface ParsedErrorLocation {
  /** Resolved workspace file path */
  file: string;
  /** Raw path text matched from the error/stack string */
  rawPath: string;
  line: number;
  column?: number;
}

function normalizeCandidatePath(raw: string): string {
  return raw
    .trim()
    .replace(/^file:\/\//i, '')
    .replace(/^https?:\/\/[^/]+\//i, '')
    .replace(/^about:srcdoc/i, '')
    .replace(/[?#].*$/, '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
}

/**
 * Matches a raw file path from a bundler error, compiler log, or runtime stack
 * trace against the list of files currently in the workspace.
 */
export function resolveWorkspaceFilePath(
  rawPath: string,
  workspacePaths: string[],
): string | null {
  if (!rawPath || workspacePaths.length === 0) return null;
  const cleaned = normalizeCandidatePath(rawPath);
  if (!cleaned) return null;
  const lowerCleaned = cleaned.toLowerCase();

  // 1. Exact case-insensitive path match
  for (const p of workspacePaths) {
    if (p.toLowerCase() === lowerCleaned) return p;
  }

  // 2. Suffix match (handles sandbox prefixes like /tmp/ws-123/src/App.tsx)
  const suffixMatches = workspacePaths.filter((p) => {
    const lp = p.toLowerCase();
    return lowerCleaned.endsWith(`/${lp}`) || lp.endsWith(`/${lowerCleaned}`);
  });
  if (suffixMatches.length === 1) return suffixMatches[0];
  if (suffixMatches.length > 1) {
    suffixMatches.sort((a, b) => b.length - a.length);
    return suffixMatches[0];
  }

  // 3. Unique basename match (handles bare errors like App.tsx:12:4)
  const baseName = lowerCleaned.split('/').pop();
  if (baseName && baseName.includes('.')) {
    const baseMatches = workspacePaths.filter(
      (p) => (p.toLowerCase().split('/').pop() || '') === baseName,
    );
    if (baseMatches.length === 1) return baseMatches[0];
  }

  return null;
}

const LOCATION_PATTERNS: RegExp[] = [
  // Python tracebacks: File "app.py", line 42
  /File\s+"([^"]+)",\s*line\s+(\d+)/i,
  // TypeScript tsc: src/App.tsx(42,10)
  /([^\s"'():<>]+\.[A-Za-z0-9]{1,10})\((\d+),(\d+)\)/,
  // esbuild / Vite / Node / stack traces: src/App.tsx:42:10 or src/App.tsx:42
  /(?:https?:\/\/[^\s)]+\/|file:\/\/[^\s)]+\/)?([^\s"'():<>]+\.[A-Za-z0-9]{1,10}):(\d+)(?::(\d+))?/,
];

/**
 * Extracts the first clickable workspace file:line[:col] reference from a log,
 * compiler diagnostic, or runtime stack trace.
 */
export function extractErrorLocation(
  text: string,
  workspacePaths: string[],
): ParsedErrorLocation | null {
  if (!text || workspacePaths.length === 0) return null;

  for (const regex of LOCATION_PATTERNS) {
    const globalRegex = new RegExp(regex.source, `${regex.flags.replace('g', '')}g`);
    let match: RegExpExecArray | null;
    while ((match = globalRegex.exec(text)) !== null) {
      const rawPath = match[1];
      const line = Number.parseInt(match[2], 10);
      const column = match[3] ? Number.parseInt(match[3], 10) : undefined;
      if (!Number.isFinite(line) || line < 1) continue;

      const resolved = resolveWorkspaceFilePath(rawPath, workspacePaths);
      if (resolved) {
        return {
          file: resolved,
          rawPath,
          line,
          column: column && Number.isFinite(column) && column > 0 ? column : undefined,
        };
      }
    }
  }

  return null;
}
