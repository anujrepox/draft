import React, { useDeferredValue, useMemo, useRef } from 'react';
import {
  Eye,
  EyeOff,
  ArrowDown,
  X,
  Code2,
  SquareFunction,
  Box,
  Braces,
  SlidersHorizontal,
  Tag,
  Hash,
} from 'lucide-react';
import { FileLiveDiffState, LiveDiffDeletionInfo, LiveDiffLineInfo } from '../types';
import { TextMatch } from '../utils/findReplace';
import { summarizeFileLiveDiff } from '../utils/lineDiff';
import {
  CompletionContext,
  CodeCompletionItem,
  CompletionKind,
  applyCompletionToCode,
  extractDocumentSymbols,
  getCodeCompletions,
} from '../utils/codeSuggestions';
import {
  CodeLanguage,
  TokenType,
  detectCodeLanguage,
  formatLanguageLabel,
  languageFromFilePath,
  tokenizeCode,
} from '../utils/syntaxHighlight';
import {
  applyClosingAutoDedent,
  applyEnterAutoIndent,
  applyTabIndentation,
} from '../utils/autoIndent';

interface CodeEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  fileName?: string;
  languageHint?: CodeLanguage;
  ariaLabel?: string;
  placeholder?: string;
  readOnly?: boolean;
  liveDiff?: FileLiveDiffState;
  onClearLiveDiff?: () => void;
  focusLineRequest?: {
    line: number;
    column?: number;
    tone?: 'diff' | 'error';
    nonce: number;
  } | null;
  searchMatches?: TextMatch[];
  activeSearchMatchIndex?: number;
  focusSearchRequest?: {
    line: number;
    start: number;
    end: number;
    focusTextarea?: boolean;
    nonce: number;
  } | null;
  onUndo?: () => boolean | void;
  onRedo?: () => boolean | void;
  pitchBlack?: boolean;
  colorTemplate?: CodeColorTemplateId;
  className?: string;
  minHeightClass?: string;
}

export type CodeColorTemplateId = 'default' | 'dracula' | 'nord' | 'amber' | 'monochrome';

export interface CodeColorTemplateOption {
  id: CodeColorTemplateId;
  label: string;
  swatches: [string, string, string];
  tokens: Record<TokenType, string>;
}

const BASE_TOKEN_CLASSES: Record<TokenType, string> = {
  plain: 'text-zinc-900 dark:text-zinc-100',
  comment: 'text-zinc-400 dark:text-zinc-500 italic',
  tag: 'text-orange-700 dark:text-orange-400',
  bracket: 'text-zinc-500 dark:text-zinc-400',
  attr: 'text-amber-700 dark:text-amber-300',
  string: 'text-emerald-700 dark:text-emerald-400',
  keyword: 'text-purple-700 dark:text-violet-400',
  property: 'text-sky-700 dark:text-cyan-300',
  selector: 'text-sky-700 dark:text-sky-400',
  number: 'text-teal-700 dark:text-teal-300',
  function: 'text-indigo-700 dark:text-amber-200',
  operator: 'text-zinc-600 dark:text-zinc-400',
};

export const CODE_COLOR_TEMPLATES: CodeColorTemplateOption[] = [
  {
    id: 'default',
    label: 'Studio Classic',
    swatches: ['#a78bfa', '#34d399', '#fde68a'],
    tokens: BASE_TOKEN_CLASSES,
  },
  {
    id: 'dracula',
    label: 'Dracula Glow',
    swatches: ['#f472b6', '#22d3ee', '#fde047'],
    tokens: {
      plain: 'text-zinc-900 dark:text-zinc-100',
      comment: 'text-slate-400 dark:text-slate-500 italic',
      tag: 'text-cyan-700 dark:text-cyan-300',
      bracket: 'text-zinc-500 dark:text-zinc-400',
      attr: 'text-emerald-700 dark:text-emerald-300',
      string: 'text-amber-700 dark:text-yellow-300',
      keyword: 'text-pink-700 dark:text-pink-400',
      property: 'text-sky-700 dark:text-cyan-300',
      selector: 'text-teal-700 dark:text-emerald-300',
      number: 'text-purple-700 dark:text-purple-400',
      function: 'text-emerald-700 dark:text-emerald-300',
      operator: 'text-pink-600 dark:text-pink-300',
    },
  },
  {
    id: 'nord',
    label: 'Arctic Frost',
    swatches: ['#38bdf8', '#2dd4bf', '#a3e635'],
    tokens: {
      plain: 'text-slate-900 dark:text-slate-100',
      comment: 'text-slate-400 dark:text-slate-500 italic',
      tag: 'text-sky-700 dark:text-sky-300',
      bracket: 'text-slate-500 dark:text-slate-400',
      attr: 'text-teal-700 dark:text-teal-300',
      string: 'text-lime-700 dark:text-lime-300',
      keyword: 'text-blue-700 dark:text-sky-400',
      property: 'text-cyan-700 dark:text-cyan-300',
      selector: 'text-indigo-700 dark:text-indigo-300',
      number: 'text-violet-700 dark:text-violet-300',
      function: 'text-cyan-700 dark:text-cyan-200',
      operator: 'text-sky-600 dark:text-sky-300',
    },
  },
  {
    id: 'amber',
    label: 'Warm Amber',
    swatches: ['#fb7185', '#f59e0b', '#fb923c'],
    tokens: {
      plain: 'text-stone-900 dark:text-stone-100',
      comment: 'text-stone-400 dark:text-stone-500 italic',
      tag: 'text-rose-700 dark:text-rose-400',
      bracket: 'text-stone-500 dark:text-stone-400',
      attr: 'text-amber-700 dark:text-amber-300',
      string: 'text-lime-700 dark:text-lime-300',
      keyword: 'text-rose-700 dark:text-rose-400',
      property: 'text-orange-700 dark:text-orange-300',
      selector: 'text-amber-700 dark:text-amber-300',
      number: 'text-fuchsia-700 dark:text-fuchsia-300',
      function: 'text-amber-600 dark:text-amber-300',
      operator: 'text-orange-700 dark:text-orange-300',
    },
  },
  {
    id: 'monochrome',
    label: 'Monochrome Ink',
    swatches: ['#ffffff', '#a1a1aa', '#52525b'],
    tokens: {
      plain: 'text-zinc-900 dark:text-zinc-100',
      comment: 'text-zinc-400 dark:text-zinc-600 italic',
      tag: 'text-zinc-950 dark:text-white font-semibold',
      bracket: 'text-zinc-500 dark:text-zinc-500',
      attr: 'text-zinc-700 dark:text-zinc-300',
      string: 'text-zinc-500 dark:text-zinc-400',
      keyword: 'text-zinc-950 dark:text-white font-semibold',
      property: 'text-zinc-700 dark:text-zinc-300',
      selector: 'text-zinc-900 dark:text-zinc-100 font-medium',
      number: 'text-zinc-800 dark:text-zinc-200',
      function: 'text-zinc-950 dark:text-white underline decoration-zinc-400/50 dark:decoration-zinc-600/70 underline-offset-4',
      operator: 'text-zinc-500 dark:text-zinc-400',
    },
  },
];

const LANGUAGE_TOKEN_OVERRIDES: Partial<Record<CodeLanguage, Partial<Record<TokenType, string>>>> = {
  html: {
    tag: 'text-orange-700 dark:text-orange-400',
    attr: 'text-amber-700 dark:text-amber-300',
    string: 'text-emerald-700 dark:text-emerald-400',
    keyword: 'text-rose-700 dark:text-rose-400',
  },
  xml: {
    tag: 'text-orange-700 dark:text-orange-400',
    attr: 'text-amber-700 dark:text-amber-300',
    string: 'text-emerald-700 dark:text-emerald-400',
  },
  svg: {
    tag: 'text-emerald-700 dark:text-emerald-400',
    attr: 'text-sky-700 dark:text-sky-300',
    string: 'text-amber-700 dark:text-amber-300',
  },
  css: {
    selector: 'text-sky-700 dark:text-sky-400',
    property: 'text-cyan-700 dark:text-cyan-300',
    keyword: 'text-pink-700 dark:text-pink-400',
    number: 'text-teal-700 dark:text-emerald-300',
    function: 'text-indigo-700 dark:text-indigo-300',
    string: 'text-amber-700 dark:text-amber-300',
  },
  javascript: {
    keyword: 'text-purple-700 dark:text-violet-400',
    function: 'text-amber-700 dark:text-amber-300',
    string: 'text-emerald-700 dark:text-emerald-400',
    property: 'text-sky-700 dark:text-sky-300',
    number: 'text-orange-600 dark:text-orange-300',
    tag: 'text-rose-700 dark:text-rose-400',
  },
  typescript: {
    keyword: 'text-blue-700 dark:text-blue-400',
    tag: 'text-cyan-700 dark:text-cyan-300',
    function: 'text-indigo-700 dark:text-indigo-300',
    string: 'text-emerald-700 dark:text-emerald-400',
    property: 'text-sky-700 dark:text-sky-300',
    attr: 'text-amber-700 dark:text-amber-300',
    number: 'text-teal-700 dark:text-teal-300',
  },
  json: {
    attr: 'text-amber-700 dark:text-amber-300',
    string: 'text-emerald-700 dark:text-emerald-400',
    number: 'text-sky-700 dark:text-sky-400',
    keyword: 'text-rose-700 dark:text-rose-400',
  },
  python: {
    keyword: 'text-teal-700 dark:text-teal-300',
    function: 'text-blue-700 dark:text-sky-400',
    string: 'text-amber-700 dark:text-amber-300',
    tag: 'text-cyan-700 dark:text-cyan-300',
    attr: 'text-violet-700 dark:text-violet-400',
    number: 'text-orange-600 dark:text-orange-300',
  },
  c: {
    keyword: 'text-blue-700 dark:text-blue-400',
    tag: 'text-cyan-700 dark:text-cyan-300',
    function: 'text-indigo-700 dark:text-amber-200',
    string: 'text-emerald-700 dark:text-emerald-400',
    property: 'text-sky-700 dark:text-sky-300',
    attr: 'text-amber-700 dark:text-amber-300',
    number: 'text-teal-700 dark:text-teal-300',
  },
  cpp: {
    keyword: 'text-indigo-700 dark:text-violet-400',
    tag: 'text-cyan-700 dark:text-cyan-300',
    function: 'text-blue-700 dark:text-amber-200',
    string: 'text-emerald-700 dark:text-emerald-400',
    property: 'text-sky-700 dark:text-sky-300',
    attr: 'text-amber-700 dark:text-amber-300',
    number: 'text-teal-700 dark:text-teal-300',
  },
  java: {
    keyword: 'text-orange-700 dark:text-orange-400',
    tag: 'text-cyan-700 dark:text-cyan-300',
    function: 'text-blue-700 dark:text-amber-200',
    string: 'text-emerald-700 dark:text-emerald-400',
    property: 'text-sky-700 dark:text-sky-300',
    attr: 'text-amber-700 dark:text-amber-300',
    number: 'text-teal-700 dark:text-teal-300',
  },
  markdown: {
    keyword: 'text-indigo-700 dark:text-indigo-300 font-semibold',
    string: 'text-emerald-700 dark:text-emerald-400',
    tag: 'text-blue-700 dark:text-sky-400',
    attr: 'text-amber-700 dark:text-amber-300',
    property: 'text-zinc-950 dark:text-white font-semibold',
  },
  yaml: {
    attr: 'text-violet-700 dark:text-violet-400',
    string: 'text-emerald-700 dark:text-emerald-400',
    keyword: 'text-blue-700 dark:text-sky-400',
    number: 'text-amber-700 dark:text-amber-300',
  },
  sql: {
    keyword: 'text-blue-700 dark:text-sky-400 font-medium',
    string: 'text-emerald-700 dark:text-emerald-400',
    function: 'text-indigo-700 dark:text-violet-300',
    number: 'text-amber-700 dark:text-amber-300',
  },
  shell: {
    keyword: 'text-emerald-700 dark:text-emerald-400',
    attr: 'text-cyan-700 dark:text-cyan-300',
    property: 'text-sky-700 dark:text-sky-300',
    string: 'text-amber-700 dark:text-amber-300',
  },
  text: {
    plain: 'text-zinc-800 dark:text-zinc-200',
  },
};

const LANGUAGE_ACCENT_LABELS: Record<CodeLanguage, string> = {
  html: 'text-orange-700 dark:text-orange-400',
  xml: 'text-orange-700 dark:text-orange-400',
  svg: 'text-emerald-700 dark:text-emerald-400',
  css: 'text-sky-700 dark:text-sky-400',
  javascript: 'text-amber-700 dark:text-amber-300',
  typescript: 'text-blue-700 dark:text-blue-400',
  json: 'text-amber-700 dark:text-amber-300',
  python: 'text-teal-700 dark:text-teal-300',
  c: 'text-blue-700 dark:text-blue-400',
  cpp: 'text-indigo-700 dark:text-indigo-300',
  java: 'text-orange-700 dark:text-orange-400',
  markdown: 'text-indigo-700 dark:text-indigo-300',
  yaml: 'text-violet-700 dark:text-violet-400',
  sql: 'text-blue-700 dark:text-sky-400',
  shell: 'text-emerald-700 dark:text-emerald-400',
  text: 'text-zinc-700 dark:text-zinc-300',
};

const MONO_SYNC_STYLE: React.CSSProperties = {
  fontVariantLigatures: 'none',
  fontFeatureSettings: '"liga" 0, "calt" 0',
  tabSize: 2,
};

const LINE_HEIGHT_PX = 22;
const EDITOR_PAD_TOP_PX = 16;

function renderCompletionIcon(kind: CompletionKind, isSelected: boolean) {
  const tone = isSelected
    ? 'text-zinc-700 dark:text-zinc-200'
    : 'text-zinc-400 dark:text-zinc-500';
  const cls = `w-3.5 h-3.5 shrink-0 ${tone}`;
  switch (kind) {
    case 'function':
      return <SquareFunction className={cls} />;
    case 'type':
      return <Box className={cls} />;
    case 'property':
      return <SlidersHorizontal className={cls} />;
    case 'tag':
      return <Tag className={cls} />;
    case 'symbol':
      return <Hash className={cls} />;
    case 'snippet':
      return <Code2 className={cls} />;
    case 'keyword':
    default:
      return <Braces className={cls} />;
  }
}

function formatRelativeAgo(tsMs: number): string {
  const sec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (sec < 8) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  return `${hrs}h ago`;
}

const CodeEditorInner: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  fileName,
  languageHint = 'html',
  ariaLabel = 'Source code editor',
  placeholder = 'Write or paste code here...',
  readOnly = false,
  liveDiff,
  onClearLiveDiff,
  focusLineRequest = null,
  searchMatches,
  activeSearchMatchIndex = -1,
  focusSearchRequest = null,
  onUndo,
  onRedo,
  pitchBlack = false,
  colorTemplate = 'default',
  className = '',
  minHeightClass = 'min-h-[260px]',
}) => {
  const editorScrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const wheelAnimRef = useRef<{
    rafId: number | null;
    currentTop: number;
    currentLeft: number;
    targetTop: number;
    targetLeft: number;
    lastTime: number;
    lastWrittenTop: number;
    lastWrittenLeft: number;
    active: boolean;
  }>({
    rafId: null,
    currentTop: 0,
    currentLeft: 0,
    targetTop: 0,
    targetLeft: 0,
    lastTime: 0,
    lastWrittenTop: 0,
    lastWrittenLeft: 0,
    active: false,
  });
  const [overrideLang, setOverrideLang] = React.useState<'auto' | CodeLanguage>('auto');
  const [showLiveDiff, setShowLiveDiff] = React.useState(true);
  const [hoveredDiffTarget, setHoveredDiffTarget] = React.useState<number | null>(null);
  const [pinnedDiffTarget, setPinnedDiffTarget] = React.useState<number | null>(null);
  const [focusedErrorLine, setFocusedErrorLine] = React.useState<number | null>(null);
  const [jumpCursorIdx, setJumpCursorIdx] = React.useState(0);
  const [autoSuggestEnabled, setAutoSuggestEnabled] = React.useState(true);
  const [completionState, setCompletionState] = React.useState<{
    context: CompletionContext;
    selectedIndex: number;
    line: number;
    col: number;
  } | null>(null);
  const isComposingRef = useRef(false);
  const charWidthRef = useRef(7.8);

  const pathResolution = useMemo(
    () => (fileName ? languageFromFilePath(fileName) : null),
    [fileName],
  );

  const dragScrollRef = useRef<{
    dragging: boolean;
    clientX: number;
    clientY: number;
    rafId: number | null;
    lastTime: number;
  }>({
    dragging: false,
    clientX: 0,
    clientY: 0,
    rafId: null,
    lastTime: 0,
  });

  React.useEffect(() => {
    setOverrideLang('auto');
    setHoveredDiffTarget(null);
    setPinnedDiffTarget(null);
    setJumpCursorIdx(0);
    setCompletionState(null);
    if (wheelAnimRef.current.rafId !== null) {
      window.cancelAnimationFrame(wheelAnimRef.current.rafId);
      wheelAnimRef.current.rafId = null;
    }
    wheelAnimRef.current.active = false;
    wheelAnimRef.current.currentTop = 0;
    wheelAnimRef.current.currentLeft = 0;
    wheelAnimRef.current.targetTop = 0;
    wheelAnimRef.current.targetLeft = 0;
    if (editorScrollRef.current) {
      editorScrollRef.current.scrollTop = 0;
      editorScrollRef.current.scrollLeft = 0;
    }
  }, [fileName, languageHint]);

  React.useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    try {
      const style = window.getComputedStyle(ta);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const measured = ctx.measureText('MMMMMMMMMM').width / 10;
        if (measured > 4 && measured < 20) {
          charWidthRef.current = measured;
        }
      }
    } catch {
      // ignore measurement error, keep 7.8px fallback
    }
  }, []);

  React.useEffect(() => {
    return () => {
      if (wheelAnimRef.current.rafId !== null) {
        window.cancelAnimationFrame(wheelAnimRef.current.rafId);
      }
      if (dragScrollRef.current.rafId !== null) {
        window.cancelAnimationFrame(dragScrollRef.current.rafId);
      }
    };
  }, []);

  const effectiveHint: CodeLanguage =
    pathResolution && pathResolution.hasKnownExtension ? pathResolution.language : languageHint;
  const lockToExtension = Boolean(pathResolution?.hasKnownExtension);

  const detected = useMemo(
    () => detectCodeLanguage(value, effectiveHint, lockToExtension),
    [value, effectiveHint, lockToExtension],
  );

  const activeLanguage: CodeLanguage =
    overrideLang === 'auto' ? detected.language : overrideLang;

  const deferredValueForSymbols = useDeferredValue(value);
  const documentSymbols = useMemo(
    () =>
      autoSuggestEnabled && !readOnly && deferredValueForSymbols.length <= 120_000
        ? extractDocumentSymbols(deferredValueForSymbols)
        : [],
    [deferredValueForSymbols, autoSuggestEnabled, readOnly],
  );

  const refreshCompletions = (
    nextCode: string,
    cursorIdx: number,
    forceManual = false,
  ) => {
    if (!autoSuggestEnabled || readOnly) {
      setCompletionState(null);
      return;
    }
    const ctx = getCodeCompletions({
      code: nextCode,
      cursorIndex: cursorIdx,
      language: activeLanguage,
      documentSymbols,
      forceManual,
    });
    if (!ctx) {
      setCompletionState(null);
      return;
    }
    const before = nextCode.slice(0, cursorIdx);
    const linesBefore = before.split('\n');
    const line = Math.max(0, linesBefore.length - 1);
    const col = linesBefore[line]?.length ?? 0;
    setCompletionState((prev) => ({
      context: ctx,
      selectedIndex:
        prev && prev.selectedIndex < ctx.items.length ? prev.selectedIndex : 0,
      line,
      col,
    }));
  };

  const acceptCompletion = (item: CodeCompletionItem) => {
    if (!completionState || readOnly) return;
    const { nextCode, nextCursor } = applyCompletionToCode(
      value,
      completionState.context,
      item,
    );
    setCompletionState(null);
    onChange(nextCode);
    window.requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (ta) {
        ta.focus({ preventScroll: true });
        ta.selectionStart = nextCursor;
        ta.selectionEnd = nextCursor;
        keepCaretVisible(nextCode, false);
      }
    });
  };

  const tokenClasses = useMemo(() => {
    if (colorTemplate !== 'default') {
      const matched = CODE_COLOR_TEMPLATES.find((t) => t.id === colorTemplate);
      if (matched) return matched.tokens;
    }
    const overrides = LANGUAGE_TOKEN_OVERRIDES[activeLanguage];
    if (!overrides) return BASE_TOKEN_CLASSES;
    return { ...BASE_TOKEN_CLASSES, ...overrides };
  }, [activeLanguage, colorTemplate]);

  const isHugeFile = value.length > 160_000;
  const tokens = useMemo(
    () => (isHugeFile ? [] : tokenizeCode(value, activeLanguage)),
    [value, activeLanguage, isHugeFile],
  );

  const renderedTokenNodes = useMemo(
    () =>
      isHugeFile ? (
        <span className={tokenClasses.plain}>{value}</span>
      ) : (
        tokens.map((token, idx) => (
          <span key={idx} className={tokenClasses[token.type]}>
            {token.value}
          </span>
        ))
      ),
    [isHugeFile, value, tokens, tokenClasses],
  );

  const linesArray = useMemo(() => (value ? value.split('\n') : ['']), [value]);
  const lineCount = linesArray.length;

  const diffLinesMap = liveDiff?.lines || {};
  const diffDeletionsMap = liveDiff?.deletions || {};
  const diffSummary = useMemo(() => summarizeFileLiveDiff(liveDiff), [liveDiff]);
  const hasAnyLiveDiff =
    diffSummary.totalLinesHighlighted > 0 || diffSummary.deletedLineCount > 0;

  const sortedChangedLineNums = useMemo(() => {
    const nums = new Set<number>();
    for (const k of Object.keys(diffLinesMap)) {
      nums.add(Number(k));
    }
    for (const k of Object.keys(diffDeletionsMap)) {
      const anchor = Number(k);
      nums.add(anchor === 0 ? 1 : anchor);
    }
    return Array.from(nums).sort((a, b) => a - b);
  }, [diffLinesMap, diffDeletionsMap]);

  const startSmoothScrollTo = (
    nextTargetTop: number,
    nextTargetLeft: number,
    speed = 16,
  ) => {
    const scroller = editorScrollRef.current;
    if (!scroller) return;

    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const clampedTop = Math.max(0, Math.min(maxTop, nextTargetTop));
    const clampedLeft = Math.max(0, Math.min(maxLeft, nextTargetLeft));

    const anim = wheelAnimRef.current;
    if (!anim.active) {
      anim.currentTop = scroller.scrollTop;
      anim.currentLeft = scroller.scrollLeft;
      anim.lastWrittenTop = scroller.scrollTop;
      anim.lastWrittenLeft = scroller.scrollLeft;
      anim.lastTime = performance.now();
    }

    anim.targetTop = clampedTop;
    anim.targetLeft = clampedLeft;
    anim.active = true;

    if (anim.rafId === null) {
      const step = (now: number) => {
        const el = editorScrollRef.current;
        if (!el || !anim.active) {
          anim.rafId = null;
          anim.active = false;
          return;
        }

        // Yield cleanly if user manually dragged the scrollbar thumb
        if (
          Math.abs(el.scrollTop - anim.lastWrittenTop) > 18 ||
          Math.abs(el.scrollLeft - anim.lastWrittenLeft) > 18
        ) {
          anim.active = false;
          anim.rafId = null;
          anim.currentTop = el.scrollTop;
          anim.currentLeft = el.scrollLeft;
          anim.targetTop = el.scrollTop;
          anim.targetLeft = el.scrollLeft;
          return;
        }

        const dt = Math.min(0.05, Math.max(0.001, (now - anim.lastTime) / 1000));
        anim.lastTime = now;

        const diffTop = anim.targetTop - anim.currentTop;
        const diffLeft = anim.targetLeft - anim.currentLeft;

        if (Math.abs(diffTop) < 0.35 && Math.abs(diffLeft) < 0.35) {
          el.scrollTop = anim.targetTop;
          el.scrollLeft = anim.targetLeft;
          anim.currentTop = anim.targetTop;
          anim.currentLeft = anim.targetLeft;
          anim.lastWrittenTop = el.scrollTop;
          anim.lastWrittenLeft = el.scrollLeft;
          anim.active = false;
          anim.rafId = null;
          return;
        }

        const factor = 1 - Math.exp(-speed * dt);
        anim.currentTop += diffTop * factor;
        anim.currentLeft += diffLeft * factor;
        el.scrollTop = anim.currentTop;
        el.scrollLeft = anim.currentLeft;
        anim.lastWrittenTop = el.scrollTop;
        anim.lastWrittenLeft = el.scrollLeft;
        anim.rafId = window.requestAnimationFrame(step);
      };
      anim.rafId = window.requestAnimationFrame(step);
    }
  };

  const scrollToLine = (lineNum: number, columnOffset?: number) => {
    const scroller = editorScrollRef.current;
    if (!scroller) return;
    const clamped = Math.max(1, Math.min(lineCount, lineNum));
    const targetTop = Math.max(
      0,
      EDITOR_PAD_TOP_PX + (clamped - 1) * LINE_HEIGHT_PX - scroller.clientHeight * 0.35,
    );
    let targetLeft = wheelAnimRef.current.active ? wheelAnimRef.current.targetLeft : scroller.scrollLeft;
    if (typeof columnOffset === 'number') {
      const approxCharPx = 7.8;
      const caretX = 20 + columnOffset * approxCharPx;
      const visibleWidth = Math.max(120, scroller.clientWidth - 56);
      if (caretX < targetLeft + 24 || caretX > targetLeft + visibleWidth - 48) {
        targetLeft = Math.max(0, caretX - visibleWidth * 0.4);
      }
    }
    startSmoothScrollTo(targetTop, targetLeft, 14);
  };

  const keepCaretVisible = (textOverride?: string, smooth = true) => {
    const ta = textareaRef.current;
    const scroller = editorScrollRef.current;
    if (!ta || !scroller) return;
    const src = textOverride ?? ta.value;
    const caretIdx = ta.selectionEnd ?? 0;
    const before = src.slice(0, caretIdx);
    const linesBefore = before.split('\n');
    const lineIdx = linesBefore.length - 1;
    const colIdx = linesBefore[lineIdx]?.length ?? 0;

    const caretTop = EDITOR_PAD_TOP_PX + lineIdx * LINE_HEIGHT_PX;
    const caretBottom = caretTop + LINE_HEIGHT_PX;
    const viewTop = wheelAnimRef.current.active ? wheelAnimRef.current.targetTop : scroller.scrollTop;
    const viewBottom = viewTop + scroller.clientHeight;

    let nextTop = viewTop;
    if (caretTop < viewTop + 16) {
      nextTop = Math.max(0, caretTop - 16);
    } else if (caretBottom > viewBottom - 20) {
      nextTop = Math.max(0, caretBottom - scroller.clientHeight + 24);
    }

    const approxCharPx = 7.8;
    const caretX = 20 + colIdx * approxCharPx;
    const codeViewWidth = Math.max(100, scroller.clientWidth - 56);
    const viewLeft = wheelAnimRef.current.active ? wheelAnimRef.current.targetLeft : scroller.scrollLeft;
    let nextLeft = viewLeft;
    if (caretX < viewLeft + 20) {
      nextLeft = Math.max(0, caretX - 32);
    } else if (caretX > viewLeft + codeViewWidth - 36) {
      nextLeft = Math.max(0, caretX - codeViewWidth + 48);
    }

    if (nextTop !== viewTop || nextLeft !== viewLeft) {
      if (smooth) {
        startSmoothScrollTo(nextTop, nextLeft, 20);
      } else {
        if (wheelAnimRef.current.rafId !== null) {
          window.cancelAnimationFrame(wheelAnimRef.current.rafId);
          wheelAnimRef.current.rafId = null;
        }
        wheelAnimRef.current.active = false;
        scroller.scrollTop = nextTop;
        scroller.scrollLeft = nextLeft;
      }
    }
  };

  React.useEffect(() => {
    if (!focusLineRequest) return;
    const targetLine = Math.max(1, focusLineRequest.line);
    const targetColIdx =
      focusLineRequest.column && focusLineRequest.column > 1
        ? focusLineRequest.column - 1
        : 0;
    const rafId = window.requestAnimationFrame(() => {
      scrollToLine(targetLine, targetColIdx);
      if (focusLineRequest.tone === 'error') {
        setFocusedErrorLine(targetLine);
        const ta = textareaRef.current;
        if (ta && !readOnly) {
          const allLines = value.split('\n');
          const clampedLineIdx = Math.min(Math.max(0, targetLine - 1), Math.max(0, allLines.length - 1));
          let offset = 0;
          for (let i = 0; i < clampedLineIdx; i++) {
            offset += (allLines[i]?.length ?? 0) + 1;
          }
          const lineLen = allLines[clampedLineIdx]?.length ?? 0;
          const caretOffset = offset + Math.min(targetColIdx, lineLen);
          try {
            ta.setSelectionRange(caretOffset, caretOffset);
            ta.focus({ preventScroll: true });
          } catch {
            // ignore selection errors
          }
        }
      } else {
        setFocusedErrorLine(null);
        setPinnedDiffTarget(targetLine);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [focusLineRequest?.nonce]);

  React.useEffect(() => {
    setFocusedErrorLine(null);
  }, [fileName]);

  React.useEffect(() => {
    if (!focusSearchRequest) return;
    const lineStart = value.lastIndexOf('\n', Math.max(0, focusSearchRequest.start - 1)) + 1;
    const col = Math.max(0, focusSearchRequest.start - lineStart);
    scrollToLine(focusSearchRequest.line, col);
    const ta = textareaRef.current;
    if (ta) {
      try {
        ta.setSelectionRange(focusSearchRequest.start, focusSearchRequest.end);
      } catch {
        // ignore selection range errors on rapid edits
      }
      if (focusSearchRequest.focusTextarea) {
        ta.focus({ preventScroll: true });
      }
    }
  }, [focusSearchRequest?.nonce]);

  // Smooth kinetic wheel & drag-selection edge scrolling inside the code editor
  React.useEffect(() => {
    const scroller = editorScrollRef.current;
    if (!scroller) return;

    const handleNativeWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;

      const linePx = LINE_HEIGHT_PX;
      const pagePx = Math.max(120, scroller.clientHeight * 0.85);
      const rawY =
        e.deltaMode === 1 ? e.deltaY * linePx : e.deltaMode === 2 ? e.deltaY * pagePx : e.deltaY;
      const rawX =
        e.deltaMode === 1 ? e.deltaX * linePx : e.deltaMode === 2 ? e.deltaX * pagePx : e.deltaX;

      if (rawY === 0 && rawX === 0) return;

      const legacyWheelDeltaY = (e as unknown as { wheelDeltaY?: number }).wheelDeltaY;
      const legacyWheelDeltaX = (e as unknown as { wheelDeltaX?: number }).wheelDeltaX;
      const isWheelStep =
        e.deltaMode !== 0 ||
        e.shiftKey ||
        (typeof legacyWheelDeltaY === 'number' &&
          legacyWheelDeltaY !== 0 &&
          Math.abs(legacyWheelDeltaY) % 120 === 0) ||
        (typeof legacyWheelDeltaX === 'number' &&
          legacyWheelDeltaX !== 0 &&
          Math.abs(legacyWheelDeltaX) % 120 === 0) ||
        Math.abs(rawY) >= 12 ||
        Math.abs(rawX) >= 12;

      const anim = wheelAnimRef.current;
      // Preserve active glide across tapering wheel ticks; only hand off to native scroll for micro-pixel trackpad gestures when idle
      if (!isWheelStep && !anim.active) {
        return;
      }

      const deltaY = e.shiftKey && rawX === 0 ? 0 : rawY;
      const deltaX = e.shiftKey && rawX === 0 ? rawY : rawX;
      const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);

      const baseTop = anim.active ? anim.targetTop : scroller.scrollTop;
      const baseLeft = anim.active ? anim.targetLeft : scroller.scrollLeft;
      const nextTargetTop = Math.max(0, Math.min(maxTop, baseTop + deltaY));
      const nextTargetLeft = Math.max(0, Math.min(maxLeft, baseLeft + deltaX));

      if (
        !anim.active &&
        Math.abs(nextTargetTop - scroller.scrollTop) < 0.5 &&
        Math.abs(nextTargetLeft - scroller.scrollLeft) < 0.5
      ) {
        return;
      }

      e.preventDefault();
      startSmoothScrollTo(nextTargetTop, nextTargetLeft, 16);
    };

    const runDragAutoScroll = (now: number) => {
      const ds = dragScrollRef.current;
      if (!ds.dragging || !editorScrollRef.current) {
        ds.rafId = null;
        return;
      }
      const el = editorScrollRef.current;
      const rect = el.getBoundingClientRect();
      const edgePx = 28;
      let vx = 0;
      let vy = 0;

      if (ds.clientY < rect.top + edgePx) {
        vy = -Math.min(1, (rect.top + edgePx - ds.clientY) / edgePx) * 420;
      } else if (ds.clientY > rect.bottom - edgePx) {
        vy = Math.min(1, (ds.clientY - (rect.bottom - edgePx)) / edgePx) * 420;
      }

      if (ds.clientX < rect.left + 56 + edgePx) {
        vx = -Math.min(1, (rect.left + 56 + edgePx - ds.clientX) / edgePx) * 420;
      } else if (ds.clientX > rect.right - edgePx) {
        vx = Math.min(1, (ds.clientX - (rect.right - edgePx)) / edgePx) * 420;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - ds.lastTime) / 1000));
      ds.lastTime = now;

      if (vx !== 0 || vy !== 0) {
        const anim = wheelAnimRef.current;
        anim.active = false;
        if (anim.rafId !== null) {
          window.cancelAnimationFrame(anim.rafId);
          anim.rafId = null;
        }
        el.scrollTop = Math.max(
          0,
          Math.min(el.scrollHeight - el.clientHeight, el.scrollTop + vy * dt),
        );
        el.scrollLeft = Math.max(
          0,
          Math.min(el.scrollWidth - el.clientWidth, el.scrollLeft + vx * dt),
        );
      }
      ds.rafId = window.requestAnimationFrame(runDragAutoScroll);
    };

    const handlePointerMove = (e: MouseEvent) => {
      const ds = dragScrollRef.current;
      if (!ds.dragging) return;
      ds.clientX = e.clientX;
      ds.clientY = e.clientY;
      if (ds.rafId === null) {
        ds.lastTime = performance.now();
        ds.rafId = window.requestAnimationFrame(runDragAutoScroll);
      }
    };

    const handlePointerUp = () => {
      const ds = dragScrollRef.current;
      if (!ds.dragging) return;
      ds.dragging = false;
      if (ds.rafId !== null) {
        window.cancelAnimationFrame(ds.rafId);
        ds.rafId = null;
      }
    };

    scroller.addEventListener('wheel', handleNativeWheel, { passive: false });
    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    return () => {
      scroller.removeEventListener('wheel', handleNativeWheel);
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
    };
  }, []);

  const activeInspectTarget = pinnedDiffTarget ?? hoveredDiffTarget;
  const inspectedLineInfo: LiveDiffLineInfo | null =
    activeInspectTarget !== null ? diffLinesMap[activeInspectTarget] || null : null;
  const inspectedDeletionInfo: LiveDiffDeletionInfo | null =
    activeInspectTarget !== null
      ? diffDeletionsMap[activeInspectTarget] ||
        (activeInspectTarget === 1 ? diffDeletionsMap[0] : undefined) ||
        null
      : null;

  const renderedMatchNodes = useMemo(() => {
    if (!searchMatches || searchMatches.length === 0 || !value) return null;
    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    const cap = Math.min(searchMatches.length, 1500);
    for (let i = 0; i < cap; i++) {
      const m = searchMatches[i];
      if (m.start < cursor || m.end > value.length) continue;
      if (m.start > cursor) {
        nodes.push(
          <span key={`p-${i}`} className="text-transparent">
            {value.slice(cursor, m.start)}
          </span>,
        );
      }
      const isCurrent = i === activeSearchMatchIndex;
      nodes.push(
        <mark
          key={`m-${i}`}
          className={
            isCurrent
              ? 'bg-blue-500/35 dark:bg-blue-500/45 text-transparent ring-1 ring-blue-600/75 dark:ring-blue-400/80 rounded-[2px]'
              : 'bg-amber-300/45 dark:bg-amber-400/25 text-transparent rounded-[2px]'
          }
        >
          {value.slice(m.start, m.end)}
        </mark>,
      );
      cursor = m.end;
    }
    if (cursor < value.length) {
      nodes.push(
        <span key="p-tail" className="text-transparent">
          {value.slice(cursor)}
        </span>,
      );
    }
    return nodes;
  }, [searchMatches, activeSearchMatchIndex, value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!readOnly && completionState && completionState.context.items.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCompletionState((prev) =>
          prev
            ? {
                ...prev,
                selectedIndex: (prev.selectedIndex + 1) % prev.context.items.length,
              }
            : null,
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCompletionState((prev) =>
          prev
            ? {
                ...prev,
                selectedIndex:
                  (prev.selectedIndex - 1 + prev.context.items.length) %
                  prev.context.items.length,
              }
            : null,
        );
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        const chosen =
          completionState.context.items[completionState.selectedIndex] ||
          completionState.context.items[0];
        if (chosen) {
          acceptCompletion(chosen);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setCompletionState(null);
        return;
      }
    }

    if (!readOnly && autoSuggestEnabled && e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'Space') {
      e.preventDefault();
      const cursorIdx = e.currentTarget.selectionStart ?? value.length;
      refreshCompletions(value, cursorIdx, true);
      return;
    }

    if (
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'Home' ||
      e.key === 'End' ||
      e.key === 'PageUp' ||
      e.key === 'PageDown'
    ) {
      if (completionState) {
        setCompletionState(null);
      }
      window.requestAnimationFrame(() => keepCaretVisible(undefined, true));
    }
    if (readOnly) return;
    const isMod = (e.metaKey || e.ctrlKey) && !e.altKey;
    if (isMod) {
      const lower = e.key.toLowerCase();
      if (lower === 'z' && !e.shiftKey && onUndo) {
        e.preventDefault();
        e.stopPropagation();
        setCompletionState(null);
        onUndo();
        return;
      }
      if (((lower === 'z' && e.shiftKey) || (lower === 'y' && !e.shiftKey)) && onRedo) {
        e.preventDefault();
        e.stopPropagation();
        setCompletionState(null);
        onRedo();
        return;
      }
    }
    const ta = e.currentTarget;
    const start = ta.selectionStart ?? value.length;
    const end = ta.selectionEnd ?? start;
    const isComposing =
      isComposingRef.current || Boolean((e.nativeEvent as KeyboardEvent | undefined)?.isComposing);

    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      setCompletionState(null);
      const { nextValue, nextSelectionStart, nextSelectionEnd } = applyTabIndentation({
        value,
        selectionStart: start,
        selectionEnd: end,
        shiftKey: e.shiftKey,
      });
      onChange(nextValue);
      window.requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = nextSelectionStart;
          textareaRef.current.selectionEnd = nextSelectionEnd;
          keepCaretVisible(nextValue, false);
        }
      });
      return;
    }

    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !isComposing
    ) {
      e.preventDefault();
      setCompletionState(null);
      const { nextValue, nextCursor } = applyEnterAutoIndent({
        value,
        selectionStart: start,
        selectionEnd: end,
        language: activeLanguage,
      });
      onChange(nextValue);
      window.requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = nextCursor;
          textareaRef.current.selectionEnd = nextCursor;
          keepCaretVisible(nextValue, false);
        }
      });
      return;
    }

    if (
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !isComposing &&
      (e.key === '}' || e.key === ']' || e.key === ')' || e.key === '/')
    ) {
      const dedentResult = applyClosingAutoDedent({
        value,
        selectionStart: start,
        selectionEnd: end,
        key: e.key,
        language: activeLanguage,
      });
      if (dedentResult) {
        e.preventDefault();
        setCompletionState(null);
        onChange(dedentResult.nextValue);
        window.requestAnimationFrame(() => {
          if (textareaRef.current) {
            textareaRef.current.selectionStart = dedentResult.nextCursor;
            textareaRef.current.selectionEnd = dedentResult.nextCursor;
            keepCaretVisible(dedentResult.nextValue, false);
          }
        });
      }
    }
  };

  const handleJumpNextChange = () => {
    if (sortedChangedLineNums.length === 0) return;
    const nextIdx = jumpCursorIdx % sortedChangedLineNums.length;
    const targetLine = sortedChangedLineNums[nextIdx];
    scrollToLine(targetLine);
    setPinnedDiffTarget(targetLine);
    setJumpCursorIdx((nextIdx + 1) % sortedChangedLineNums.length);
  };

  return (
    <div
      className={`relative flex flex-col flex-1 min-h-0 ${
        pitchBlack ? 'bg-white dark:bg-black' : 'bg-white dark:bg-zinc-900'
      } ${minHeightClass} ${className}`}
    >
      {/* Unified Scroll Viewport: Line-Number Gutter + Live-Diff + Match Highlights + Syntax Layer + Textarea */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        <div
          ref={editorScrollRef}
          style={{
            WebkitOverflowScrolling: 'touch',
            scrollbarGutter: 'stable',
            scrollbarWidth: 'thin',
            scrollBehavior: 'auto',
            willChange: 'scroll-position',
          }}
          className={`flex-1 min-h-0 overflow-auto overscroll-contain touch-pan-x touch-pan-y ${
            pitchBlack ? 'bg-white dark:bg-black' : 'bg-white dark:bg-zinc-900'
          }`}
        >
          <div className="relative flex min-h-full w-max min-w-full">
            {/* Sticky Left Line Numbers + Live-Diff Gutter */}
            <div
              style={{ contain: 'layout style' }}
              className={`sticky left-0 z-20 w-14 shrink-0 pt-4 pb-12 text-right font-mono text-[12px] leading-[22px] text-zinc-400/80 dark:text-zinc-600 border-r select-none tabular-nums ${
                pitchBlack
                  ? 'bg-white dark:bg-black border-zinc-100 dark:border-white/[0.08]'
                  : 'bg-white dark:bg-zinc-900 border-zinc-100 dark:border-zinc-800/80'
              }`}
            >
              {Array.from({ length: lineCount }, (_, idx) => {
                const lineNum = idx + 1;
                const dLine = showLiveDiff ? diffLinesMap[lineNum] : undefined;
                const dDel = showLiveDiff
                  ? diffDeletionsMap[lineNum] || (lineNum === 1 ? diffDeletionsMap[0] : undefined)
                  : undefined;
                const hasDiffMarker = Boolean(dLine || dDel);
                const markerColor = dLine?.color || dDel?.color;
                const isInspected = activeInspectTarget === lineNum;

                return (
                  <div
                    key={idx}
                    onMouseEnter={() => {
                      if (hasDiffMarker) setHoveredDiffTarget(lineNum);
                    }}
                    onMouseLeave={() => {
                      if (hoveredDiffTarget === lineNum) setHoveredDiffTarget(null);
                    }}
                    onClick={() => {
                      if (!hasDiffMarker) return;
                      setPinnedDiffTarget((prev) => (prev === lineNum ? null : lineNum));
                    }}
                    title={
                      dLine
                        ? `${dLine.authorName} ${dLine.kind === 'added' ? 'added' : 'modified'} line ${lineNum} (click to inspect)`
                        : dDel
                          ? `${dDel.authorName} deleted ${dDel.deletedLines.length} line(s) here`
                          : undefined
                    }
                    style={
                      focusedErrorLine === lineNum
                        ? { backgroundColor: 'rgba(239, 68, 68, 0.16)' }
                        : dLine && isInspected
                          ? { backgroundColor: `${dLine.color}22` }
                          : dLine
                            ? { backgroundColor: `${dLine.color}10` }
                            : undefined
                    }
                    className={`relative h-[22px] leading-[22px] pl-2 pr-2.5 flex items-center justify-end gap-1 ${
                      hasDiffMarker ? 'cursor-pointer' : ''
                    }`}
                  >
                    {focusedErrorLine === lineNum ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-0 bottom-0 w-[3px] bg-red-500"
                      />
                    ) : dLine ? (
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: dLine.color }}
                        className="absolute left-0 top-0 bottom-0 w-[3px]"
                      />
                    ) : null}
                    {dLine && (
                      <span
                        aria-hidden="true"
                        style={{ color: dLine.color }}
                        className="text-[10px] font-bold leading-none"
                      >
                        {dLine.kind === 'added' ? '+' : '~'}
                      </span>
                    )}
                    <span
                      style={
                        focusedErrorLine === lineNum
                          ? { color: '#ef4444', fontWeight: 700 }
                          : markerColor
                            ? { color: markerColor, fontWeight: 600 }
                            : undefined
                      }
                    >
                      {lineNum}
                    </span>
                    {dDel && (
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: dDel.color }}
                        className={`absolute left-0 right-0 h-[2px] ${
                          lineNum === 1 && diffDeletionsMap[0] && !diffDeletionsMap[1]
                            ? 'top-0'
                            : 'bottom-0'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Code Surface: Diff Backdrop + Match Layer + Syntax Layer + Full-Size Editable Textarea */}
            <div
              className={`relative flex-1 min-w-0 min-h-full ${
                pitchBlack ? 'bg-white dark:bg-black' : 'bg-white dark:bg-zinc-900'
              }`}
            >
              {focusedErrorLine !== null && focusedErrorLine >= 1 && focusedErrorLine <= lineCount && (
                <div
                  aria-hidden="true"
                  style={{ top: `${16 + (focusedErrorLine - 1) * 22}px` }}
                  className="pointer-events-none absolute left-0 right-0 h-[22px] bg-red-500/[0.11] dark:bg-red-500/[0.16] border-y border-red-500/25 z-0"
                />
              )}

              {showLiveDiff && hasAnyLiveDiff && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 pt-4 pb-12 select-none"
                >
                  {Array.from({ length: lineCount }, (_, idx) => {
                    const lineNum = idx + 1;
                    const dLine = diffLinesMap[lineNum];
                    const dDel =
                      diffDeletionsMap[lineNum] ||
                      (lineNum === 1 ? diffDeletionsMap[0] : undefined);
                    const isInspected = activeInspectTarget === lineNum;
                    return (
                      <div
                        key={idx}
                        style={{
                          backgroundColor: dLine
                            ? `${dLine.color}${isInspected ? '29' : '16'}`
                            : undefined,
                          borderBottom:
                            dDel && !(lineNum === 1 && diffDeletionsMap[0] && !diffDeletionsMap[1])
                              ? `2px dashed ${dDel.color}`
                              : undefined,
                          borderTop:
                            lineNum === 1 && diffDeletionsMap[0] && !diffDeletionsMap[1]
                              ? `2px dashed ${diffDeletionsMap[0].color}`
                              : undefined,
                        }}
                        className="relative h-[22px] w-full"
                      >
                        {dLine && isInspected && (
                          <span
                            style={{ color: dLine.color }}
                            className="absolute right-3 top-0 leading-[22px] text-[10px] font-sans font-medium"
                          >
                            {dLine.authorName} · {dLine.kind === 'added' ? 'added' : 'edited'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {renderedMatchNodes && (
                <pre
                  aria-hidden="true"
                  style={MONO_SYNC_STYLE}
                  className="pointer-events-none absolute inset-0 z-0 m-0 pt-4 pb-12 pl-5 pr-10 font-mono text-[13px] leading-[22px] whitespace-pre select-none"
                >
                  {renderedMatchNodes}
                  {value.endsWith('\n') ? <span className="invisible"> </span> : null}
                </pre>
              )}

              <pre
                aria-hidden="true"
                style={{ ...MONO_SYNC_STYLE, contain: 'layout style' }}
                className="relative z-[1] min-h-full m-0 pt-4 pb-12 pl-5 pr-10 font-mono text-[13px] leading-[22px] whitespace-pre select-none pointer-events-none"
              >
                {value ? (
                  <>
                    {renderedTokenNodes}
                    {value.endsWith('\n') ? <span className="invisible"> </span> : null}
                  </>
                ) : (
                  <span className="text-zinc-400 dark:text-zinc-600">{placeholder}</span>
                )}
              </pre>

              <textarea
                ref={textareaRef}
                value={value}
                readOnly={readOnly}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                  setCompletionState(null);
                }}
                onCompositionEnd={(e) => {
                  isComposingRef.current = false;
                  if (!readOnly) {
                    const cursorIdx = e.currentTarget.selectionStart ?? e.currentTarget.value.length;
                    refreshCompletions(e.currentTarget.value, cursorIdx, false);
                  }
                }}
                onChange={(e) => {
                  if (!readOnly) {
                    const nextVal = e.target.value;
                    const cursorIdx = e.target.selectionStart ?? nextVal.length;
                    const isInsertion = nextVal.length >= value.length;
                    if (focusedErrorLine !== null) {
                      setFocusedErrorLine(null);
                    }
                    onChange(nextVal);
                    if (!isComposingRef.current && (isInsertion || completionState !== null)) {
                      refreshCompletions(nextVal, cursorIdx, false);
                    } else if (!isInsertion) {
                      setCompletionState(null);
                    }
                    window.requestAnimationFrame(() => keepCaretVisible(nextVal));
                  }
                }}
                onMouseDown={(e) => {
                  if (completionState) {
                    setCompletionState(null);
                  }
                  if (focusedErrorLine !== null) {
                    setFocusedErrorLine(null);
                  }
                  if (e.button === 0) {
                    dragScrollRef.current.dragging = true;
                    dragScrollRef.current.clientX = e.clientX;
                    dragScrollRef.current.clientY = e.clientY;
                  }
                }}
                onBlur={() => {
                  setCompletionState(null);
                }}
                onKeyDown={handleKeyDown}
                onKeyUp={(e) => {
                  if (
                    e.key === 'ArrowUp' ||
                    e.key === 'ArrowDown' ||
                    e.key === 'ArrowLeft' ||
                    e.key === 'ArrowRight' ||
                    e.key === 'Home' ||
                    e.key === 'End' ||
                    e.key === 'PageUp' ||
                    e.key === 'PageDown'
                  ) {
                    keepCaretVisible();
                  }
                }}
                wrap="off"
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                aria-label={ariaLabel}
                style={MONO_SYNC_STYLE}
                className={`absolute inset-0 z-10 w-full h-full m-0 pt-4 pb-12 pl-5 pr-10 font-mono text-[13px] leading-[22px] whitespace-pre overflow-hidden resize-none bg-transparent text-transparent selection:bg-blue-600/15 dark:selection:bg-blue-400/25 focus:outline-none ${
                  readOnly ? 'caret-transparent cursor-default' : 'caret-zinc-950 dark:caret-zinc-100'
                }`}
              />
            </div>
          </div>
        </div>

        {/* Fast Local Code Auto-Suggestions Popover */}
        {!readOnly &&
          autoSuggestEnabled &&
          completionState &&
          completionState.context.items.length > 0 &&
          (() => {
            const scroller = editorScrollRef.current;
            const scrollTop = scroller?.scrollTop ?? 0;
            const scrollLeft = scroller?.scrollLeft ?? 0;
            const viewH = scroller?.clientHeight ?? 320;
            const viewW = scroller?.clientWidth ?? 560;
            const caretTop = EDITOR_PAD_TOP_PX + completionState.line * LINE_HEIGHT_PX - scrollTop;
            const caretLeft = 56 + 20 + completionState.col * charWidthRef.current - scrollLeft;
            const estimatedHeight = completionState.context.items.length * 28 + 10;
            const showAbove = caretTop + LINE_HEIGHT_PX + estimatedHeight > viewH && caretTop > estimatedHeight + 12;
            const topPx = showAbove
              ? Math.max(8, caretTop - estimatedHeight - 4)
              : Math.max(8, Math.min(viewH - estimatedHeight - 8, caretTop + LINE_HEIGHT_PX + 2));
            const leftPx = Math.max(58, Math.min(Math.max(58, viewW - 370), caretLeft));

            return (
              <div
                role="listbox"
                aria-label="Code auto-suggestions"
                style={{ top: `${topPx}px`, left: `${leftPx}px` }}
                onMouseDown={(e) => {
                  // Keep textarea focused when clicking a suggestion
                  e.preventDefault();
                }}
                className={`absolute z-30 min-w-[240px] w-max max-w-[min(360px,calc(100%-4.5rem))] rounded-md border overflow-hidden ${
                  pitchBlack
                    ? 'bg-white dark:bg-[#09090b] border-zinc-200 dark:border-zinc-800'
                    : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="py-1 max-h-60 overflow-y-auto">
                  {completionState.context.items.map((item, idx) => {
                    const isSelected = idx === completionState.selectedIndex;
                    return (
                      <button
                        key={`${item.label}-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() =>
                          setCompletionState((prev) =>
                            prev ? { ...prev, selectedIndex: idx } : null,
                          )
                        }
                        onClick={() => acceptCompletion(item)}
                        className={`w-full px-3 h-7 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-zinc-100 dark:bg-zinc-800/90 text-zinc-950 dark:text-white'
                            : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900/70'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {renderCompletionIcon(item.kind, isSelected)}
                          <span className="font-mono text-[12px] whitespace-nowrap truncate">
                            {item.label}
                          </span>
                        </div>
                        {item.detail && (
                          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 whitespace-nowrap shrink-0">
                            {item.detail}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

        {/* GitHub-Style Unified Inline Diff Inspector Popover */}
        {showLiveDiff &&
          (inspectedLineInfo || inspectedDeletionInfo) &&
          activeInspectTarget !== null && (
            <div className="absolute left-16 bottom-3 z-30 max-w-md w-[calc(100%-5rem)] bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg shadow-lg overflow-hidden">
              <div className="px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    style={{
                      backgroundColor:
                        inspectedLineInfo?.color || inspectedDeletionInfo?.color || '#2563eb',
                    }}
                    className="w-2 h-2 rounded-full shrink-0"
                  />
                  <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {inspectedLineInfo?.authorName || inspectedDeletionInfo?.authorName}
                  </span>
                  <span className="text-zinc-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-zinc-500 dark:text-zinc-400 font-mono tabular-nums whitespace-nowrap">
                    {inspectedLineInfo
                      ? `${inspectedLineInfo.kind === 'added' ? 'Added' : 'Modified'} L${activeInspectTarget}`
                      : `Deleted ${inspectedDeletionInfo?.deletedLines.length} line(s)`}
                  </span>
                  <span className="text-zinc-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-zinc-400 whitespace-nowrap">
                    {formatRelativeAgo(
                      inspectedLineInfo?.updatedAtMs || inspectedDeletionInfo?.updatedAtMs || Date.now(),
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPinnedDiffTarget(null);
                    setHoveredDiffTarget(null);
                  }}
                  aria-label="Close diff preview"
                  className="p-0.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <div className="p-2 font-mono text-[11px] leading-[18px] overflow-x-auto space-y-0.5 bg-white dark:bg-zinc-950">
                {inspectedLineInfo?.kind === 'modified' &&
                  inspectedLineInfo.previousText !== undefined && (
                    <div className="px-2 py-0.5 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 rounded whitespace-pre">
                      - {inspectedLineInfo.previousText}
                    </div>
                  )}
                {inspectedLineInfo && (
                  <div className="px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 rounded whitespace-pre">
                    + {linesArray[activeInspectTarget - 1] ?? ''}
                  </div>
                )}
                {inspectedDeletionInfo &&
                  inspectedDeletionInfo.deletedLines.slice(0, 4).map((delLine, idx) => (
                    <div
                      key={idx}
                      className="px-2 py-0.5 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 rounded whitespace-pre"
                    >
                      - {delLine}
                    </div>
                  ))}
              </div>
            </div>
          )}
      </div>

      {/* Crisp Status Bar */}
      <div
        className={`h-8 shrink-0 flex items-center justify-between gap-3 px-4 border-t text-[11px] text-zinc-500 dark:text-zinc-400 ${
          pitchBlack
            ? 'border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#050506]'
            : 'border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className={`font-medium whitespace-nowrap ${LANGUAGE_ACCENT_LABELS[activeLanguage]}`}>
            {overrideLang === 'auto'
              ? detected.label
              : formatLanguageLabel(overrideLang)}
          </span>
          <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
            /
          </span>
          <select
            value={overrideLang}
            onChange={(e) => {
              setOverrideLang(e.target.value as 'auto' | CodeLanguage);
              setCompletionState(null);
            }}
            aria-label="Syntax language mode"
            className="bg-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 focus:outline-none cursor-pointer"
          >
            <option value="auto" className="bg-white dark:bg-zinc-900">
              {lockToExtension ? `Auto (${detected.label})` : 'Auto-detect'}
            </option>
            <option value="html" className="bg-white dark:bg-zinc-900">
              HTML
            </option>
            <option value="css" className="bg-white dark:bg-zinc-900">
              CSS
            </option>
            <option value="javascript" className="bg-white dark:bg-zinc-900">
              JavaScript
            </option>
            <option value="typescript" className="bg-white dark:bg-zinc-900">
              TypeScript
            </option>
            <option value="c" className="bg-white dark:bg-zinc-900">
              C
            </option>
            <option value="cpp" className="bg-white dark:bg-zinc-900">
              C++
            </option>
            <option value="java" className="bg-white dark:bg-zinc-900">
              Java
            </option>
            <option value="python" className="bg-white dark:bg-zinc-900">
              Python
            </option>
            <option value="json" className="bg-white dark:bg-zinc-900">
              JSON
            </option>
            <option value="markdown" className="bg-white dark:bg-zinc-900">
              Markdown
            </option>
            <option value="sql" className="bg-white dark:bg-zinc-900">
              SQL
            </option>
            <option value="yaml" className="bg-white dark:bg-zinc-900">
              YAML / Config
            </option>
            <option value="shell" className="bg-white dark:bg-zinc-900">
              Shell
            </option>
            <option value="svg" className="bg-white dark:bg-zinc-900">
              SVG
            </option>
            <option value="xml" className="bg-white dark:bg-zinc-900">
              XML
            </option>
            <option value="text" className="bg-white dark:bg-zinc-900">
              Plain Text
            </option>
          </select>

          {hasAnyLiveDiff && (
            <>
              <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                ·
              </span>
              <div className="flex items-center gap-2 min-w-0">
                <span
                  style={{ backgroundColor: diffSummary.authors[0]?.color || '#2563eb' }}
                  className="w-2 h-2 rounded-full shrink-0"
                  aria-hidden="true"
                />
                <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300 truncate">
                  {diffSummary.addedCount > 0 && (
                    <span className="text-emerald-600 dark:text-emerald-400 mr-1.5">
                      +{diffSummary.addedCount}
                    </span>
                  )}
                  {diffSummary.modifiedCount > 0 && (
                    <span className="text-amber-600 dark:text-amber-400 mr-1.5">
                      ~{diffSummary.modifiedCount}
                    </span>
                  )}
                  {diffSummary.deletedLineCount > 0 && (
                    <span className="text-red-600 dark:text-red-400 mr-1.5">
                      -{diffSummary.deletedLineCount}
                    </span>
                  )}
                  <span className="font-sans text-zinc-500 dark:text-zinc-400">
                    by {diffSummary.authors.map((a) => a.name).join(', ')}
                  </span>
                </span>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setAutoSuggestEnabled((v) => {
                  const next = !v;
                  if (!next) setCompletionState(null);
                  return next;
                });
              }}
              title="Toggle local code auto-suggestions (Ctrl+Space)"
              className={`px-1.5 py-0.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap transition-colors ${
                autoSuggestEnabled
                  ? 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                  : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
              }`}
            >
              {autoSuggestEnabled ? 'Suggest On' : 'Suggest Off'}
            </button>
          )}
          {hasAnyLiveDiff && (
            <div className="flex items-center gap-1.5">
              {sortedChangedLineNums.length > 0 && (
                <button
                  type="button"
                  onClick={handleJumpNextChange}
                  title="Jump to next changed line"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800 rounded cursor-pointer whitespace-nowrap"
                >
                  <ArrowDown className="w-3 h-3" />
                  <span>Next diff</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowLiveDiff((v) => !v)}
                title={showLiveDiff ? 'Hide live-diff highlights' : 'Show live-diff highlights'}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800 rounded cursor-pointer whitespace-nowrap"
              >
                {showLiveDiff ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                <span>{showLiveDiff ? 'Diff On' : 'Diff Off'}</span>
              </button>
              {onClearLiveDiff && (
                <button
                  type="button"
                  onClick={() => {
                    setHoveredDiffTarget(null);
                    setPinnedDiffTarget(null);
                    onClearLiveDiff();
                  }}
                  title="Mark remote changes in this file as reviewed"
                  className="px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800 rounded cursor-pointer whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
          )}

          <span className="font-mono tabular-nums whitespace-nowrap shrink-0 text-zinc-400 dark:text-zinc-500">
            {lineCount} {lineCount === 1 ? 'line' : 'lines'} · {value.length.toLocaleString()} chars
          </span>
        </div>
      </div>
    </div>
  );
};

export const CodeEditor = React.memo(CodeEditorInner);

