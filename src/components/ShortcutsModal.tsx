import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

interface ShortcutKeyGroup {
  keys: string[];
}

interface ShortcutEntry {
  label: string;
  description: string;
  combos: ShortcutKeyGroup[];
}

type CategoryId = 'editor' | 'files' | 'navigation';

interface ShortcutGroup {
  id: CategoryId;
  category: string;
  items: ShortcutEntry[];
}

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | CategoryId>('all');
  const searchRef = useRef<HTMLInputElement | null>(null);

  const isMac = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  }, []);

  const modKey = isMac ? '⌘' : 'Ctrl';

  const groups: ShortcutGroup[] = useMemo(
    () => [
      {
        id: 'files',
        category: 'Files & Workspace',
        items: [
          {
            label: 'New file',
            description: 'Open the explorer new-file prompt to create a file',
            combos: [{ keys: [modKey, 'N'] }],
          },
          {
            label: 'Save project / Sync room',
            description: 'Save files locally and sync with cloud workspace',
            combos: [{ keys: [modKey, 'S'] }],
          },
          {
            label: 'Open Deploy modal',
            description: 'Launch deployment targets for your active workspace',
            combos: [{ keys: [modKey, 'Enter'] }],
          },
          {
            label: 'Toggle My Library drawer',
            description: 'Browse saved projects, templates, and cloud files',
            combos: [{ keys: [modKey, 'B'] }],
          },
        ],
      },
      {
        id: 'editor',
        category: 'Search & Code Editor',
        items: [
          {
            label: 'Undo change',
            description: 'Step backward through edits in the active file',
            combos: [{ keys: [modKey, 'Z'] }],
          },
          {
            label: 'Redo change',
            description: 'Re-apply an undone edit in the active file',
            combos: [{ keys: [modKey, 'Shift', 'Z'] }, { keys: [modKey, 'Y'] }],
          },
          {
            label: 'Find in current file',
            description: 'Highlight and jump between matches in the open file',
            combos: [{ keys: [modKey, 'F'] }],
          },
          {
            label: 'Find & Replace',
            description: 'Open single or bulk text replacement controls',
            combos: [{ keys: [modKey, 'H'] }],
          },
          {
            label: 'Search across all files',
            description: 'Search or replace matches across the entire project',
            combos: [{ keys: [modKey, 'Shift', 'F'] }],
          },
          {
            label: 'Quick Code Swap',
            description: 'Swap multi-line code blocks across files in one step',
            combos: [{ keys: [modKey, 'Shift', 'H'] }],
          },
          {
            label: 'Next / Previous match',
            description: 'Cycle search results while focused in the Find bar',
            combos: [{ keys: ['Enter'] }, { keys: ['Shift', 'Enter'] }],
          },
          {
            label: 'Replace all in file',
            description: 'Run bulk replace while focused in the Replace input',
            combos: [{ keys: [modKey, 'Enter'] }],
          },
          {
            label: 'Indent 2 spaces',
            description: 'Insert clean two-space indentation at the cursor',
            combos: [{ keys: ['Tab'] }],
          },
        ],
      },
      {
        id: 'navigation',
        category: 'Navigation & Panels',
        items: [
          {
            label: 'Command Terminal',
            description: 'Run any workspace feature, file action, Git, or npm command',
            combos: [{ keys: [modKey, 'K'] }, { keys: [modKey, 'Shift', 'P'] }],
          },
          {
            label: 'Keyboard shortcuts',
            description: 'Show or hide this command reference anywhere',
            combos: [{ keys: [modKey, '/'] }],
          },
          {
            label: 'Quick shortcuts key',
            description: 'Open shortcuts when focus is outside text inputs',
            combos: [{ keys: ['?'] }],
          },
          {
            label: 'Close active overlay',
            description: 'Dismiss Find bar, menus, or open dialogs',
            combos: [{ keys: ['Esc'] }],
          },
        ],
      },
    ],
    [modKey],
  );

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setActiveCategory('all');
      return;
    }
    const timer = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .filter((group) => activeCategory === 'all' || group.id === activeCategory)
      .map((group) => ({
        ...group,
        items: q
          ? group.items.filter(
              (item) =>
                item.label.toLowerCase().includes(q) ||
                item.description.toLowerCase().includes(q) ||
                item.combos.some((c) => c.keys.join(' ').toLowerCase().includes(q)) ||
                group.category.toLowerCase().includes(q),
            )
          : group.items,
      }))
      .filter((group) => group.items.length > 0);
  }, [groups, query, activeCategory]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Keyboard Shortcuts"
    >
      <div
        className="w-full max-w-[680px] max-h-[84vh] bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-white/[0.12] rounded-xl shadow-[0_24px_64px_-16px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden animate-ui-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-[15px] font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Keyboard Shortcuts
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Workspace commands for files, code editing, and navigation.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Keyboard Shortcuts"
            className="w-7 h-7 inline-flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Filter Controls */}
        <div className="px-6 py-3 border-b border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.02] flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-0 flex items-center">
            <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 absolute left-3 pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter commands..."
              className="w-full h-8 pl-8.5 pr-7 text-xs bg-white dark:bg-black/60 border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-zinc-900 dark:focus:border-white/30 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear filter"
                className="absolute right-2 text-zinc-400 hover:text-zinc-900 dark:hover:text-white p-0.5 rounded cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter shortcut category"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-zinc-200/60 dark:bg-white/[0.04] border border-zinc-200/80 dark:border-white/[0.08] shrink-0 self-start sm:self-auto"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'files', label: 'Files' },
                { id: 'editor', label: 'Editor' },
                { id: 'navigation', label: 'Navigation' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategory(tab.id)}
                aria-pressed={activeCategory === tab.id}
                className={`h-7 px-2.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeCategory === tab.id
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Shortcut List */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {filteredGroups.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                No commands matching &ldquo;{query}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveCategory('all');
                }}
                className="text-xs font-medium text-zinc-900 dark:text-zinc-100 underline underline-offset-4 hover:opacity-80 cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            filteredGroups.map((group) => (
              <section key={group.id}>
                <div className="flex items-baseline justify-between pb-2 mb-1 border-b border-zinc-200/80 dark:border-white/[0.08]">
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {group.category}
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                    {group.items.length}
                  </span>
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                  {group.items.map((item) => (
                    <div
                      key={item.label}
                      className="py-2.5 flex items-center justify-between gap-4 hover:bg-zinc-50/80 dark:hover:bg-white/[0.025] px-2 -mx-2 rounded-md transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium text-zinc-900 dark:text-zinc-100 leading-snug">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                          {item.description}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {item.combos.map((combo, comboIdx) => (
                          <React.Fragment key={`${item.label}-combo-${comboIdx}`}>
                            {comboIdx > 0 && (
                              <span className="text-[10.5px] text-zinc-400 dark:text-zinc-600 select-none">
                                or
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              {combo.keys.map((keyLabel, keyIdx) => (
                                <kbd
                                  key={`${item.label}-${comboIdx}-${keyIdx}`}
                                  className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 text-[11px] font-mono font-medium tabular-nums text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-white/[0.07] border border-zinc-200 dark:border-white/[0.12] rounded"
                                >
                                  {keyLabel}
                                </kbd>
                              ))}
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-2.5 border-t border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.02] flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span>Toggle with</span>
            <kbd className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 font-mono text-[10.5px] text-zinc-700 dark:text-zinc-200 bg-white dark:bg-white/[0.07] border border-zinc-200 dark:border-white/[0.12] rounded">
              {modKey}
            </kbd>
            <kbd className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 font-mono text-[10.5px] text-zinc-700 dark:text-zinc-200 bg-white dark:bg-white/[0.07] border border-zinc-200 dark:border-white/[0.12] rounded">
              /
            </kbd>
          </span>
          <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
            Esc to close
          </span>
        </div>
      </div>
    </div>
  );
};
