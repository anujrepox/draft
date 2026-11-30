import React, { useMemo, useRef } from 'react';
import { Eye, EyeOff, ArrowDown, X } from 'lucide-react';
import { FileLiveDiffState, LiveDiffDeletionInfo, LiveDiffLineInfo } from '../types';
import { TextMatch } from '../utils/findReplace';
import { summarizeFileLiveDiff } from '../utils/lineDiff';
import {
  CodeLanguage,
  TokenType,
  detectCodeLanguage,
  formatLanguageLabel,
  languageFromFilePath,
  tokenizeCode,
} from '../utils/syntaxHighlight';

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
  focusLineRequest?: { line: number; nonce: number } | null;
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
  className?: string;
  minHeightClass?: string;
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

function formatRelativeAgo(tsMs: number): string {
  const sec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (sec < 8) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  return `${hrs}h ago`;
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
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
  const [jumpCursorIdx, setJumpCursorIdx] = React.useState(0);

  const pathResolution = useMemo(
    () => (fileName ? languageFromFilePath(fileName) : null),
    [fileName],
  );

  React.useEffect(() => {
    setOverrideLang('auto');
    setHoveredDiffTarget(null);
    setPinnedDiffTarget(null);
    setJumpCursorIdx(0);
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
    return () => {
      if (wheelAnimRef.current.rafId !== null) {
        window.cancelAnimationFrame(wheelAnimRef.current.rafId);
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

  const tokenClasses = useMemo(() => {
    const overrides = LANGUAGE_TOKEN_OVERRIDES[activeLanguage];
    if (!overrides) return BASE_TOKEN_CLASSES;
    return { ...BASE_TOKEN_CLASSES, ...overrides };
  }, [activeLanguage]);

  const tokens = useMemo(
    () => tokenizeCode(value, activeLanguage),
    [value, activeLanguage],
  );

  const renderedTokenNodes = useMemo(
    () =>
      tokens.map((token, idx) => (
        <span key={idx} className={tokenClasses[token.type]}>
          {token.value}
        </span>
      )),
    [tokens, tokenClasses],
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

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

    if (prefersReducedMotion()) {
      if (wheelAnimRef.current.rafId !== null) {
        window.cancelAnimationFrame(wheelAnimRef.current.rafId);
        wheelAnimRef.current.rafId = null;
      }
      wheelAnimRef.current.active = false;
      scroller.scrollTop = clampedTop;
      scroller.scrollLeft = clampedLeft;
      return;
    }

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
          Math.abs(el.scrollTop - anim.lastWrittenTop) > 4 ||
          Math.abs(el.scrollLeft - anim.lastWrittenLeft) > 4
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
      if (smooth && !prefersReducedMotion()) {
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
    scrollToLine(focusLineRequest.line);
    setPinnedDiffTarget(focusLineRequest.line);
  }, [focusLineRequest?.nonce]);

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

  // Attach non-passive wheel listener so preventDefault cancels native abrupt scroll jumps cleanly
  React.useEffect(() => {
    const scroller = editorScrollRef.current;
    if (!scroller) return;

    const handleNativeWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || prefersReducedMotion()) return;

      const linePx = LINE_HEIGHT_PX;
      const pagePx = Math.max(120, scroller.clientHeight * 0.85);
      const rawY =
        e.deltaMode === 1 ? e.deltaY * linePx : e.deltaMode === 2 ? e.deltaY * pagePx : e.deltaY;
      const rawX =
        e.deltaMode === 1 ? e.deltaX * linePx : e.deltaMode === 2 ? e.deltaX * pagePx : e.deltaX;

      // Detect notched mouse wheels (including DPI-scaled fractional deltas) vs fine touchpad gestures
      const legacyWheelDeltaY = (e as unknown as { wheelDeltaY?: number }).wheelDeltaY;
      const legacyWheelDeltaX = (e as unknown as { wheelDeltaX?: number }).wheelDeltaX;
      const isNotchedMouseWheel =
        e.deltaMode !== 0 ||
        (typeof legacyWheelDeltaY === 'number' &&
          legacyWheelDeltaY !== 0 &&
          Math.abs(legacyWheelDeltaY) % 120 === 0) ||
        (typeof legacyWheelDeltaX === 'number' &&
          legacyWheelDeltaX !== 0 &&
          Math.abs(legacyWheelDeltaX) % 120 === 0) ||
        Math.abs(rawY) >= 28 ||
        Math.abs(rawX) >= 28;

      if (!isNotchedMouseWheel) {
        if (wheelAnimRef.current.active) {
          wheelAnimRef.current.targetTop = scroller.scrollTop;
          wheelAnimRef.current.targetLeft = scroller.scrollLeft;
          wheelAnimRef.current.active = false;
        }
        return;
      }

      const deltaY = e.shiftKey && rawX === 0 ? 0 : rawY;
      const deltaX = e.shiftKey && rawX === 0 ? rawY : rawX;
      const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);

      const anim = wheelAnimRef.current;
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
      startSmoothScrollTo(nextTargetTop, nextTargetLeft, 15);
    };

    scroller.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      scroller.removeEventListener('wheel', handleNativeWheel);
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
      const isJump = e.key === 'PageUp' || e.key === 'PageDown' || e.key === 'Home' || e.key === 'End';
      window.requestAnimationFrame(() => keepCaretVisible(undefined, isJump));
    }
    if (readOnly) return;
    const isMod = (e.metaKey || e.ctrlKey) && !e.altKey;
    if (isMod) {
      const lower = e.key.toLowerCase();
      if (lower === 'z' && !e.shiftKey && onUndo) {
        e.preventDefault();
        e.stopPropagation();
        onUndo();
        return;
      }
      if (((lower === 'z' && e.shiftKey) || (lower === 'y' && !e.shiftKey)) && onRedo) {
        e.preventDefault();
        e.stopPropagation();
        onRedo();
        return;
      }
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = value.slice(0, start) + '  ' + value.slice(end);
      onChange(next);
      window.requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2;
          textareaRef.current.selectionEnd = start + 2;
          keepCaretVisible(next, false);
        }
      });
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
                      dLine && isInspected
                        ? { backgroundColor: `${dLine.color}22` }
                        : dLine
                          ? { backgroundColor: `${dLine.color}10` }
                          : undefined
                    }
                    className={`relative h-[22px] leading-[22px] pl-2 pr-2.5 flex items-center justify-end gap-1 ${
                      hasDiffMarker ? 'cursor-pointer' : ''
                    }`}
                  >
                    {dLine && (
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: dLine.color }}
                        className="absolute left-0 top-0 bottom-0 w-[3px]"
                      />
                    )}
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
                      style={markerColor ? { color: markerColor, fontWeight: 600 } : undefined}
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
                onChange={(e) => {
                  if (!readOnly) {
                    const nextVal = e.target.value;
                    onChange(nextVal);
                    window.requestAnimationFrame(() => keepCaretVisible(nextVal));
                  }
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
            onChange={(e) => setOverrideLang(e.target.value as 'auto' | CodeLanguage)}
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
            <option value="json" className="bg-white dark:bg-zinc-900">
              JSON
            </option>
            <option value="python" className="bg-white dark:bg-zinc-900">
              Python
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

