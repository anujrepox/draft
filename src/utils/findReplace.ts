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

  const lineStarts: number[] = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      lineStarts.push(i + 1);
    }
  }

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
