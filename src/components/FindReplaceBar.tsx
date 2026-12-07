import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Replace,
  ReplaceAll,
  Search,
  X,
} from 'lucide-react';
import { FindReplaceOptions, TextMatch } from '../utils/findReplace';
import { LanguageFileIcon } from './ProviderLogos';

export interface ProjectSearchFileResult {
  path: string;
  matches: TextMatch[];
}

interface FindReplaceBarProps {
  isOpen: boolean;
  showReplace: boolean;
  onToggleReplace: () => void;
  scope: 'file' | 'project';
  onScopeChange: (scope: 'file' | 'project') => void;
  findQuery: string;
  onFindQueryChange: (q: string) => void;
  replaceQuery: string;
  onReplaceQueryChange: (q: string) => void;
  options: FindReplaceOptions;
  onToggleOption: (key: keyof FindReplaceOptions) => void;
  regexError: string | null;
  activeFileMatches: TextMatch[];
  activeMatchIndex: number;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onReplaceCurrent: () => void;
  onReplaceAllInFile: () => void;
  projectResults: ProjectSearchFileResult[];
  totalProjectMatches: number;
  onSelectProjectMatch: (filePath: string, match: TextMatch) => void;
  onReplaceInProjectFile: (filePath: string) => void;
  onReplaceAllInProject: () => void;
  isReadOnly?: boolean;
  hasActiveTextFile: boolean;
  onOpenCodeSwap?: (pastedFindCode?: string) => void;
  onClose: () => void;
}

export const FindReplaceBar: React.FC<FindReplaceBarProps> = ({
  isOpen,
  showReplace,
  onToggleReplace,
  scope,
  onScopeChange,
  findQuery,
  onFindQueryChange,
  replaceQuery,
  onReplaceQueryChange,
  options,
  onToggleOption,
  regexError,
  activeFileMatches,
  activeMatchIndex,
  onPrevMatch,
  onNextMatch,
  onReplaceCurrent,
  onReplaceAllInFile,
  projectResults,
  totalProjectMatches,
  onSelectProjectMatch,
  onReplaceInProjectFile,
  onReplaceAllInProject,
  isReadOnly = false,
  hasActiveTextFile,
  onOpenCodeSwap,
  onClose,
}) => {
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen, scope]);

  if (!isOpen) return null;

  const activeCount = activeFileMatches.length;
  const hasQuery = findQuery.length > 0;
  const isNoMatches =
    hasQuery &&
    !regexError &&
    ((scope === 'file' && activeCount === 0) ||
      (scope === 'project' && totalProjectMatches === 0));

  const displayMatchCounter = !hasQuery
    ? null
    : regexError
      ? 'Invalid regex'
      : scope === 'file'
        ? activeCount === 0
          ? 'No results'
          : `${activeMatchIndex + 1} / ${activeCount}`
        : totalProjectMatches === 0
          ? 'No results'
          : `${totalProjectMatches} in ${projectResults.length} ${
              projectResults.length === 1 ? 'file' : 'files'
            }`;

  return (
    <div
      className="shrink-0 border-b border-zinc-200/90 dark:border-zinc-800/90 bg-zinc-50/90 dark:bg-[#0c0d10] px-3 py-2"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex items-start gap-1.5">
        {/* Expand / Collapse Replace Toggle */}
        <button
          type="button"
          onClick={onToggleReplace}
          title={showReplace ? 'Hide replace' : 'Show replace'}
          aria-label={showReplace ? 'Hide replace' : 'Show replace'}
          aria-expanded={showReplace}
          className="w-6 h-7 inline-flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/80 rounded-md transition-colors cursor-pointer shrink-0"
        >
          {showReplace ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Aligned Find + Replace Rows */}
        <div className="flex-1 min-w-0 space-y-1.5">
          {/* Top Row: Scope + Unified Find Input + Match Navigation + Code Swap + Close */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Scope Switcher */}
            <div
              role="tablist"
              aria-label="Search scope"
              className="inline-flex items-center h-7 p-0.5 bg-zinc-200/65 dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-md shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={scope === 'file'}
                onClick={() => onScopeChange('file')}
                className={`h-full px-2.5 text-[11px] font-medium rounded-[4px] transition-all cursor-pointer whitespace-nowrap ${
                  scope === 'file'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-2xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                This File
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scope === 'project'}
                onClick={() => onScopeChange('project')}
                className={`h-full px-2.5 text-[11px] font-medium rounded-[4px] transition-all cursor-pointer whitespace-nowrap ${
                  scope === 'project'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-2xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                All Files
              </button>
            </div>

            {/* Unified Find Input with Inline Clear & Search Options */}
            <div
              className={`flex-1 min-w-[210px] h-7 flex items-center bg-white dark:bg-zinc-900/90 border rounded-md transition-colors ${
                regexError
                  ? 'border-rose-500/80 focus-within:border-rose-500 focus-within:ring-1 focus-within:ring-rose-500/20'
                  : 'border-zinc-200/90 dark:border-zinc-800 focus-within:border-zinc-400 dark:focus-within:border-zinc-600 focus-within:ring-1 focus-within:ring-blue-500/20'
              }`}
            >
              <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 ml-2.5 shrink-0 pointer-events-none" />
              <input
                ref={findInputRef}
                type="text"
                value={findQuery}
                onChange={(e) => onFindQueryChange(e.target.value)}
                onPaste={(e) => {
                  if (!onOpenCodeSwap) return;
                  const pasted = e.clipboardData?.getData('text') || '';
                  if (pasted.includes('\n')) {
                    e.preventDefault();
                    onOpenCodeSwap(pasted);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && scope === 'file') {
                    e.preventDefault();
                    if (e.shiftKey) {
                      onPrevMatch();
                    } else {
                      onNextMatch();
                    }
                  }
                }}
                placeholder={
                  scope === 'file'
                    ? 'Find in current file...'
                    : 'Search across all workspace files...'
                }
                aria-label="Find text"
                className="flex-1 min-w-0 h-full bg-transparent px-2 text-xs font-mono text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
              />

              {hasQuery && (
                <button
                  type="button"
                  onClick={() => {
                    onFindQueryChange('');
                    findInputRef.current?.focus();
                  }}
                  title="Clear search"
                  aria-label="Clear search"
                  className="p-0.5 mr-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              )}

              <span
                aria-hidden="true"
                className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800 mx-1 shrink-0"
              />

              {/* Inline Modifiers: Case, Whole Word, Regex */}
              <div className="flex items-center gap-0.5 pr-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleOption('caseSensitive')}
                  title="Match Case"
                  aria-pressed={options.caseSensitive}
                  className={`h-5 px-1.5 text-[11px] font-mono rounded-[4px] transition-colors cursor-pointer ${
                    options.caseSensitive
                      ? 'bg-blue-600/15 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold ring-1 ring-inset ring-blue-500/30'
                      : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  Aa
                </button>
                <button
                  type="button"
                  onClick={() => onToggleOption('wholeWord')}
                  title="Match Whole Word"
                  aria-pressed={options.wholeWord}
                  className={`h-5 px-1.5 text-[11px] font-mono rounded-[4px] transition-colors cursor-pointer ${
                    options.wholeWord
                      ? 'bg-blue-600/15 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold ring-1 ring-inset ring-blue-500/30'
                      : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  \b
                </button>
                <button
                  type="button"
                  onClick={() => onToggleOption('useRegex')}
                  title="Use Regular Expression"
                  aria-pressed={options.useRegex}
                  className={`h-5 px-1.5 text-[11px] font-mono rounded-[4px] transition-colors cursor-pointer ${
                    options.useRegex
                      ? 'bg-blue-600/15 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold ring-1 ring-inset ring-blue-500/30'
                      : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  .*
                </button>
              </div>
            </div>

            {/* Match Counter + Step Controls + Utility Actions */}
            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
              {displayMatchCounter && (
                <span
                  className={`text-[11px] font-mono tabular-nums px-1.5 whitespace-nowrap ${
                    regexError || isNoMatches
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {displayMatchCounter}
                </span>
              )}

              {scope === 'file' && (
                <div className="inline-flex items-center h-7 bg-white dark:bg-zinc-900/90 border border-zinc-200/90 dark:border-zinc-800 rounded-md divide-x divide-zinc-200/90 dark:divide-zinc-800 overflow-hidden shrink-0">
                  <button
                    type="button"
                    disabled={activeCount === 0}
                    onClick={onPrevMatch}
                    title="Previous match (Shift + Enter)"
                    aria-label="Previous match"
                    className="w-7 h-full inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={activeCount === 0}
                    onClick={onNextMatch}
                    title="Next match (Enter)"
                    aria-label="Next match"
                    className="w-7 h-full inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {onOpenCodeSwap && (
                <button
                  type="button"
                  onClick={() => onOpenCodeSwap(findQuery)}
                  title="Paste multi-line code blocks to find & replace (Ctrl/Cmd + Shift + H)"
                  className="inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900/90 border border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-white rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeftRight className="w-3 h-3 text-zinc-500 dark:text-zinc-400" />
                  <span>Code Swap</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                title="Close Find & Replace (Esc)"
                aria-label="Close Find & Replace"
                className="w-7 h-7 inline-flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Replace Row (Cleanly aligned with Find Row) */}
          {showReplace && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex-1 min-w-[210px] h-7 flex items-center bg-white dark:bg-zinc-900/90 border border-zinc-200/90 dark:border-zinc-800 rounded-md focus-within:border-zinc-400 dark:focus-within:border-zinc-600 focus-within:ring-1 focus-within:ring-blue-500/20 transition-colors">
                <Replace className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 ml-2.5 shrink-0 pointer-events-none" />
                <input
                  type="text"
                  value={replaceQuery}
                  onChange={(e) => onReplaceQueryChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isReadOnly) {
                      e.preventDefault();
                      if (scope === 'file') {
                        if (e.metaKey || e.ctrlKey) {
                          onReplaceAllInFile();
                        } else {
                          onReplaceCurrent();
                        }
                      } else if (totalProjectMatches > 0) {
                        onReplaceAllInProject();
                      }
                    }
                  }}
                  disabled={isReadOnly}
                  placeholder={isReadOnly ? 'Viewer mode: read-only' : 'Replace with...'}
                  aria-label="Replace with text"
                  className="flex-1 min-w-0 h-full bg-transparent px-2 text-xs font-mono text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
                />
                {replaceQuery.length > 0 && !isReadOnly && (
                  <button
                    type="button"
                    onClick={() => onReplaceQueryChange('')}
                    title="Clear replacement text"
                    aria-label="Clear replacement text"
                    className="p-0.5 mr-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {scope === 'file' ? (
                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  <button
                    type="button"
                    disabled={isReadOnly || !hasActiveTextFile || activeCount === 0}
                    onClick={onReplaceCurrent}
                    title="Replace current match (Enter)"
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900/90 border border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-zinc-900/90 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <Replace className="w-3 h-3 text-zinc-500 dark:text-zinc-400" />
                    <span>Replace</span>
                  </button>
                  <button
                    type="button"
                    disabled={isReadOnly || !hasActiveTextFile || activeCount === 0}
                    onClick={onReplaceAllInFile}
                    title="Replace all matches in current file (Ctrl/Cmd + Enter)"
                    className="inline-flex items-center gap-1.5 h-7 px-3 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:hover:bg-blue-600 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <ReplaceAll className="w-3 h-3" />
                    <span>Replace All</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isReadOnly || totalProjectMatches === 0}
                  onClick={onReplaceAllInProject}
                  title="Replace all matches across every file"
                  className="inline-flex items-center gap-1.5 h-7 px-3 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:hover:bg-blue-600 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0 ml-auto whitespace-nowrap"
                >
                  <ReplaceAll className="w-3 h-3" />
                  <span className="tabular-nums">Replace All ({totalProjectMatches})</span>
                </button>
              )}
            </div>
          )}

          {/* Regex Error Notice */}
          {regexError && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400">{regexError}</p>
          )}
        </div>
      </div>

      {/* Project-Wide Match List */}
      {scope === 'project' && findQuery && !regexError && (
        <div className="mt-2 max-h-52 overflow-y-auto border-t border-zinc-200/80 dark:border-zinc-800/90 pt-1.5 space-y-1">
          {projectResults.length === 0 ? (
            <p className="px-2 py-2 text-xs text-zinc-500 dark:text-zinc-400">
              No matches found across workspace text files.
            </p>
          ) : (
            projectResults.map((group) => {
              const isCollapsed = Boolean(collapsedFiles[group.path]);
              return (
                <div key={group.path} className="space-y-0.5">
                  <div className="group flex items-center justify-between gap-2 px-1.5 py-1 rounded-md hover:bg-zinc-200/50 dark:hover:bg-zinc-900">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedFiles((prev) => ({
                          ...prev,
                          [group.path]: !prev[group.path],
                        }))
                      }
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-3 h-3 text-zinc-400 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3 h-3 text-zinc-400 shrink-0" />
                      )}
                      <LanguageFileIcon language={group.path} className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-[11px] font-mono font-medium text-zinc-800 dark:text-zinc-200 truncate">
                        {group.path}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0 ml-auto">
                        {group.matches.length} {group.matches.length === 1 ? 'match' : 'matches'}
                      </span>
                    </button>

                    {showReplace && !isReadOnly && (
                      <button
                        type="button"
                        onClick={() => onReplaceInProjectFile(group.path)}
                        title={`Replace ${group.matches.length} in ${group.path}`}
                        className="px-2 py-0.5 text-[10px] font-medium text-zinc-700 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        Replace file
                      </button>
                    )}
                  </div>

                  {!isCollapsed && (
                    <div className="pl-5 space-y-0.5">
                      {group.matches.slice(0, 60).map((m, idx) => {
                        const col0 = Math.max(0, m.column - 1);
                        const matchEndCol = col0 + m.matchText.length;
                        const rawBefore = m.lineText.slice(0, col0);
                        const trimmedBefore = rawBefore.replace(/^\s+/, '');
                        const compactBefore =
                          trimmedBefore.length > 36
                            ? `...${trimmedBefore.slice(-33)}`
                            : trimmedBefore;
                        const hitText = m.lineText.slice(col0, matchEndCol) || m.matchText;
                        const afterText = m.lineText.slice(matchEndCol);

                        return (
                          <button
                            key={`${group.path}-${m.start}-${idx}`}
                            type="button"
                            onClick={() => onSelectProjectMatch(group.path, m)}
                            className="w-full px-2 py-1 text-left text-[11px] font-mono text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-900 rounded flex items-center gap-2 transition-colors cursor-pointer"
                          >
                            <span className="text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums w-8 shrink-0 text-right">
                              {m.line}
                            </span>
                            <span className="truncate">
                              {compactBefore}
                              <mark className="bg-amber-200/80 dark:bg-blue-500/25 text-zinc-950 dark:text-blue-200 rounded-[2px] px-0.5 font-medium">
                                {hitText}
                              </mark>
                              {afterText}
                            </span>
                          </button>
                        );
                      })}
                      {group.matches.length > 60 && (
                        <div className="px-2 py-0.5 text-[10px] text-zinc-400">
                          +{group.matches.length - 60} more matches in this file
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
