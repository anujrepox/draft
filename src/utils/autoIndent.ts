import { CodeLanguage } from './syntaxHighlight';

export const INDENT_UNIT = '  ';

const MARKUP_LANGUAGES = new Set<CodeLanguage>([
  'html',
  'xml',
  'svg',
  'javascript',
  'typescript',
]);

const BRACE_LANGUAGES = new Set<CodeLanguage>([
  'css',
  'javascript',
  'typescript',
  'json',
  'c',
  'cpp',
  'java',
  'shell',
]);

const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function getCommentPrefixes(language: CodeLanguage): string[] {
  switch (language) {
    case 'python':
    case 'yaml':
    case 'shell':
      return ['#'];
    case 'sql':
      return ['--'];
    case 'javascript':
    case 'typescript':
    case 'c':
    case 'cpp':
    case 'java':
    case 'css':
    case 'json':
      return ['//'];
    default:
      return [];
  }
}

function stripTrailingLineComment(line: string, prefixes: string[]): string {
  if (prefixes.length === 0) return line;
  let quote: '"' | "'" | '`' | null = null;
  let escaped = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== null) {
      escaped = true;
      continue;
    }
    if (quote !== null) {
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    for (const prefix of prefixes) {
      if (line.startsWith(prefix, i)) {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

function dedentString(indent: string): string {
  if (indent.endsWith(INDENT_UNIT)) return indent.slice(0, -INDENT_UNIT.length);
  if (indent.endsWith('\t') || indent.endsWith(' ')) return indent.slice(0, -1);
  return indent;
}

export function applyTabIndentation(params: {
  value: string;
  selectionStart: number;
  selectionEnd: number;
  shiftKey: boolean;
}): {
  nextValue: string;
  nextSelectionStart: number;
  nextSelectionEnd: number;
} {
  const { value, selectionStart, selectionEnd, shiftKey } = params;

  if (selectionStart === selectionEnd && !shiftKey) {
    return {
      nextValue: value.slice(0, selectionStart) + INDENT_UNIT + value.slice(selectionEnd),
      nextSelectionStart: selectionStart + INDENT_UNIT.length,
      nextSelectionEnd: selectionStart + INDENT_UNIT.length,
    };
  }

  const blockStart = value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const effectiveEnd =
    selectionEnd > selectionStart && value[selectionEnd - 1] === '\n'
      ? selectionEnd - 1
      : selectionEnd;
  const lineEndBreak = value.indexOf('\n', effectiveEnd);
  const blockEnd = lineEndBreak === -1 ? value.length : lineEndBreak;
  const block = value.slice(blockStart, blockEnd);
  const lines = block.split('\n');

  if (!shiftKey) {
    const updatedLines = lines.map((line) =>
      line.length > 0 || lines.length === 1 ? INDENT_UNIT + line : line,
    );
    const updatedBlock = updatedLines.join('\n');
    const addedFirst = updatedLines[0].length - lines[0].length;
    const totalAdded = updatedBlock.length - block.length;
    return {
      nextValue: value.slice(0, blockStart) + updatedBlock + value.slice(blockEnd),
      nextSelectionStart: selectionStart + addedFirst,
      nextSelectionEnd: selectionEnd + totalAdded,
    };
  }

  let removedFirst = 0;
  let totalRemoved = 0;
  const updatedLines = lines.map((line, idx) => {
    let removeCount = 0;
    if (line.startsWith('\t')) {
      removeCount = 1;
    } else {
      const spaceMatch = line.match(/^ {1,2}/);
      removeCount = spaceMatch ? spaceMatch[0].length : 0;
    }
    if (idx === 0) removedFirst = removeCount;
    totalRemoved += removeCount;
    return line.slice(removeCount);
  });

  const updatedBlock = updatedLines.join('\n');
  const nextStart = Math.max(blockStart, selectionStart - removedFirst);
  const nextEnd = Math.max(nextStart, selectionEnd - totalRemoved);
  return {
    nextValue: value.slice(0, blockStart) + updatedBlock + value.slice(blockEnd),
    nextSelectionStart: nextStart,
    nextSelectionEnd: nextEnd,
  };
}

export function applyEnterAutoIndent(params: {
  value: string;
  selectionStart: number;
  selectionEnd: number;
  language: CodeLanguage;
}): {
  nextValue: string;
  nextCursor: number;
} {
  const { value, selectionStart, selectionEnd, language } = params;
  const lineStart = value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const lineBeforeCaret = value.slice(lineStart, selectionStart);
  const baseIndent = lineBeforeCaret.match(/^[ \t]*/)?.[0] ?? '';

  const afterCaret = value.slice(selectionEnd);
  const afterNewlineIdx = afterCaret.indexOf('\n');
  const restOfLine = afterNewlineIdx === -1 ? afterCaret : afterCaret.slice(0, afterNewlineIdx);
  const trimmedAfter = restOfLine.trimStart();
  const nextCharAfter = trimmedAfter.charAt(0);
  const trailingSpaceCount = restOfLine.length - trimmedAfter.length;

  // Markdown smart list / checklist / blockquote continuation
  if (language === 'markdown' && restOfLine.trim().length === 0) {
    const taskMatch = lineBeforeCaret.match(/^([ \t]*)([-*+]\s+\[[ xX]\]\s+)(.*)$/);
    if (taskMatch) {
      const [, indent, prefix, content] = taskMatch;
      if (!content.trim()) {
        return {
          nextValue: value.slice(0, lineStart) + indent + value.slice(selectionEnd),
          nextCursor: lineStart + indent.length,
        };
      }
      const nextPrefix = prefix.replace(/\[[xX]\]/, '[ ]');
      const insertion = `\n${indent}${nextPrefix}`;
      return {
        nextValue: value.slice(0, selectionStart) + insertion + value.slice(selectionEnd),
        nextCursor: selectionStart + insertion.length,
      };
    }

    const bulletMatch = lineBeforeCaret.match(/^([ \t]*)([-*+]\s+)(.*)$/);
    if (bulletMatch) {
      const [, indent, prefix, content] = bulletMatch;
      if (!content.trim()) {
        return {
          nextValue: value.slice(0, lineStart) + indent + value.slice(selectionEnd),
          nextCursor: lineStart + indent.length,
        };
      }
      const insertion = `\n${indent}${prefix}`;
      return {
        nextValue: value.slice(0, selectionStart) + insertion + value.slice(selectionEnd),
        nextCursor: selectionStart + insertion.length,
      };
    }

    const orderedMatch = lineBeforeCaret.match(/^([ \t]*)(\d+)(\.\s+)(.*)$/);
    if (orderedMatch) {
      const [, indent, numStr, sep, content] = orderedMatch;
      if (!content.trim()) {
        return {
          nextValue: value.slice(0, lineStart) + indent + value.slice(selectionEnd),
          nextCursor: lineStart + indent.length,
        };
      }
      const nextNum = Number(numStr) + 1;
      const insertion = `\n${indent}${nextNum}${sep}`;
      return {
        nextValue: value.slice(0, selectionStart) + insertion + value.slice(selectionEnd),
        nextCursor: selectionStart + insertion.length,
      };
    }

    const quoteMatch = lineBeforeCaret.match(/^([ \t]*>\s*)(.*)$/);
    if (quoteMatch) {
      const [, prefix, content] = quoteMatch;
      if (!content.trim()) {
        return {
          nextValue: value.slice(0, lineStart) + value.slice(selectionEnd),
          nextCursor: lineStart,
        };
      }
      const insertion = `\n${prefix}`;
      return {
        nextValue: value.slice(0, selectionStart) + insertion + value.slice(selectionEnd),
        nextCursor: selectionStart + insertion.length,
      };
    }
  }

  const codeWithoutComment = stripTrailingLineComment(
    lineBeforeCaret,
    getCommentPrefixes(language),
  ).trimEnd();
  const trimmedCode = codeWithoutComment.trim();
  const lastChar = codeWithoutComment.slice(-1);

  // Opening HTML / XML / SVG / JSX tag detection
  const isMarkupCapable = MARKUP_LANGUAGES.has(language);
  const openTagMatch = isMarkupCapable
    ? codeWithoutComment.match(/<([a-zA-Z][\w:-]*)(?:\s[^<>]*)?>$/)
    : null;
  const isOpeningHtmlTag = Boolean(
    openTagMatch &&
      !codeWithoutComment.endsWith('/>') &&
      (language === 'xml' ||
        language === 'svg' ||
        !VOID_HTML_TAGS.has(openTagMatch[1].toLowerCase())),
  );

  const isBracePair =
    (lastChar === '{' && nextCharAfter === '}') ||
    (lastChar === '(' && nextCharAfter === ')') ||
    (lastChar === '[' && nextCharAfter === ']');

  const isHtmlTagPair = Boolean(
    isOpeningHtmlTag &&
      openTagMatch &&
      new RegExp(`^</${openTagMatch[1]}\\s*>`, 'i').test(trimmedAfter),
  );

  if (isBracePair || isHtmlTagPair) {
    const innerIndent = baseIndent + INDENT_UNIT;
    return {
      nextValue:
        value.slice(0, selectionStart) +
        '\n' +
        innerIndent +
        '\n' +
        baseIndent +
        value.slice(selectionEnd + trailingSpaceCount),
      nextCursor: selectionStart + 1 + innerIndent.length,
    };
  }

  let shouldIncreaseIndent =
    lastChar === '{' ||
    lastChar === '(' ||
    lastChar === '[' ||
    isOpeningHtmlTag;

  if (!shouldIncreaseIndent && (language === 'python' || language === 'yaml')) {
    if (lastChar === ':' && trimmedCode.length > 0) {
      shouldIncreaseIndent = true;
    }
  }

  if (
    !shouldIncreaseIndent &&
    (language === 'javascript' ||
      language === 'typescript' ||
      language === 'c' ||
      language === 'cpp')
  ) {
    if (/^(case\b.*|default)\s*:$/.test(trimmedCode)) {
      shouldIncreaseIndent = true;
    } else if (
      (language === 'c' || language === 'cpp') &&
      /^(public|private|protected)\s*:$/.test(trimmedCode)
    ) {
      shouldIncreaseIndent = true;
    } else if (
      (language === 'javascript' || language === 'typescript') &&
      codeWithoutComment.endsWith('=>')
    ) {
      shouldIncreaseIndent = true;
    }
  }

  if (!shouldIncreaseIndent && language === 'sql') {
    if (/\b(BEGIN|CASE|THEN|ELSE|LOOP|DO)\s*$/i.test(trimmedCode)) {
      shouldIncreaseIndent = true;
    }
  }

  if (!shouldIncreaseIndent && language === 'shell') {
    if (/\b(then|do|else|elif\b.*\bthen)\s*$/i.test(trimmedCode)) {
      shouldIncreaseIndent = true;
    } else if (trimmedCode.endsWith('\\')) {
      const prevLineEnd = lineStart > 0 ? lineStart - 1 : -1;
      const prevLineStart = prevLineEnd > 0 ? value.lastIndexOf('\n', prevLineEnd - 1) + 1 : 0;
      const prevLine = prevLineEnd >= 0 ? value.slice(prevLineStart, prevLineEnd).trimEnd() : '';
      if (!prevLine.endsWith('\\')) {
        shouldIncreaseIndent = true;
      }
    }
  }

  // Python auto-outdent after block-exiting statement (return / pass / break / continue / raise)
  if (
    !shouldIncreaseIndent &&
    language === 'python' &&
    baseIndent.length > 0 &&
    /^(return|pass|break|continue|raise)\b/.test(trimmedCode)
  ) {
    const outdented = dedentString(baseIndent);
    return {
      nextValue: value.slice(0, selectionStart) + '\n' + outdented + value.slice(selectionEnd),
      nextCursor: selectionStart + 1 + outdented.length,
    };
  }

  const nextIndent = shouldIncreaseIndent ? baseIndent + INDENT_UNIT : baseIndent;
  return {
    nextValue: value.slice(0, selectionStart) + '\n' + nextIndent + value.slice(selectionEnd),
    nextCursor: selectionStart + 1 + nextIndent.length,
  };
}

export function applyClosingAutoDedent(params: {
  value: string;
  selectionStart: number;
  selectionEnd: number;
  key: string;
  language: CodeLanguage;
}): {
  nextValue: string;
  nextCursor: number;
} | null {
  const { value, selectionStart, selectionEnd, key, language } = params;
  if (selectionStart !== selectionEnd) return null;

  const lineStart = value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const lineBeforeCaret = value.slice(lineStart, selectionStart);

  if (
    (key === '}' || key === ']' || key === ')') &&
    (BRACE_LANGUAGES.has(language) || language === 'python' || language === 'sql' || language === 'yaml' || key !== '}') &&
    /^[ \t]+$/.test(lineBeforeCaret)
  ) {
    const dedented = dedentString(lineBeforeCaret);
    if (dedented.length === lineBeforeCaret.length) return null;
    return {
      nextValue: value.slice(0, lineStart) + dedented + key + value.slice(selectionEnd),
      nextCursor: lineStart + dedented.length + 1,
    };
  }

  if (key === '/' && MARKUP_LANGUAGES.has(language) && /^[ \t]+<$/.test(lineBeforeCaret)) {
    const indentOnly = lineBeforeCaret.slice(0, -1);
    const dedented = dedentString(indentOnly);
    if (dedented.length === indentOnly.length) return null;
    return {
      nextValue: value.slice(0, lineStart) + dedented + '</' + value.slice(selectionEnd),
      nextCursor: lineStart + dedented.length + 2,
    };
  }

  return null;
}
