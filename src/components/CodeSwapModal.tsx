import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Code2,
  FileCode2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { WorkspaceFile } from '../types';
import {
  CodeBlockMatch,
  CodeBlockReplacementItem,
  applyMultiCodeBlockReplacements,
  findCodeBlockMatchesInText,
  resolveNonOverlappingCodeBlockItems,
} from '../utils/findReplace';

interface UndoEntry {
  path: string;
  previousContent: string;
}

interface SwapPair {
  id: string;
  findCode: string;
  replaceCode: string;
  collapsed: boolean;
}

interface IndexedMatchItem {
  key: string;
  pairId: string;
  pairIndex: number;
  match: CodeBlockMatch;
  replacement: string;
}

let pairSeq = 1;
const nextPairId = () => `swap-pair-${pairSeq++}`;

const createSwapPair = (findCode = '', replaceCode = ''): SwapPair => ({
  id: nextPairId(),
  findCode,
  replaceCode,
  collapsed: false,
});

interface CodeSwapModalProps {
  isOpen: boolean;
  onClose: () => void;
  files: WorkspaceFile[];
  activeFilePath: string | null;
  initialFindCode?: string;
  initialReplaceCode?: string;
  isReadOnly?: boolean;
  onApplyFileUpdates: (
    updates: Array<{ path: string; nextContent: string; focusLine?: number }>,
  ) => void;
  onJumpToMatch: (filePath: string, line: number, start: number, end: number) => void;
  onNotify: (message: string) => void;
}

export const CodeSwapModal: React.FC<CodeSwapModalProps> = ({
  isOpen,
  onClose,
  files,
  activeFilePath,
  initialFindCode = '',
  initialReplaceCode = '',
  isReadOnly = false,
  onApplyFileUpdates,
  onJumpToMatch,
  onNotify,
}) => {
  const [pairs, setPairs] = useState<SwapPair[]>(() => [
    createSwapPair(initialFindCode, initialReplaceCode),
  ]);
  const [scope, setScope] = useState<'project' | 'file'>('project');
  const [smartWhitespace, setSmartWhitespace] = useState(true);
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [deselectedIds, setDeselectedIds] = useState<Record<string, boolean>>({});
  const [lastUndo, setLastUndo] = useState<UndoEntry[] | null>(null);
  const [matchesExpanded, setMatchesExpanded] = useState(true);

  const findTextareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const replaceTextareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const pairsRef = useRef(pairs);
  pairsRef.current = pairs;

  useEffect(() => {
    if (!isOpen) return;
    if (initialFindCode || initialReplaceCode) {
      setPairs((prev) => {
        const first = prev[0] ?? createSwapPair();
        const updatedFirst: SwapPair = {
          ...first,
          findCode: initialFindCode || first.findCode,
          replaceCode: initialReplaceCode || first.replaceCode,
          collapsed: false,
        };
        return prev.length <= 1 ? [updatedFirst] : [updatedFirst, ...prev.slice(1)];
      });
    }
    setDeselectedIds({});
    const timer = window.setTimeout(() => {
      const firstId = pairsRef.current[0]?.id;
      if (firstId) {
        findTextareaRefs.current[firstId]?.focus();
      }
    }, 40);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialFindCode, initialReplaceCode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const searchableFiles = useMemo(() => {
    if (scope === 'file') {
      return files.filter((f) => !f.isBinary && f.path === activeFilePath);
    }
    return files.filter((f) => !f.isBinary);
  }, [files, scope, activeFilePath]);

  const pairResults = useMemo(() => {
    if (!isOpen) {
      return pairs.map((pair, pairIndex) => ({
        pair,
        pairIndex,
        matches: [] as IndexedMatchItem[],
        fileCount: 0,
      }));
    }

    return pairs.map((pair, pairIndex) => {
      if (!pair.findCode.trim()) {
        return {
          pair,
          pairIndex,
          matches: [] as IndexedMatchItem[],
          fileCount: 0,
        };
      }
      const foundItems: IndexedMatchItem[] = [];
      const fileSet = new Set<string>();
      for (const f of searchableFiles) {
        const found = findCodeBlockMatchesInText({
          filePath: f.path,
          text: f.content,
          findBlock: pair.findCode,
          smartWhitespace,
          caseSensitive,
        });
        if (found.length > 0) {
          fileSet.add(f.path);
          for (const m of found) {
            foundItems.push({
              key: `${pair.id}::${m.id}`,
              pairId: pair.id,
              pairIndex,
              match: m,
              replacement: pair.replaceCode,
            });
          }
        }
      }
      return {
        pair,
        pairIndex,
        matches: foundItems,
        fileCount: fileSet.size,
      };
    });
  }, [isOpen, pairs, searchableFiles, smartWhitespace, caseSensitive]);

  const allMatchItems = useMemo(
    () => pairResults.flatMap((r) => r.matches),
    [pairResults],
  );

  const selectedRawItems = useMemo(
    () => allMatchItems.filter((item) => !deselectedIds[item.key]),
    [allMatchItems, deselectedIds],
  );

  const { accepted: acceptedItems, skippedOverlapKeys } = useMemo(
    () => resolveNonOverlappingCodeBlockItems(selectedRawItems),
    [selectedRawItems],
  );

  const uniqueMatchedFilesCount = useMemo(() => {
    const set = new Set<string>();
    for (const item of allMatchItems) {
      set.add(item.match.filePath);
    }
    return set.size;
  }, [allMatchItems]);

  const activePairIdsWithMatches = useMemo(() => {
    const set = new Set<string>();
    for (const item of acceptedItems) {
      set.add(item.pairId);
    }
    return set;
  }, [acceptedItems]);

  const hasAnyFindCode = useMemo(
    () => pairs.some((p) => p.findCode.trim().length > 0),
    [pairs],
  );

  const hasAnyText = useMemo(
    () => pairs.some((p) => p.findCode.length > 0 || p.replaceCode.length > 0),
    [pairs],
  );

  if (!isOpen) return null;

  const updatePair = (pairId: string, updater: (prev: SwapPair) => SwapPair) => {
    setPairs((prev) => prev.map((p) => (p.id === pairId ? updater(p) : p)));
  };

  const clearPairDeselections = (pairId: string) => {
    const prefix = `${pairId}::`;
    setDeselectedIds((prev) => {
      let changed = false;
      const next: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (k.startsWith(prefix)) {
          changed = true;
        } else {
          next[k] = v;
        }
      }
      return changed ? next : prev;
    });
  };

  const handleAddPair = () => {
    const newPair = createSwapPair();
    setPairs((prev) => [...prev, newPair]);
    window.setTimeout(() => {
      const target = findTextareaRefs.current[newPair.id];
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target?.focus();
    }, 45);
  };

  const handleRemovePair = (pairId: string) => {
    if (pairs.length <= 1) return;
    clearPairDeselections(pairId);
    setPairs((prev) => prev.filter((p) => p.id !== pairId));
  };

  const handleClearAllPairs = () => {
    const fresh = createSwapPair();
    setPairs([fresh]);
    setDeselectedIds({});
    window.setTimeout(() => {
      findTextareaRefs.current[fresh.id]?.focus();
    }, 30);
  };

  const handleFlipPair = (pairId: string) => {
    clearPairDeselections(pairId);
    updatePair(pairId, (p) => ({
      ...p,
      findCode: p.replaceCode,
      replaceCode: p.findCode,
    }));
  };

  const handlePasteClipboard = async (pairId: string, target: 'find' | 'replace') => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        onNotify('Clipboard is empty.');
        return;
      }
      if (target === 'find') {
        clearPairDeselections(pairId);
        updatePair(pairId, (p) => ({ ...p, findCode: text, collapsed: false }));
      } else {
        updatePair(pairId, (p) => ({ ...p, replaceCode: text, collapsed: false }));
      }
    } catch {
      onNotify('Paste directly inside the box with Ctrl/Cmd + V.');
      if (target === 'find') findTextareaRefs.current[pairId]?.focus();
      else replaceTextareaRefs.current[pairId]?.focus();
    }
  };

  const handleApplySwap = () => {
    if (isReadOnly || acceptedItems.length === 0) return;

    const byFile = new Map<string, CodeBlockReplacementItem[]>();
    for (const item of acceptedItems) {
      const list = byFile.get(item.match.filePath) || [];
      list.push({
        pairId: item.pairId,
        pairIndex: item.pairIndex,
        match: item.match,
        replacement: item.replacement,
      });
      byFile.set(item.match.filePath, list);
    }

    const undoEntries: UndoEntry[] = [];
    const updates: Array<{ path: string; nextContent: string; focusLine?: number }> = [];

    for (const [filePath, fileItems] of byFile.entries()) {
      const targetFile = files.find((f) => f.path === filePath && !f.isBinary);
      if (!targetFile) continue;

      const sortedFirstLine = [...fileItems].sort(
        (a, b) => a.match.startLine - b.match.startLine,
      )[0]?.match.startLine;

      const nextContent = applyMultiCodeBlockReplacements({
        text: targetFile.content,
        items: fileItems,
      });

      if (nextContent !== targetFile.content) {
        undoEntries.push({ path: filePath, previousContent: targetFile.content });
        updates.push({
          path: filePath,
          nextContent,
          focusLine: sortedFirstLine,
        });
      }
    }

    if (updates.length === 0) return;
    setLastUndo(undoEntries);
    onApplyFileUpdates(updates);

    const totalReplaced = acceptedItems.length;
    const swapCount = activePairIdsWithMatches.size;
    if (swapCount > 1) {
      onNotify(
        `Applied ${swapCount} swaps (${totalReplaced} ${
          totalReplaced === 1 ? 'code block' : 'code blocks'
        }) across ${updates.length} ${updates.length === 1 ? 'file' : 'files'}.`,
      );
    } else {
      onNotify(
        `Replaced ${totalReplaced} ${totalReplaced === 1 ? 'code block' : 'code blocks'} across ${
          updates.length
        } ${updates.length === 1 ? 'file' : 'files'}.`,
      );
    }
  };

  const handleUndoSwap = () => {
    if (!lastUndo || lastUndo.length === 0 || isReadOnly) return;
    onApplyFileUpdates(
      lastUndo.map((u) => ({
        path: u.path,
        nextContent: u.previousContent,
      })),
    );
    setLastUndo(null);
    onNotify('Restored code before last swap.');
  };

  const allSelected = allMatchItems.length > 0 && selectedRawItems.length === allMatchItems.length;

  const handleToggleAllMatches = () => {
    if (allSelected) {
      const next: Record<string, boolean> = {};
      for (const item of allMatchItems) {
        next[item.key] = true;
      }
      setDeselectedIds(next);
    } else {
      setDeselectedIds({});
    }
  };

  const isMultiPair = pairs.length > 1;
  const swapCountLabel = activePairIdsWithMatches.size;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-zinc-950/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Instant Code Swap"
    >
      <div
        className="animate-ui-pop w-full max-w-4xl max-h-[90vh] bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && acceptedItems.length > 0 && !isReadOnly) {
            e.preventDefault();
            handleApplySwap();
          }
        }}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-3 bg-white dark:bg-zinc-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-900 flex items-center justify-center shrink-0">
              <Code2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 truncate">
                Quick Code Swap
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                Paste old and replacement blocks to swap across files in one step.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Code Swap"
            className="p-1.5 text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Unified Controls Toolbar */}
        <div className="px-5 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/40 flex flex-wrap items-center justify-between gap-2.5">
          {/* Scope Segmented Switch */}
          <div className="inline-flex items-center p-0.5 bg-zinc-200/65 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-lg">
            <button
              type="button"
              onClick={() => setScope('project')}
              className={`h-7 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer whitespace-nowrap ${
                scope === 'project'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              All Project Files
            </button>
            <button
              type="button"
              disabled={!activeFilePath}
              onClick={() => setScope('file')}
              className={`h-7 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                scope === 'file'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {activeFilePath ? activeFilePath.split('/').pop() : 'Current File'}
            </button>
          </div>

          {/* Matching Options & Add Pair */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSmartWhitespace((v) => !v)}
              aria-pressed={smartWhitespace}
              title="Ignore indentation & spacing differences and auto-align replacement indentation"
              className={`h-8 inline-flex items-center gap-1.5 px-2.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                smartWhitespace
                  ? 'bg-blue-50/85 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200/90 dark:border-blue-800/80'
                  : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/60'
              }`}
            >
              {smartWhitespace && <Check className="w-3 h-3" />}
              <span>Smart indent</span>
            </button>

            <button
              type="button"
              onClick={() => setCaseSensitive((v) => !v)}
              aria-pressed={caseSensitive}
              title="Toggle exact uppercase/lowercase matching"
              className={`h-8 inline-flex items-center gap-1.5 px-2.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                caseSensitive
                  ? 'bg-blue-50/85 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200/90 dark:border-blue-800/80'
                  : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/60'
              }`}
            >
              <span className="font-mono text-[11px] font-semibold">Aa</span>
              <span>Match case</span>
            </button>

            <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-800 mx-0.5 hidden sm:block" />

            <button
              type="button"
              onClick={handleAddPair}
              disabled={isReadOnly}
              className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-all duration-150 active:scale-[0.98] disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Add Pair</span>
            </button>
          </div>
        </div>

        {/* Scrollable Swap Pair Cards */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-zinc-50/50 dark:bg-zinc-950 px-5 py-4 space-y-3">
          {pairResults.map(({ pair, pairIndex, matches: pairMatches, fileCount }) => {
            const findLineCount = pair.findCode
              ? pair.findCode.replace(/\r\n/g, '\n').split('\n').length
              : 0;
            const replaceLineCount = pair.replaceCode
              ? pair.replaceCode.replace(/\r\n/g, '\n').split('\n').length
              : 0;
            const firstPreviewLine =
              pair.findCode
                .split('\n')
                .map((l) => l.trim())
                .find((l) => l.length > 0) || '';

            return (
              <div
                key={pair.id}
                className="rounded-xl border border-zinc-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden shadow-2xs transition-colors"
              >
                {/* Clean Unified Card Header */}
                <div className="h-9 px-3.5 bg-zinc-50/75 dark:bg-zinc-900/50 border-b border-zinc-200/75 dark:border-zinc-800/80 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      isMultiPair &&
                      updatePair(pair.id, (p) => ({ ...p, collapsed: !p.collapsed }))
                    }
                    className={`flex items-center gap-2 min-w-0 flex-1 text-left ${
                      isMultiPair ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <span className="font-mono text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 tabular-nums shrink-0">
                      #{pairIndex + 1}
                    </span>
                    <span className="text-zinc-300 dark:text-zinc-700">·</span>
                    {!pair.findCode.trim() ? (
                      <span className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
                        Waiting for code
                      </span>
                    ) : pairMatches.length === 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400 truncate">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                        No match found
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums truncate">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                        {pairMatches.length} {pairMatches.length === 1 ? 'match' : 'matches'} in{' '}
                        {fileCount} {fileCount === 1 ? 'file' : 'files'}
                      </span>
                    )}
                    {pair.collapsed && firstPreviewLine && (
                      <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 truncate hidden sm:inline">
                        — {firstPreviewLine}
                      </span>
                    )}
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleFlipPair(pair.id)}
                      disabled={!pair.findCode && !pair.replaceCode}
                      title="Flip Find & Replace"
                      className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded transition-colors disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3 h-3" />
                      <span className="hidden sm:inline">Flip</span>
                    </button>
                    {isMultiPair && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            updatePair(pair.id, (p) => ({ ...p, collapsed: !p.collapsed }))
                          }
                          title={pair.collapsed ? 'Expand pair' : 'Collapse pair'}
                          className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                        >
                          {pair.collapsed ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronUp className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemovePair(pair.id)}
                          title={`Remove pair #${pairIndex + 1}`}
                          aria-label={`Remove pair #${pairIndex + 1}`}
                          className="p-1 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Split Dual-Pane Editor Surface (No Double-Nested Borders) */}
                {!pair.collapsed && (
                  <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-zinc-200/80 dark:divide-zinc-800/80">
                    {/* Find Column */}
                    <div className="flex flex-col focus-within:bg-blue-50/15 dark:focus-within:bg-blue-950/10 transition-colors">
                      <div className="px-3.5 py-2 border-b border-zinc-100 dark:border-zinc-800/70 flex items-center justify-between gap-2">
                        <label
                          htmlFor={`code-swap-find-${pair.id}`}
                          className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-2"
                        >
                          <span>Find</span>
                          {findLineCount > 0 && (
                            <span className="font-mono font-normal normal-case tracking-normal text-zinc-400 tabular-nums">
                              {findLineCount}L
                            </span>
                          )}
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handlePasteClipboard(pair.id, 'find')}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                          >
                            <ClipboardPaste className="w-3 h-3" />
                            <span>Paste</span>
                          </button>
                          {pair.findCode && (
                            <button
                              type="button"
                              onClick={() => {
                                clearPairDeselections(pair.id);
                                updatePair(pair.id, (p) => ({ ...p, findCode: '' }));
                              }}
                              className="px-1.5 py-0.5 text-[11px] text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                      <textarea
                        id={`code-swap-find-${pair.id}`}
                        ref={(el) => {
                          findTextareaRefs.current[pair.id] = el;
                        }}
                        value={pair.findCode}
                        onChange={(e) => {
                          const val = e.target.value;
                          clearPairDeselections(pair.id);
                          updatePair(pair.id, (p) => ({ ...p, findCode: val }));
                        }}
                        spellCheck={false}
                        placeholder="Paste code block to find…"
                        className={`w-full ${
                          isMultiPair ? 'h-28' : 'h-44'
                        } px-3.5 py-2.5 text-xs leading-relaxed font-mono bg-transparent text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none resize-none`}
                      />
                    </div>

                    {/* Replace Column */}
                    <div className="flex flex-col focus-within:bg-blue-50/15 dark:focus-within:bg-blue-950/10 transition-colors">
                      <div className="px-3.5 py-2 border-b border-zinc-100 dark:border-zinc-800/70 flex items-center justify-between gap-2">
                        <label
                          htmlFor={`code-swap-replace-${pair.id}`}
                          className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-2"
                        >
                          <span>Replace with</span>
                          {replaceLineCount > 0 && (
                            <span className="font-mono font-normal normal-case tracking-normal text-zinc-400 tabular-nums">
                              {replaceLineCount}L
                            </span>
                          )}
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handlePasteClipboard(pair.id, 'replace')}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                          >
                            <ClipboardPaste className="w-3 h-3" />
                            <span>Paste</span>
                          </button>
                          {pair.replaceCode && (
                            <button
                              type="button"
                              onClick={() =>
                                updatePair(pair.id, (p) => ({ ...p, replaceCode: '' }))
                              }
                              className="px-1.5 py-0.5 text-[11px] text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                      <textarea
                        id={`code-swap-replace-${pair.id}`}
                        ref={(el) => {
                          replaceTextareaRefs.current[pair.id] = el;
                        }}
                        value={pair.replaceCode}
                        onChange={(e) => {
                          const val = e.target.value;
                          updatePair(pair.id, (p) => ({ ...p, replaceCode: val }));
                        }}
                        disabled={isReadOnly}
                        spellCheck={false}
                        placeholder="Paste replacement code…"
                        className={`w-full ${
                          isMultiPair ? 'h-28' : 'h-44'
                        } px-3.5 py-2.5 text-xs leading-relaxed font-mono bg-transparent text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none resize-none disabled:opacity-60`}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Add Pair / Reset Row */}
          <div className="flex items-center gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={handleAddPair}
              disabled={isReadOnly}
              className="flex-1 h-9 inline-flex items-center justify-center gap-2 px-3.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 bg-white/80 dark:bg-zinc-900/40 hover:bg-white dark:hover:bg-zinc-900 hover:text-zinc-950 dark:hover:text-zinc-100 border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600 rounded-xl transition-all duration-150 active:scale-[0.99] disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Add Find &amp; Replace Pair</span>
            </button>
            {(isMultiPair || hasAnyText) && (
              <button
                type="button"
                onClick={handleClearAllPairs}
                className="h-9 px-3.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl transition-colors cursor-pointer shrink-0"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Pinned Live Match Detection Drawer (Always Visible Above Footer) */}
        <div className="border-t border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-zinc-950">
          <div className="px-5 py-2.5 bg-zinc-50/70 dark:bg-zinc-900/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200 min-w-0">
              <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              {!hasAnyFindCode ? (
                <span className="text-zinc-500 dark:text-zinc-400 font-normal truncate">
                  Matches appear automatically as soon as you paste code above.
                </span>
              ) : allMatchItems.length === 0 ? (
                <span className="text-amber-700 dark:text-amber-400 truncate">
                  No matching code blocks found{scope === 'file' ? ' in this file' : ''}.
                </span>
              ) : (
                <span className="tabular-nums truncate">
                  {allMatchItems.length} {allMatchItems.length === 1 ? 'match' : 'matches'} across{' '}
                  {uniqueMatchedFilesCount}{' '}
                  {uniqueMatchedFilesCount === 1 ? 'file' : 'files'}
                  {isMultiPair && swapCountLabel > 0
                    ? ` · ${swapCountLabel} ${swapCountLabel === 1 ? 'pair' : 'pairs'} active`
                    : ''}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {allMatchItems.length === 0 && hasAnyFindCode && (
                <>
                  {scope === 'file' && (
                    <button
                      type="button"
                      onClick={() => setScope('project')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Search all files
                    </button>
                  )}
                  {!smartWhitespace && (
                    <button
                      type="button"
                      onClick={() => setSmartWhitespace(true)}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Enable Smart indent
                    </button>
                  )}
                  {caseSensitive && (
                    <button
                      type="button"
                      onClick={() => setCaseSensitive(false)}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Ignore case
                    </button>
                  )}
                </>
              )}

              {allMatchItems.length > 1 && (
                <button
                  type="button"
                  onClick={handleToggleAllMatches}
                  className="text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                >
                  {allSelected ? 'Deselect all' : 'Select all'}
                </button>
              )}

              {allMatchItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMatchesExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <span>{matchesExpanded ? 'Hide' : 'Preview'}</span>
                  {matchesExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>

          {allMatchItems.length > 0 && matchesExpanded && (
            <div className="max-h-40 overflow-y-auto border-t border-zinc-200/70 dark:border-zinc-800/80 divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {allMatchItems.map((item) => {
                const { match: m } = item;
                const checked = !deselectedIds[item.key];
                const isOverlapped = checked && skippedOverlapKeys.has(item.key);
                const previewLines = m.matchedText
                  .split('\n')
                  .map((l) => l.trimEnd())
                  .filter((l, idx, arr) => l.trim().length > 0 || (idx > 0 && idx < arr.length - 1));
                const compactPreview =
                  previewLines.length <= 2
                    ? previewLines.join('\n')
                    : `${previewLines[0]}\n${previewLines[1]} … (+${previewLines.length - 2} lines)`;

                return (
                  <div
                    key={item.key}
                    className={`px-5 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 text-xs space-y-1 ${
                      isOverlapped ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setDeselectedIds((prev) => ({
                              ...prev,
                              [item.key]: !prev[item.key],
                            }))
                          }
                          className="w-3.5 h-3.5 rounded border-zinc-300 dark:border-zinc-600 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                        />
                        {isMultiPair && (
                          <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 shrink-0 tabular-nums">
                            #{item.pairIndex + 1}
                          </span>
                        )}
                        <FileCode2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {m.filePath}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-zinc-400 shrink-0">
                          L{m.startLine}
                          {m.endLine > m.startLine ? `–${m.endLine}` : ''}
                        </span>
                        {m.matchMode === 'smart-indent' && (
                          <span className="text-[11px] text-blue-600 dark:text-blue-400 shrink-0">
                            · auto-indent
                          </span>
                        )}
                        {m.matchMode === 'fuzzy' && (
                          <span className="text-[11px] text-amber-700 dark:text-amber-400 shrink-0">
                            · partial
                          </span>
                        )}
                        {isOverlapped && (
                          <span className="text-[11px] text-amber-700 dark:text-amber-400 shrink-0">
                            · overlaps earlier swap
                          </span>
                        )}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToMatch(m.filePath, m.startLine, m.start, m.end);
                          onClose();
                        }}
                        className="text-[11px] font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 shrink-0 cursor-pointer"
                      >
                        View
                      </button>
                    </div>
                    <pre className="ml-5.5 px-2.5 py-1 rounded-md bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-200/60 dark:border-zinc-800/80 text-[11px] leading-snug font-mono text-zinc-600 dark:text-zinc-400 overflow-x-auto whitespace-pre">
                      {compactPreview}
                    </pre>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {lastUndo && !isReadOnly ? (
              <button
                type="button"
                onClick={handleUndoSwap}
                className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Undo Last Swap</span>
              </button>
            ) : (
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                Press <kbd className="font-mono text-zinc-500 dark:text-zinc-400">Ctrl/⌘ + Enter</kbd> to apply
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isReadOnly || acceptedItems.length === 0}
              onClick={handleApplySwap}
              className="h-8 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-40 rounded-lg shadow-xs transition-all duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <span>
                {swapCountLabel > 1
                  ? `Apply ${swapCountLabel} Swaps (${acceptedItems.length})`
                  : acceptedItems.length > 1
                    ? `Replace ${acceptedItems.length} Matches`
                    : 'Replace Code'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
