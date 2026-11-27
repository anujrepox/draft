import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileCode2,
  Replace,
  ReplaceAll,
  Search,
  X,
} from 'lucide-react';
import { FindReplaceOptions, TextMatch } from '../utils/findReplace';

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
  const displayMatchCounter =
    scope === 'file'
      ? !findQuery
        ? 'Find'
        : regexError
          ? 'Invalid regex'
          : activeCount === 0
            ? 'No results'
            : `${activeMatchIndex + 1} of ${activeCount}`
      : !findQuery
        ? 'Search all files'
        : regexError
          ? 'Invalid regex'
          : `${totalProjectMatches} in ${projectResults.length} ${
              projectResults.length === 1 ? 'file' : 'files'
            }`;

  return (
    <div
      className="shrink-0 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/95 dark:bg-zinc-950/95 px-3 py-2 space-y-1.5"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      {/* Top Row: Scope Switcher + Find Input + Options + Navigation */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleReplace}
          title={showReplace ? 'Hide replace' : 'Show replace'}
          aria-label={showReplace ? 'Hide replace' : 'Show replace'}
          className="p-1 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 rounded transition-colors cursor-pointer shrink-0"
        >
          {showReplace ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Scope Switch: Current File vs All Files */}
        <div className="flex items-center p-0.5 bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md shrink-0">
          <button
            type="button"
            onClick={() => onScopeChange('file')}
            className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              scope === 'file'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            This File
          </button>
          <button
            type="button"
            onClick={() => onScopeChange('project')}
            className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              scope === 'project'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            All Files
          </button>
        </div>

        {/* Find Input */}
        <div className="relative flex-1 min-w-[180px] flex items-center">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none" />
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
            className={`w-full pl-8 pr-2 py-1 text-xs font-mono bg-white dark:bg-zinc-900 border rounded-md text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none ${
              regexError
                ? 'border-rose-500 focus:border-rose-500'
                : 'border-zinc-200 dark:border-zinc-800 focus:border-blue-600'
            }`}
          />
        </div>

        {/* Search Modifiers: Case, Whole Word, Regex */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onToggleOption('caseSensitive')}
            title="Match Case"
            aria-pressed={options.caseSensitive}
            className={`px-1.5 py-1 text-[11px] font-mono font-semibold rounded border transition-colors cursor-pointer ${
              options.caseSensitive
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            Aa
          </button>
          <button
            type="button"
            onClick={() => onToggleOption('wholeWord')}
            title="Match Whole Word"
            aria-pressed={options.wholeWord}
            className={`px-1.5 py-1 text-[11px] font-mono font-semibold rounded border transition-colors cursor-pointer ${
              options.wholeWord
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            \b
          </button>
          <button
            type="button"
            onClick={() => onToggleOption('useRegex')}
            title="Use Regular Expression"
            aria-pressed={options.useRegex}
            className={`px-1.5 py-1 text-[11px] font-mono font-semibold rounded border transition-colors cursor-pointer ${
              options.useRegex
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            .*
          </button>
        </div>

        {/* Match Counter & Next/Prev */}
        <span
          className={`text-[11px] font-mono tabular-nums px-1.5 whitespace-nowrap ${
            regexError
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          {displayMatchCounter}
        </span>

        {scope === 'file' && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={activeCount === 0}
              onClick={onPrevMatch}
              title="Previous match (Shift + Enter)"
              aria-label="Previous match"
              className="p-1 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 disabled:opacity-40 rounded cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={activeCount === 0}
              onClick={onNextMatch}
              title="Next match (Enter)"
              aria-label="Next match"
              className="p-1 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 disabled:opacity-40 rounded cursor-pointer"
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
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeftRight className="w-3 h-3" />
            <span>Code Swap</span>
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          title="Close Find & Replace (Esc)"
          aria-label="Close Find & Replace"
          className="p-1 text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 rounded cursor-pointer shrink-0 ml-auto"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Replace Row */}
      {showReplace && (
        <div className="flex flex-wrap items-center gap-1.5 pl-6">
          <div className="relative flex-1 min-w-[180px] flex items-center">
            <Replace className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none" />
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
              placeholder={
                isReadOnly
                  ? 'Viewer mode: read-only'
                  : 'Replace with...'
              }
              aria-label="Replace with text"
              className="w-full pl-8 pr-2 py-1 text-xs font-mono bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-600 disabled:opacity-60"
            />
          </div>

          {scope === 'file' ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isReadOnly || !hasActiveTextFile || activeCount === 0}
                onClick={onReplaceCurrent}
                title="Replace current match"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-45 rounded-md transition-colors cursor-pointer"
              >
                <Replace className="w-3 h-3" />
                <span>Replace</span>
              </button>
              <button
                type="button"
                disabled={isReadOnly || !hasActiveTextFile || activeCount === 0}
                onClick={onReplaceAllInFile}
                title="Replace all matches in current file"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-45 rounded-md transition-colors cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-45 rounded-md transition-colors cursor-pointer shrink-0"
            >
              <ReplaceAll className="w-3 h-3" />
              <span>Replace All ({totalProjectMatches})</span>
            </button>
          )}
        </div>
      )}

      {/* Regex error notice */}
      {regexError && (
        <p className="pl-6 text-[11px] text-rose-600 dark:text-rose-400">
          {regexError}
        </p>
      )}

      {/* Project-Wide Match List (when scope === 'project' and query is non-empty) */}
      {scope === 'project' && findQuery && !regexError && (
        <div className="max-h-52 overflow-y-auto border-t border-zinc-200/80 dark:border-zinc-800 pt-1.5 space-y-1">
          {projectResults.length === 0 ? (
            <p className="px-2 py-2 text-xs text-zinc-500 dark:text-zinc-400">
              No matches found across workspace text files.
            </p>
          ) : (
            projectResults.map((group) => {
              const isCollapsed = Boolean(collapsedFiles[group.path]);
              return (
                <div key={group.path} className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-zinc-200/50 dark:hover:bg-zinc-900">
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
                      <FileCode2 className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="text-[11px] font-mono font-medium text-zinc-800 dark:text-zinc-200 truncate">
                        {group.path}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400 tabular-nums shrink-0">
                        ({group.matches.length})
                      </span>
                    </button>

                    {showReplace && !isReadOnly && (
                      <button
                        type="button"
                        onClick={() => onReplaceInProjectFile(group.path)}
                        title={`Replace ${group.matches.length} in ${group.path}`}
                        className="px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded cursor-pointer shrink-0"
                      >
                        Replace file
                      </button>
                    )}
                  </div>

                  {!isCollapsed && (
                    <div className="pl-5 space-y-0.5">
                      {group.matches.slice(0, 60).map((m, idx) => (
                        <button
                          key={`${group.path}-${m.start}-${idx}`}
                          type="button"
                          onClick={() => onSelectProjectMatch(group.path, m)}
                          className="w-full px-2 py-0.5 text-left text-[11px] font-mono text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-900 rounded flex items-center gap-2 cursor-pointer"
                        >
                          <span className="text-[10px] text-zinc-400 tabular-nums w-8 shrink-0">
                            L{m.line}
                          </span>
                          <span className="truncate">{m.lineText.trim() || m.matchText}</span>
                        </button>
                      ))}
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
