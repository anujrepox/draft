import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ClipboardPaste,
  Folder,
  FolderOpen,
  FolderTree,
  X,
} from 'lucide-react';
import { WorkspaceFile } from '../types';
import { parseProjectStructure } from '../utils/structureParser';
import { LanguageFileIcon } from './ProviderLogos';

interface BulkStructureModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingFiles: WorkspaceFile[];
  existingFolders: string[];
  initialBaseFolder?: string;
  isReadOnly?: boolean;
  onCreateStructure: (payload: { folders: string[]; files: string[] }) => void;
  onNotify: (message: string) => void;
}

export const BulkStructureModal: React.FC<BulkStructureModalProps> = ({
  isOpen,
  onClose,
  existingFiles,
  existingFolders,
  initialBaseFolder = '',
  isReadOnly = false,
  onCreateStructure,
  onNotify,
}) => {
  const [rawInput, setRawInput] = useState('');
  const [baseFolder, setBaseFolder] = useState(initialBaseFolder);
  const [stripSingleRoot, setStripSingleRoot] = useState(false);
  const [excludedKeys, setExcludedKeys] = useState<Record<string, boolean>>({});

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setBaseFolder(initialBaseFolder);
    setExcludedKeys({});
    const timer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialBaseFolder]);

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

  const parsed = useMemo(
    () =>
      parseProjectStructure(rawInput, {
        baseFolder,
        stripSingleRoot,
      }),
    [rawInput, baseFolder, stripSingleRoot],
  );

  const existingFileSet = useMemo(
    () => new Set(existingFiles.map((f) => f.path.toLowerCase())),
    [existingFiles],
  );

  const existingFolderSet = useMemo(() => {
    const set = new Set(existingFolders.map((d) => d.toLowerCase()));
    for (const f of existingFiles) {
      const parts = f.path.split('/');
      for (let i = 1; i < parts.length; i++) {
        set.add(parts.slice(0, i).join('/').toLowerCase());
      }
    }
    return set;
  }, [existingFiles, existingFolders]);

  const availableWorkspaceFolders = useMemo(
    () => Array.from(existingFolderSet).sort((a, b) => a.localeCompare(b)),
    [existingFolderSet],
  );

  const previewStats = useMemo(() => {
    type PreviewRow = {
      key: string;
      path: string;
      kind: 'folder' | 'file';
      exists: boolean;
      depth: number;
    };

    const rows: PreviewRow[] = [
      ...parsed.folders.map((path) => ({
        key: `folder:${path.toLowerCase()}`,
        path,
        kind: 'folder' as const,
        exists: existingFolderSet.has(path.toLowerCase()),
        depth: path.split('/').length - 1,
      })),
      ...parsed.files.map((path) => ({
        key: `file:${path.toLowerCase()}`,
        path,
        kind: 'file' as const,
        exists: existingFileSet.has(path.toLowerCase()),
        depth: path.split('/').length - 1,
      })),
    ].sort((a, b) => {
      const aParts = a.path.split('/');
      const bParts = b.path.split('/');
      const minLen = Math.min(aParts.length, bParts.length);
      for (let i = 0; i < minLen; i++) {
        if (aParts[i] !== bParts[i]) {
          const aIsLeafFolder = a.kind === 'folder' || i < aParts.length - 1;
          const bIsLeafFolder = b.kind === 'folder' || i < bParts.length - 1;
          if (aIsLeafFolder !== bIsLeafFolder) return aIsLeafFolder ? -1 : 1;
          return aParts[i].localeCompare(bParts[i]);
        }
      }
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      return aParts.length - bParts.length;
    });

    const newFolders = rows
      .filter((r) => r.kind === 'folder' && !r.exists && !excludedKeys[r.key])
      .map((r) => r.path);
    const newFiles = rows
      .filter((r) => r.kind === 'file' && !r.exists && !excludedKeys[r.key])
      .map((r) => r.path);
    const existingCount = rows.filter((r) => r.exists).length;

    return { newFolders, newFiles, existingCount, rows };
  }, [parsed, existingFileSet, existingFolderSet, excludedKeys]);

  if (!isOpen) return null;

  const totalToCreate = previewStats.newFolders.length + previewStats.newFiles.length;

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        onNotify('Clipboard is empty.');
        return;
      }
      setExcludedKeys({});
      setRawInput(text);
    } catch {
      onNotify('Paste directly inside the box with Ctrl/Cmd + V.');
      textareaRef.current?.focus();
    }
  };

  const handleSubmit = () => {
    if (isReadOnly || totalToCreate === 0) return;
    onCreateStructure({
      folders: previewStats.newFolders,
      files: previewStats.newFiles,
    });
    setRawInput('');
    setExcludedKeys({});
    onClose();
  };

  const ctaLabel = (() => {
    if (previewStats.rows.length > 0 && totalToCreate === 0) return 'Nothing New to Create';
    if (totalToCreate === 0) return 'Create Structure';
    const parts: string[] = [];
    if (previewStats.newFolders.length > 0) {
      parts.push(
        `${previewStats.newFolders.length} ${
          previewStats.newFolders.length === 1 ? 'Folder' : 'Folders'
        }`,
      );
    }
    if (previewStats.newFiles.length > 0) {
      parts.push(
        `${previewStats.newFiles.length} ${
          previewStats.newFiles.length === 1 ? 'File' : 'Files'
        }`,
      );
    }
    return `Create ${parts.join(' & ')}`;
  })();

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-zinc-950/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Bulk Create Folders and Files"
    >
      <div
        className="animate-ui-pop w-full max-w-4xl max-h-[88vh] bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && totalToCreate > 0 && !isReadOnly) {
            e.preventDefault();
            handleSubmit();
          }
        }}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-3 bg-white dark:bg-zinc-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-900 flex items-center justify-center shrink-0">
              <FolderTree className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 truncate">
                Bulk Create Structure
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                Paste folders and file paths to create them all at once.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Bulk Create"
            className="p-1.5 text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200/80 dark:divide-zinc-800/80 overflow-hidden">
          {/* Left: Input Surface */}
          <div className="flex flex-col min-h-0 bg-white dark:bg-zinc-950 focus-within:bg-blue-50/[0.08] dark:focus-within:bg-blue-950/[0.08] transition-colors">
            <div className="h-10 px-4 border-b border-zinc-200/70 dark:border-zinc-800/80 flex items-center justify-between gap-2 bg-zinc-50/70 dark:bg-zinc-900/40 shrink-0">
              <label
                htmlFor="bulk-structure-input"
                className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Paste Paths or Tree
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handlePaste()}
                  className="h-7 inline-flex items-center gap-1.5 px-2.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste</span>
                </button>
                {rawInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawInput('');
                      setExcludedKeys({});
                    }}
                    className="h-7 px-2 text-xs font-medium text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <textarea
              id="bulk-structure-input"
              ref={textareaRef}
              value={rawInput}
              onChange={(e) => {
                setExcludedKeys({});
                setRawInput(e.target.value);
              }}
              disabled={isReadOnly}
              spellCheck={false}
              placeholder={`index.html\nstyles/main.css\nscripts/app.js\nassets/images/`}
              className="flex-1 min-h-[250px] w-full px-4 py-3.5 text-[12.5px] leading-[1.65] font-mono bg-transparent text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none resize-none"
            />

            {/* Target Folder Bar */}
            <div className="px-4 py-2.5 border-t border-zinc-200/70 dark:border-zinc-800/80 bg-zinc-50/50 dark:bg-zinc-900/30 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <FolderOpen className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 shrink-0">
                  Create in
                </span>
                <input
                  type="text"
                  list="bulk-existing-folders"
                  value={baseFolder}
                  onChange={(e) => setBaseFolder(e.target.value)}
                  placeholder="Project root (/)"
                  aria-label="Target parent folder"
                  className="flex-1 min-w-[130px] h-7.5 px-2.5 text-xs font-mono bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
                {availableWorkspaceFolders.length > 0 && (
                  <datalist id="bulk-existing-folders">
                    {availableWorkspaceFolders.map((dir) => (
                      <option key={dir} value={dir} />
                    ))}
                  </datalist>
                )}
              </div>

              {parsed.singleRootCandidate && (
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={stripSingleRoot}
                    onChange={(e) => setStripSingleRoot(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-zinc-300 dark:border-zinc-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span>
                    Skip <code className="font-mono text-zinc-900 dark:text-zinc-100">{parsed.singleRootCandidate}/</code>
                  </span>
                </label>
              )}
            </div>
          </div>

          {/* Right: Live Preview */}
          <div className="flex flex-col min-h-0 bg-zinc-50/45 dark:bg-zinc-900/20">
            <div className="h-10 px-4 border-b border-zinc-200/70 dark:border-zinc-800/80 flex items-center justify-between gap-2 bg-zinc-50/70 dark:bg-zinc-900/40 shrink-0">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Live Preview
              </span>
              {previewStats.rows.length > 0 ? (
                <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  {previewStats.newFolders.length}{' '}
                  {previewStats.newFolders.length === 1 ? 'folder' : 'folders'} ·{' '}
                  {previewStats.newFiles.length}{' '}
                  {previewStats.newFiles.length === 1 ? 'file' : 'files'}
                  {previewStats.existingCount > 0
                    ? ` · ${previewStats.existingCount} skipped`
                    : ''}
                </span>
              ) : (
                <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                  Empty folders &amp; files
                </span>
              )}
            </div>

            <div className="flex-1 min-h-[250px] max-h-[380px] overflow-y-auto p-3.5">
              {previewStats.rows.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12 space-y-2">
                  <FolderTree className="w-5 h-5 text-zinc-300 dark:text-zinc-700" />
                  <p className="text-xs text-zinc-400 dark:text-zinc-500">
                    Paste paths on the left to preview folders and files here.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {previewStats.existingCount === previewStats.rows.length && (
                    <div className="px-3 py-2 rounded-lg bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/70 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                      All {previewStats.rows.length} items already exist in this workspace (skipped so your existing files aren&apos;t overwritten). Enter a new path in <span className="font-medium">Create in</span>{parsed.singleRootCandidate && !stripSingleRoot ? <> or check <span className="font-medium">Skip {parsed.singleRootCandidate}/</span></> : ''} to create them elsewhere.
                    </div>
                  )}
                  <div className="space-y-0.5">
                  {previewStats.rows.map((row) => {
                    const displayName = row.path.split('/').pop() || row.path;
                    const isChecked = !row.exists && !excludedKeys[row.key];
                    return (
                      <label
                        key={row.key}
                        style={{ paddingLeft: `${8 + row.depth * 14}px` }}
                        className={`flex items-center justify-between gap-2 py-1 pr-2 rounded-lg text-xs select-none transition-colors ${
                          row.exists
                            ? 'opacity-45 cursor-default'
                            : isChecked
                              ? 'hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50 cursor-pointer'
                              : 'opacity-45 hover:bg-zinc-200/40 dark:hover:bg-zinc-800/40 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {row.exists ? (
                            <Check className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          ) : (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() =>
                                setExcludedKeys((prev) => ({
                                  ...prev,
                                  [row.key]: !prev[row.key],
                                }))
                              }
                              className="w-3.5 h-3.5 rounded border-zinc-300 dark:border-zinc-600 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                            />
                          )}
                          {row.kind === 'folder' ? (
                            <Folder className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                          ) : (
                            <LanguageFileIcon
                              language={displayName}
                              className="w-3.5 h-3.5 shrink-0"
                            />
                          )}
                          <span className="font-mono text-zinc-800 dark:text-zinc-200 truncate">
                            {displayName}
                            {row.kind === 'folder' ? '/' : ''}
                          </span>
                        </div>
                        {row.exists && (
                          <span className="text-[10px] font-medium text-zinc-400 shrink-0">
                            already exists
                          </span>
                        )}
                      </label>
                    );
                  })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/40 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
            End empty folders with <code className="font-mono text-zinc-600 dark:text-zinc-300">/</code>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isReadOnly || totalToCreate === 0}
              onClick={handleSubmit}
              className="h-8 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-40 rounded-lg shadow-xs transition-all duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <span>{ctaLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
