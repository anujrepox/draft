import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ClipboardPaste, X } from 'lucide-react';
import { WorkspaceFile } from '../types';
import { parseProjectStructure } from '../utils/structureParser';
import { FolderSolidIcon, LanguageFileIcon } from './ProviderLogos';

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
    if (previewStats.rows.length > 0 && totalToCreate === 0) return 'Nothing to create';
    if (totalToCreate === 0) return 'Create';
    const parts: string[] = [];
    if (previewStats.newFolders.length > 0) {
      parts.push(
        `${previewStats.newFolders.length} ${
          previewStats.newFolders.length === 1 ? 'folder' : 'folders'
        }`,
      );
    }
    if (previewStats.newFiles.length > 0) {
      parts.push(
        `${previewStats.newFiles.length} ${
          previewStats.newFiles.length === 1 ? 'file' : 'files'
        }`,
      );
    }
    return `Create ${parts.join(', ')}`;
  })();

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Bulk Create Folders and Files"
    >
      <div
        className="animate-ui-pop w-full max-w-4xl max-h-[86vh] bg-white dark:bg-[#0B0B0D] border border-zinc-200 dark:border-white/[0.1] rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && totalToCreate > 0 && !isReadOnly) {
            e.preventDefault();
            handleSubmit();
          }
        }}
      >
        {/* Clean Header */}
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-white truncate">
              Bulk Create
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
              Paste file paths or a folder tree to generate everything at once.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-7 h-7 inline-flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Split Editor & Tree Preview */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-white/[0.08] overflow-hidden">
          {/* Left: Paths Input */}
          <div className="flex flex-col min-h-0 bg-white dark:bg-[#0B0B0D]">
            <div className="h-9 px-4 border-b border-zinc-200/80 dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
              <label
                htmlFor="bulk-structure-input"
                className="text-xs font-medium text-zinc-600 dark:text-zinc-300"
              >
                Paths
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handlePaste()}
                  className="h-6 inline-flex items-center gap-1.5 px-2 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded transition-colors cursor-pointer"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  <span>Paste</span>
                </button>
                {rawInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawInput('');
                      setExcludedKeys({});
                    }}
                    className="h-6 px-2 text-[11px] font-medium text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded transition-colors cursor-pointer"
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
              className="flex-1 min-h-[260px] w-full px-4 py-3.5 text-[12.5px] leading-[1.7] font-mono bg-transparent text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400/80 dark:placeholder:text-zinc-600 focus:outline-none resize-none"
            />

            {/* Target Folder */}
            <div className="px-4 py-2.5 border-t border-zinc-200/80 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
                  Target
                </span>
                <input
                  type="text"
                  list="bulk-existing-folders"
                  value={baseFolder}
                  onChange={(e) => setBaseFolder(e.target.value)}
                  placeholder="/ (project root)"
                  aria-label="Target parent folder"
                  className="flex-1 min-w-[130px] h-7 px-2.5 text-xs font-mono bg-zinc-50 dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.1] rounded-md text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 dark:focus:border-white/30"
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
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={stripSingleRoot}
                    onChange={(e) => setStripSingleRoot(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-zinc-300 dark:border-zinc-600 accent-zinc-900 dark:accent-white cursor-pointer"
                  />
                  <span>
                    Strip <code className="font-mono text-zinc-900 dark:text-zinc-100">{parsed.singleRootCandidate}/</code>
                  </span>
                </label>
              )}
            </div>
          </div>

          {/* Right: Structure Preview */}
          <div className="flex flex-col min-h-0 bg-zinc-50/60 dark:bg-white/[0.015]">
            <div className="h-9 px-4 border-b border-zinc-200/80 dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                Preview
              </span>
              {previewStats.rows.length > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  {previewStats.newFolders.length}{' '}
                  {previewStats.newFolders.length === 1 ? 'folder' : 'folders'} ·{' '}
                  {previewStats.newFiles.length}{' '}
                  {previewStats.newFiles.length === 1 ? 'file' : 'files'}
                  {previewStats.existingCount > 0
                    ? ` · ${previewStats.existingCount} skipped`
                    : ''}
                </span>
              )}
            </div>

            <div className="flex-1 min-h-[260px] max-h-[380px] overflow-y-auto p-3">
              {previewStats.rows.length === 0 ? (
                <div className="h-full flex items-center justify-center text-center px-6">
                  <p className="text-xs text-zinc-400 dark:text-zinc-500">
                    Your parsed folder and file tree will appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {previewStats.existingCount === previewStats.rows.length && (
                    <div className="px-3 py-2 rounded-md bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                      All {previewStats.rows.length} entries already exist. Set a different folder in{' '}
                      <span className="font-medium">Target</span>
                      {parsed.singleRootCandidate && !stripSingleRoot ? (
                        <>
                          {' '}
                          or enable <span className="font-medium">Strip {parsed.singleRootCandidate}/</span>
                        </>
                      ) : null}
                      .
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
                          className={`flex items-center justify-between gap-2 h-7 pr-2 rounded-md text-xs select-none transition-colors ${
                            row.exists
                              ? 'opacity-45 cursor-default'
                              : isChecked
                                ? 'hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] cursor-pointer'
                                : 'opacity-45 hover:bg-zinc-200/40 dark:hover:bg-white/[0.04] cursor-pointer'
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
                                className="w-3.5 h-3.5 rounded border-zinc-300 dark:border-zinc-600 accent-zinc-900 dark:accent-white cursor-pointer shrink-0"
                              />
                            )}
                            {row.kind === 'folder' ? (
                              <FolderSolidIcon className="w-4 h-4 shrink-0" />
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
                            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0">
                              exists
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
        <div className="px-5 py-3 border-t border-zinc-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            End folder paths with <code className="font-mono text-zinc-700 dark:text-zinc-200">/</code>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isReadOnly || totalToCreate === 0}
              onClick={handleSubmit}
              className="h-8 px-4 text-xs font-medium text-white dark:text-zinc-950 bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 disabled:opacity-35 disabled:pointer-events-none rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              {ctaLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
