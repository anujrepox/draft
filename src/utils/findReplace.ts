export interface FindReplaceOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
  useRegex: boolean;
}

export interface TextMatch {
  index: number;
  start: number;
  end: number;
  line: number;
  column: number;
  matchText: string;
  lineText: string;
}

export interface SearchMatchesResult {
  matches: TextMatch[];
  error: string | null;
}

export interface CodeBlockMatch {
  id: string;
  filePath: string;
  start: number;
  end: number;
  startLine: number;
  endLine: number;
  matchedText: string;
  baseIndent: string;
  matchMode: 'exact' | 'smart-indent' | 'fuzzy';
}

function getLineStarts(text: string): number[] {
  const starts: number[] = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      starts.push(i + 1);
    }
  }
  return starts;
}

function findLineNumber(lineStarts: number[], offset: number): number {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) {
      if (mid === lineStarts.length - 1 || lineStarts[mid + 1] > offset) {
        return mid + 1;
      }
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return 1;
}

export function stripMarkdownCodeFence(code: string): string {
  const norm = code.replace(/\r\n/g, '\n');
  const trimmedOuter = norm.replace(/^\n+|\n+$/g, '');
  const fenceMatch = trimmedOuter.match(
    /^[ \t]*```[a-zA-Z0-9_-]*[ \t]*\n([\s\S]*?)\n[ \t]*```[ \t]*$/,
  );
  return fenceMatch ? fenceMatch[1] : norm;
}

function collapseInnerWhitespace(line: string): string {
  return line.trim().replace(/[ \t]+/g, ' ');
}

/**
 * Strips multi-line /* ... *\/ and <!-- ... --> comments while preserving newlines
 * and respecting quoted string literals so line numbers remain 1:1.
 */
function stripBlockCommentsPreservingLines(src: string): string {
  let out = '';
  let i = 0;
  let quote: string | null = null;
  let inBlockComment: 'c' | 'html' | null = null;

  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    if (inBlockComment === 'c') {
      if (ch === '*' && next === '/') {
        out += '  ';
        i += 2;
        inBlockComment = null;
        continue;
      }
      out += ch === '\n' ? '\n' : ' ';
      i += 1;
      continue;
    }

    if (inBlockComment === 'html') {
      if (ch === '-' && next === '-' && src[i + 2] === '>') {
        out += '   ';
        i += 3;
        inBlockComment = null;
        continue;
      }
      out += ch === '\n' ? '\n' : ' ';
      i += 1;
      continue;
    }

    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < src.length) {
        out += src[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = 'c';
      out += '  ';
      i += 2;
      continue;
    }

    if (ch === '<' && src.slice(i, i + 4) === '<!--') {
      inBlockComment = 'html';
      out += '    ';
      i += 4;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function normalizeLooseCodeLine(line: string, caseSensitive: boolean): string {
  // Strip trailing // comments (avoiding https:// or http://)
  let s = line.replace(/(^|[ \t])\/\/.*$/, '');
  s = collapseInnerWhitespace(s);
  if (!s || s === '...') return '';

  // Normalize punctuation spacing consistently on both query and file lines
  s = s
    .replace(/,[ \t]*/g, ', ')
    .replace(/[ \t]*\{/g, ' {')
    .replace(/([a-zA-Z0-9_$-])[ \t]*:[ \t]*(?!\/\/)/g, '$1:')
    .replace(/'/g, '"')
    .replace(/;+$/, '')
    .trim();

  if (!s || s === '...') return '';
  return caseSensitive ? s : s.toLowerCase();
}

export function reindentCodeBlock(replacement: string, baseIndent: string): string {
  const normalized = stripMarkdownCodeFence(replacement);
  if (!normalized) return '';
  const lines = normalized.split('\n');
  let minIndentLen = Infinity;
  for (const line of lines) {
    if (!line.trim()) continue;
    const indentMatch = line.match(/^[ \t]*/);
    const len = indentMatch ? indentMatch[0].length : 0;
    if (len < minIndentLen) minIndentLen = len;
  }
  if (!Number.isFinite(minIndentLen)) minIndentLen = 0;

  return lines
    .map((line) => {
      if (!line.trim()) return '';
      return `${baseIndent}${line.slice(minIndentLen)}`;
    })
    .join('\n');
}

export function findCodeBlockMatchesInText(params: {
  filePath: string;
  text: string;
  findBlock: string;
  smartWhitespace?: boolean;
  caseSensitive?: boolean;
}): CodeBlockMatch[] {
  const {
    filePath,
    text,
    findBlock,
    smartWhitespace = true,
    caseSensitive = true,
  } = params;

  const normalizedQuery = stripMarkdownCodeFence(findBlock);
  if (!normalizedQuery.trim()) return [];

  const lineStarts = getLineStarts(text);
  const exactMatches: CodeBlockMatch[] = [];

  // 1) Exact match pass
  const hay = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? normalizedQuery : normalizedQuery.toLowerCase();

  let searchFrom = 0;
  while (searchFrom <= hay.length - needle.length) {
    const idx = hay.indexOf(needle, searchFrom);
    if (idx === -1) break;
    const end = idx + needle.length;
    const startLine = findLineNumber(lineStarts, idx);
    const endLine = findLineNumber(lineStarts, Math.max(idx, end - 1));
    const firstLineText = text.slice(lineStarts[startLine - 1], end).split('\n')[0] || '';
    const indentMatch = firstLineText.match(/^[ \t]*/);
    exactMatches.push({
      id: `${filePath}:${idx}:${end}`,
      filePath,
      start: idx,
      end,
      startLine,
      endLine,
      matchedText: text.slice(idx, end),
      baseIndent: indentMatch ? indentMatch[0] : '',
      matchMode: 'exact',
    });
    searchFrom = end;
  }

  if (exactMatches.length > 0 || !smartWhitespace) {
    return exactMatches;
  }

  const rawQueryLines = normalizedQuery.split('\n');
  while (rawQueryLines.length > 0 && !rawQueryLines[0].trim()) {
    rawQueryLines.shift();
  }
  while (rawQueryLines.length > 0 && !rawQueryLines[rawQueryLines.length - 1].trim()) {
    rawQueryLines.pop();
  }
  if (rawQueryLines.length === 0) return [];

  const normLine = (s: string) => {
    const collapsed = collapseInnerWhitespace(s);
    return caseSensitive ? collapsed : collapsed.toLowerCase();
  };

  const fileRawLines = text.split('\n');
  const buildMatchFromLineRange = (
    firstLineIdx: number,
    lastLineIdx: number,
    matchMode: 'smart-indent' | 'fuzzy',
  ): CodeBlockMatch => {
    const startOffset = lineStarts[firstLineIdx];
    const lastLineRaw = fileRawLines[lastLineIdx].replace(/\r$/, '');
    const endOffset = lineStarts[lastLineIdx] + lastLineRaw.length;
    const firstIndentMatch = fileRawLines[firstLineIdx].match(/^[ \t]*/);
    return {
      id: `${filePath}:${startOffset}:${endOffset}`,
      filePath,
      start: startOffset,
      end: endOffset,
      startLine: firstLineIdx + 1,
      endLine: lastLineIdx + 1,
      matchedText: text.slice(startOffset, endOffset),
      baseIndent: firstIndentMatch ? firstIndentMatch[0] : '',
      matchMode,
    };
  };

  // 2) Smart whitespace / indentation match pass across lines
  const queryNormLines = rawQueryLines.map(normLine);
  const fileNormLines = fileRawLines.map((l) => normLine(l.replace(/\r$/, '')));
  const qLen = queryNormLines.length;

  const smartMatches: CodeBlockMatch[] = [];
  let i = 0;
  while (i <= fileNormLines.length - qLen) {
    let matched = true;
    for (let j = 0; j < qLen; j++) {
      if (fileNormLines[i + j] !== queryNormLines[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      smartMatches.push(buildMatchFromLineRange(i, i + qLen - 1, 'smart-indent'));
      i += qLen;
    } else {
      i += 1;
    }
  }
  if (smartMatches.length > 0) return smartMatches;

  // 3) Blank-line-tolerant pass (with collapsed inner whitespace)
  const queryNonEmpty = queryNormLines.filter((l) => l.length > 0);
  if (queryNonEmpty.length >= 2) {
    const fileNonEmpty: Array<{ lineIdx: number; norm: string }> = [];
    for (let idx = 0; idx < fileNormLines.length; idx++) {
      if (fileNormLines[idx].length > 0) {
        fileNonEmpty.push({ lineIdx: idx, norm: fileNormLines[idx] });
      }
    }
    const qneLen = queryNonEmpty.length;
    let k = 0;
    while (k <= fileNonEmpty.length - qneLen) {
      let matched = true;
      for (let j = 0; j < qneLen; j++) {
        if (fileNonEmpty[k + j].norm !== queryNonEmpty[j]) {
          matched = false;
          break;
        }
      }
      if (matched) {
        smartMatches.push(
          buildMatchFromLineRange(
            fileNonEmpty[k].lineIdx,
            fileNonEmpty[k + qneLen - 1].lineIdx,
            'smart-indent',
          ),
        );
        k += qneLen;
      } else {
        k += 1;
      }
    }
  }
  if (smartMatches.length > 0) return smartMatches;

  // 4) Comment- & formatting-tolerant pass (handles /* ... */, <!-- ... -->, //, punctuation spacing)
  const queryCommentFree = stripBlockCommentsPreservingLines(rawQueryLines.join('\n')).split('\n');
  const queryCodeLines = queryCommentFree
    .map((l) => normalizeLooseCodeLine(l, caseSensitive))
    .filter((l) => l.length > 0);

  if (queryCodeLines.length > 0) {
    const fileCommentFreeLines = stripBlockCommentsPreservingLines(text).split('\n');
    const fileCodeNonEmpty: Array<{ lineIdx: number; norm: string }> = [];
    for (let idx = 0; idx < fileCommentFreeLines.length; idx++) {
      const stripped = normalizeLooseCodeLine(
        fileCommentFreeLines[idx].replace(/\r$/, ''),
        caseSensitive,
      );
      if (stripped.length > 0) {
        fileCodeNonEmpty.push({ lineIdx: idx, norm: stripped });
      }
    }

    const qclLen = queryCodeLines.length;
    let k = 0;
    while (k <= fileCodeNonEmpty.length - qclLen) {
      let matched = true;
      for (let j = 0; j < qclLen; j++) {
        if (fileCodeNonEmpty[k + j].norm !== queryCodeLines[j]) {
          matched = false;
          break;
        }
      }
      if (matched) {
        smartMatches.push(
          buildMatchFromLineRange(
            fileCodeNonEmpty[k].lineIdx,
            fileCodeNonEmpty[k + qclLen - 1].lineIdx,
            'smart-indent',
          ),
        );
        k += qclLen;
      } else {
        k += 1;
      }
    }
    if (smartMatches.length > 0) return smartMatches;

    // 5) Anchor-guided partial block match (handles extra/reordered/slightly modified lines inside a block)
    if (queryCodeLines.length >= 3) {
      const firstLine = queryCodeLines[0];
      const lastLine = queryCodeLines[queryCodeLines.length - 1];
      const hasMeaningfulAnchor = /[a-zA-Z0-9_.$#@-]{2,}/.test(firstLine);
      const minRatio = hasMeaningfulAnchor ? 0.6 : 0.8;
      const requiredHits = Math.max(2, Math.ceil(queryCodeLines.length * minRatio));
      const maxWindow = Math.max(40, queryCodeLines.length * 5);

      let startPtr = 0;
      while (startPtr < fileCodeNonEmpty.length) {
        if (fileCodeNonEmpty[startPtr].norm !== firstLine) {
          startPtr += 1;
          continue;
        }
        const searchLimit = Math.min(fileCodeNonEmpty.length - 1, startPtr + maxWindow);
        let bestEndPtr = -1;
        let bestHits = 0;
        let bestScore = -Infinity;

        for (let endPtr = startPtr + 1; endPtr <= searchLimit; endPtr++) {
          if (fileCodeNonEmpty[endPtr].norm !== lastLine) continue;

          // First score ordered hits, then allow remaining middle lines to match reordered lines within the block
          const matchedQueryIdx = new Set<number>([0, queryCodeLines.length - 1]);
          const usedFileIdx = new Set<number>([startPtr, endPtr]);

          let qCursor = 1;
          for (
            let fCursor = startPtr + 1;
            fCursor < endPtr && qCursor < queryCodeLines.length - 1;
            fCursor++
          ) {
            if (fileCodeNonEmpty[fCursor].norm === queryCodeLines[qCursor]) {
              matchedQueryIdx.add(qCursor);
              usedFileIdx.add(fCursor);
              qCursor += 1;
            }
          }

          for (let qi = 1; qi < queryCodeLines.length - 1; qi++) {
            if (matchedQueryIdx.has(qi)) continue;
            for (let fi = startPtr + 1; fi < endPtr; fi++) {
              if (usedFileIdx.has(fi)) continue;
              if (fileCodeNonEmpty[fi].norm === queryCodeLines[qi]) {
                matchedQueryIdx.add(qi);
                usedFileIdx.add(fi);
                break;
              }
            }
          }

          const hits = matchedQueryIdx.size;
          if (hits >= requiredHits) {
            const extraSpan = Math.max(0, endPtr - startPtr + 1 - queryCodeLines.length);
            const score = hits * 100 - extraSpan * 8;
            if (score > bestScore || (score === bestScore && hits > bestHits)) {
              bestScore = score;
              bestHits = hits;
              bestEndPtr = endPtr;
            }
          }
        }

        if (bestEndPtr !== -1) {
          smartMatches.push(
            buildMatchFromLineRange(
              fileCodeNonEmpty[startPtr].lineIdx,
              fileCodeNonEmpty[bestEndPtr].lineIdx,
              'fuzzy',
            ),
          );
          startPtr = bestEndPtr + 1;
        } else {
          startPtr += 1;
        }
      }
    }
  }

  return smartMatches;
}

export function applyCodeBlockReplacements(params: {
  text: string;
  matches: CodeBlockMatch[];
  replacement: string;
}): string {
  const { text, matches, replacement } = params;
  if (matches.length === 0) return text;

  const sortedDesc = [...matches].sort((a, b) => b.start - a.start);
  const cleanReplacement = stripMarkdownCodeFence(replacement);

  let next = text;
  for (const m of sortedDesc) {
    const blockToInsert =
      m.matchMode === 'smart-indent' || m.matchMode === 'fuzzy'
        ? reindentCodeBlock(cleanReplacement, m.baseIndent)
        : cleanReplacement;
    next = next.slice(0, m.start) + blockToInsert + next.slice(m.end);
  }
  return next;
}

export interface CodeBlockReplacementItem {
  pairId: string;
  pairIndex: number;
  match: CodeBlockMatch;
  replacement: string;
}

export function resolveNonOverlappingCodeBlockItems<
  T extends { pairId?: string; pairIndex: number; match: CodeBlockMatch },
>(items: T[]): { accepted: T[]; skippedOverlapKeys: Set<string> } {
  const byPriority = [...items].sort((a, b) => {
    if (a.pairIndex !== b.pairIndex) return a.pairIndex - b.pairIndex;
    return a.match.start - b.match.start;
  });

  const accepted: T[] = [];
  const skippedOverlapKeys = new Set<string>();

  for (const item of byPriority) {
    const overlapsExisting = accepted.some(
      (existing) =>
        item.match.filePath === existing.match.filePath &&
        item.match.start < existing.match.end &&
        existing.match.start < item.match.end,
    );
    if (overlapsExisting) {
      skippedOverlapKeys.add(`${item.pairId ?? item.pairIndex}::${item.match.id}`);
    } else {
      accepted.push(item);
    }
  }

  return { accepted, skippedOverlapKeys };
}

export function applyMultiCodeBlockReplacements(params: {
  text: string;
  items: CodeBlockReplacementItem[];
}): string {
  const { text, items } = params;
  if (items.length === 0) return text;

  const { accepted } = resolveNonOverlappingCodeBlockItems(items);
  const sortedDesc = [...accepted].sort((a, b) => b.match.start - a.match.start);

  let next = text;
  for (const item of sortedDesc) {
    const cleanReplacement = stripMarkdownCodeFence(item.replacement);
    const { match: m } = item;
    const blockToInsert =
      m.matchMode === 'smart-indent' || m.matchMode === 'fuzzy'
        ? reindentCodeBlock(cleanReplacement, m.baseIndent)
        : cleanReplacement;
    next = next.slice(0, m.start) + blockToInsert + next.slice(m.end);
  }
  return next;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildSearchRegex(
  query: string,
  options: FindReplaceOptions,
  globalFlag = true,
): { regex: RegExp | null; error: string | null } {
  if (!query) {
    return { regex: null, error: null };
  }

  let pattern = options.useRegex ? query : escapeRegExp(query);
  if (options.wholeWord) {
    pattern = `\\b(?:${pattern})\\b`;
  }

  const flags = `${globalFlag ? 'g' : ''}${options.caseSensitive ? '' : 'i'}`;
  try {
    return { regex: new RegExp(pattern, flags), error: null };
  } catch (err) {
    return {
      regex: null,
      error: err instanceof Error ? err.message : 'Invalid regular expression',
    };
  }
}

export function findMatchesInText(
  text: string,
  query: string,
  options: FindReplaceOptions,
  maxMatches = 2500,
): SearchMatchesResult {
  if (!query) {
    return { matches: [], error: null };
  }

  const { regex, error } = buildSearchRegex(query, options, true);
  if (error || !regex) {
    return { matches: [], error };
  }

  const lineStarts = getLineStarts(text);

  const findLineIndex = (pos: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lineStarts[mid] <= pos) {
        if (mid === lineStarts.length - 1 || lineStarts[mid + 1] > pos) {
          return mid;
        }
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return 0;
  };

  const getLineText = (lineIdx: number): string => {
    const start = lineStarts[lineIdx];
    const nextStart = lineIdx + 1 < lineStarts.length ? lineStarts[lineIdx + 1] - 1 : text.length;
    return text.slice(start, nextStart).replace(/\r$/, '');
  };

  const matches: TextMatch[] = [];
  let m: RegExpExecArray | null;

  while ((m = regex.exec(text)) !== null) {
    const matchText = m[0];
    if (matchText.length === 0) {
      regex.lastIndex += 1;
      if (regex.lastIndex > text.length) break;
      continue;
    }
    const start = m.index;
    const end = start + matchText.length;
    const lineIdx = findLineIndex(start);
    matches.push({
      index: matches.length,
      start,
      end,
      line: lineIdx + 1,
      column: start - lineStarts[lineIdx] + 1,
      matchText,
      lineText: getLineText(lineIdx),
    });
    if (matches.length >= maxMatches) break;
  }

  return { matches, error: null };
}

export function replaceSingleMatchInText(
  text: string,
  match: TextMatch,
  query: string,
  replaceWith: string,
  options: FindReplaceOptions,
): string {
  let replacement = replaceWith;
  if (options.useRegex) {
    const { regex } = buildSearchRegex(query, options, false);
    if (regex) {
      replacement = match.matchText.replace(regex, replaceWith);
    }
  }
  return text.slice(0, match.start) + replacement + text.slice(match.end);
}

export function replaceAllMatchesInText(
  text: string,
  query: string,
  replaceWith: string,
  options: FindReplaceOptions,
): { nextText: string; count: number; error: string | null } {
  if (!query) {
    return { nextText: text, count: 0, error: null };
  }
  const { regex, error } = buildSearchRegex(query, options, true);
  if (error || !regex) {
    return { nextText: text, count: 0, error };
  }

  let count = 0;
  const nextText = text.replace(regex, (...args) => {
    const matched = args[0] as string;
    if (matched.length === 0) {
      return '';
    }
    count += 1;
    if (!options.useRegex) {
      return replaceWith;
    }
    const single = buildSearchRegex(query, options, false).regex;
    return single ? matched.replace(single, replaceWith) : replaceWith;
  });

  return { nextText, count, error: null };
}
