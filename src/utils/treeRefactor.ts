import { WorkspaceFile } from '../types';

const TEXT_REF_FILE_EXT =
  /\.(html?|css|scss|less|jsx?|tsx?|mjs|cjs|json|svg|md|mdx|vue|svelte|astro|xml|yml|yaml)$/i;

const JS_TS_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];

function dirnamePosix(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

function resolvePosix(baseDir: string, refPath: string): string | null {
  if (!refPath) return null;
  if (
    /^(https?:|mailto:|tel:|data:|blob:|javascript:|\/\/|#)/i.test(refPath) ||
    refPath.includes('${') ||
    refPath.includes('{{')
  ) {
    return null;
  }

  const rawParts = refPath.startsWith('/')
    ? refPath.slice(1).split('/')
    : [...(baseDir ? baseDir.split('/') : []), ...refPath.split('/')];

  const stack: string[] = [];
  for (const part of rawParts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length === 0) return null;
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

function relativePosix(fromDir: string, toFilePath: string): string {
  const fromParts = fromDir ? fromDir.split('/').filter(Boolean) : [];
  const toParts = toFilePath.split('/').filter(Boolean);
  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length - 1 &&
    fromParts[common] === toParts[common]
  ) {
    common++;
  }
  const ups = fromParts.length - common;
  const down = toParts.slice(common);
  if (ups === 0) {
    return down.join('/');
  }
  return [...Array(ups).fill('..'), ...down].join('/');
}

function splitQueryHash(rawRef: string): { path: string; suffix: string } {
  const qIdx = rawRef.indexOf('?');
  const hIdx = rawRef.indexOf('#');
  let cut = -1;
  if (qIdx !== -1 && hIdx !== -1) cut = Math.min(qIdx, hIdx);
  else if (qIdx !== -1) cut = qIdx;
  else if (hIdx !== -1) cut = hIdx;
  if (cut === -1) return { path: rawRef, suffix: '' };
  return { path: rawRef.slice(0, cut), suffix: rawRef.slice(cut) };
}

/**
 * Rewrites relative HTML/CSS/JS/TS/asset references across workspace text files
 * after one or more files change paths (`oldToNewPath`).
 */
export function rewriteWorkspaceLinksAfterMove(params: {
  oldFiles: WorkspaceFile[];
  nextFiles: WorkspaceFile[];
  oldToNewPath: Map<string, string>;
}): { files: WorkspaceFile[]; updatedPaths: string[] } {
  const { oldFiles, nextFiles, oldToNewPath } = params;
  if (oldToNewPath.size === 0) {
    return { files: nextFiles, updatedPaths: [] };
  }

  const oldPathByLow = new Map<string, string>();
  for (const f of oldFiles) {
    oldPathByLow.set(f.path.toLowerCase(), f.path);
  }

  const newToOldPath = new Map<string, string>();
  for (const [oldP, newP] of oldToNewPath.entries()) {
    newToOldPath.set(newP, oldP);
  }

  const findOldTargetPath = (
    resolvedPath: string,
  ): { matchedOldPath: string; droppedExt: boolean } | null => {
    const exact = oldPathByLow.get(resolvedPath.toLowerCase());
    if (exact) return { matchedOldPath: exact, droppedExt: false };

    for (const ext of JS_TS_EXTS) {
      const candidate = oldPathByLow.get(`${resolvedPath}${ext}`.toLowerCase());
      if (candidate) return { matchedOldPath: candidate, droppedExt: true };
    }
    return null;
  };

  const rewriteSingleRef = (
    rawRef: string,
    oldReferrerPath: string,
    newReferrerPath: string,
    isJsLikeFile: boolean,
  ): string | null => {
    const trimmed = rawRef.trim();
    if (!trimmed || trimmed.length > 260 || /\s/.test(trimmed)) return null;

    const { path: cleanPath, suffix } = splitQueryHash(trimmed);
    if (!cleanPath) return null;

    // Bare specifier check (e.g. "react", "three") unless HTML/CSS relative file
    const looksPathLike =
      cleanPath.startsWith('./') ||
      cleanPath.startsWith('../') ||
      cleanPath.startsWith('/') ||
      cleanPath.includes('/') ||
      cleanPath.includes('.');
    if (!looksPathLike) return null;

    const oldFromDir = dirnamePosix(oldReferrerPath);
    const resolvedOld = resolvePosix(oldFromDir, cleanPath);
    if (!resolvedOld) return null;

    const found = findOldTargetPath(resolvedOld);
    if (!found) return null;

    const { matchedOldPath, droppedExt } = found;
    const matchedNewPath = oldToNewPath.get(matchedOldPath) ?? matchedOldPath;

    // Only rewrite if either the target or this referrer moved
    const referrerMoved = oldReferrerPath !== newReferrerPath;
    const targetMoved = matchedOldPath !== matchedNewPath;
    if (!referrerMoved && !targetMoved) return null;

    const newFromDir = dirnamePosix(newReferrerPath);
    let nextPath = cleanPath.startsWith('/')
      ? `/${matchedNewPath}`
      : relativePosix(newFromDir, matchedNewPath);

    if (droppedExt) {
      for (const ext of JS_TS_EXTS) {
        if (nextPath.toLowerCase().endsWith(ext)) {
          nextPath = nextPath.slice(0, -ext.length);
          break;
        }
      }
    }

    if (
      !cleanPath.startsWith('/') &&
      !nextPath.startsWith('.') &&
      (cleanPath.startsWith('./') || isJsLikeFile)
    ) {
      nextPath = `./${nextPath}`;
    }

    const finalRef = `${nextPath}${suffix}`;
    return finalRef !== rawRef ? finalRef : null;
  };

  const updatedPaths: string[] = [];

  const rewrittenFiles = nextFiles.map((file) => {
    if (file.isBinary || !TEXT_REF_FILE_EXT.test(file.path) || !file.content) {
      return file;
    }

    const oldReferrerPath = newToOldPath.get(file.path) ?? file.path;
    const newReferrerPath = file.path;
    const isJsLike = /\.(jsx?|tsx?|mjs|cjs)$/i.test(file.path);

    let changed = false;
    let content = file.content;

    // 1. Rewrite CSS url(...) references
    content = content.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g, (full, quote, refVal) => {
      const nextRef = rewriteSingleRef(refVal, oldReferrerPath, newReferrerPath, false);
      if (!nextRef) return full;
      changed = true;
      return `url(${quote}${nextRef}${quote})`;
    });

    // 2. Rewrite quoted string paths ("..." or '...') when they match a moved workspace file
    content = content.replace(/(["'])([^"'`\n\r]+)\1/g, (full, quote, refVal) => {
      const nextRef = rewriteSingleRef(refVal, oldReferrerPath, newReferrerPath, isJsLike);
      if (!nextRef) return full;
      changed = true;
      return `${quote}${nextRef}${quote}`;
    });

    if (!changed) return file;
    updatedPaths.push(file.path);
    return { ...file, content };
  });

  return { files: rewrittenFiles, updatedPaths };
}
