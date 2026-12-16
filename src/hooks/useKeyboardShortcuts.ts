import { useEffect, useRef } from 'react';

export interface KeyboardShortcutHandlers {
  enabled?: boolean;
  /** Triggered on Cmd/Ctrl + S */
  onSave?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + N */
  onNewFile?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + Enter */
  onDeploy?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + B */
  onToggleLibrary?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + F */
  onFind?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + H */
  onReplace?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + Shift + F */
  onFindInFiles?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + Shift + H */
  onCodeSwap?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + K or Cmd/Ctrl + Shift + P */
  onToggleCommandTerminal?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + Z (outside inputs) */
  onUndo?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + Shift + Z or Cmd/Ctrl + Y (outside inputs) */
  onRedo?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + / or ? (outside inputs) */
  onToggleShortcuts?: () => boolean | void;
  /** Triggered on Escape */
  onEscape?: () => boolean | void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

/**
 * Registers a single stable window `keydown` listener for workspace & workbench
 * keyboard shortcuts using a live ref so closures stay fresh without re-binding.
 */
export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers): void {
  const handlersRef = useRef<KeyboardShortcutHandlers>(handlers);
  handlersRef.current = handlers;

  const enabled = handlers.enabled !== false;

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;

      const current = handlersRef.current;
      const isMod = (e.metaKey || e.ctrlKey) && !e.altKey;

      if (isMod && e.shiftKey) {
        const lowerKey = e.key.toLowerCase();
        if (lowerKey === 'p' && current.onToggleCommandTerminal) {
          const handled = current.onToggleCommandTerminal();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }
        if (lowerKey === 'f' && current.onFindInFiles) {
          const handled = current.onFindInFiles();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }
        if (lowerKey === 'h' && current.onCodeSwap) {
          const handled = current.onCodeSwap();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }
        if (lowerKey === 'z' && current.onRedo && !isEditableElement(e.target)) {
          const handled = current.onRedo();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }
      }

      if (isMod && !e.shiftKey) {
        const lowerKey = e.key.toLowerCase();

        if (lowerKey === 's' && current.onSave) {
          const handled = current.onSave();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }

        if (lowerKey === 'n' && current.onNewFile) {
          const handled = current.onNewFile();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }

        if (e.key === 'Enter' && current.onDeploy) {
          const handled = current.onDeploy();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }

        if (lowerKey === 'b' && current.onToggleLibrary) {
          const handled = current.onToggleLibrary();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }

        if (lowerKey === 'k' && current.onToggleCommandTerminal) {
          const handled = current.onToggleCommandTerminal();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }

        if (lowerKey === 'f' && current.onFind) {
          const handled = current.onFind();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }

        if (lowerKey === 'h' && current.onReplace) {
          const handled = current.onReplace();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }

        if (lowerKey === 'z' && current.onUndo && !isEditableElement(e.target)) {
          const handled = current.onUndo();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }

        if (lowerKey === 'y' && current.onRedo && !isEditableElement(e.target)) {
          const handled = current.onRedo();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }

        if (e.key === '/' && current.onToggleShortcuts) {
          const handled = current.onToggleShortcuts();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
          }
          return;
        }
      }

      if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === '?' && !isEditableElement(e.target)) {
        if (current.onToggleShortcuts) {
          const handled = current.onToggleShortcuts();
          if (handled !== false) {
            e.preventDefault();
          }
          return;
        }
      }

      if (e.key === 'Escape' && current.onEscape) {
        const handled = current.onEscape();
        if (handled !== false) {
          e.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
