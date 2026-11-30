import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';

interface ShortcutEntry {
  label: string;
  description: string;
  keys: string[];
}

interface ShortcutGroup {
  category: string;
  items: ShortcutEntry[];
}

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement | null>(null);

  const isMac = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  }, []);

  const modKey = isMac ? '⌘' : 'Ctrl';

  const groups: ShortcutGroup[] = useMemo(
    () => [
      {
        category: 'Search & Code Editor',
        items: [
          {
            label: 'Undo change',
            description: 'Step backward through edits in the active file',
            keys: [modKey, 'Z'],
          },
          {
            label: 'Redo change',
            description: 'Re-apply an undone edit in the active file',
            keys: [modKey, 'Shift', 'Z'],
          },
          {
            label: 'Find in current file',
            description: 'Highlight and step through matches in the open file',
            keys: [modKey, 'F'],
          },
          {
            label: 'Find & Replace',
            description: 'Open search with single or bulk replace controls',
            keys: [modKey, 'H'],
          },
          {
            label: 'Search across all files',
            description: 'Find or replace across every file in the workspace',
            keys: [modKey, 'Shift', 'F'],
          },
          {
            label: 'Quick Code Swap (multi-line)',
            description: 'Paste old code block and replacement to swap in seconds',
            keys: [modKey, 'Shift', 'H'],
          },
          {
            label: 'Next / Previous match',
            description: 'Cycle matches while typing in the Find bar',
            keys: ['Enter', '/', 'Shift', 'Enter'],
          },
          {
            label: 'Replace all in file',
            description: 'Run bulk replace while focused in the Replace box',
            keys: [modKey, 'Enter'],
          },
          {
            label: 'Indent 2 spaces',
            description: 'Insert clean two-space indentation at cursor',
            keys: ['Tab'],
          },
        ],
      },
      {
        category: 'Files & Workspace',
        items: [
          {
            label: 'Save project / Sync room',
            description: 'Save files locally & to Firebase, or sync live room',
            keys: [modKey, 'S'],
          },
          {
            label: 'Open Deploy modal',
            description: 'Launch multi-host deploy targets for your project',
            keys: [modKey, 'Enter'],
          },
          {
            label: 'Toggle My Library drawer',
            description: 'Inspect saved projects, purchases, and cloud files',
            keys: [modKey, 'B'],
          },
        ],
      },
      {
        category: 'Navigation & Panels',
        items: [
          {
            label: 'Keyboard shortcuts list',
            description: 'Show or hide this shortcuts reference anywhere',
            keys: [modKey, '/'],
          },
          {
            label: 'Quick shortcuts key',
            description: 'Open shortcuts when cursor is outside text inputs',
            keys: ['?'],
          },
          {
            label: 'Close active overlay',
            description: 'Dismiss Find bar, To-Do drawer, or open modals',
            keys: ['Esc'],
          },
        ],
      },
    ],
    [modKey],
  );

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            item.keys.join(' ').toLowerCase().includes(q) ||
            group.category.toLowerCase().includes(q),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [groups, query]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-zinc-950/55 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Keyboard Shortcuts"
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-900 flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-100">
                Keyboard Shortcuts
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Quick commands to navigate, search, edit, and ship faster in Open Workspace
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Keyboard Shortcuts"
            className="p-1.5 text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Filter */}
        <div className="px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search shortcuts (e.g. replace, save, quick open)..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        {/* Shortcut Groups */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {filteredGroups.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No shortcuts match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filteredGroups.map((group) => (
              <div key={group.category} className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  {group.category}
                </h3>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-xl overflow-hidden bg-white dark:bg-zinc-900/50">
                  {group.items.map((item) => (
                    <div
                      key={item.label}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-4 hover:bg-zinc-50 dark:hover:bg-zinc-900/80 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {item.description}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.keys.map((keyLabel, idx) =>
                          keyLabel === '/' ? (
                            <span
                              key={`${item.label}-sep-${idx}`}
                              className="text-[11px] text-zinc-400 px-0.5"
                            >
                              /
                            </span>
                          ) : (
                            <kbd
                              key={`${item.label}-${idx}`}
                              className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 text-[11px] font-mono font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300/80 dark:border-zinc-700 rounded-md shadow-[0_1px_0_rgba(0,0,0,0.08)]"
                            >
                              {keyLabel}
                            </kbd>
                          ),
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
          <span>
            Press <kbd className="px-1.5 py-0.5 font-mono bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded text-[10px]">{modKey}</kbd> + <kbd className="px-1.5 py-0.5 font-mono bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded text-[10px]">/</kbd> anytime to toggle
          </span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
};
