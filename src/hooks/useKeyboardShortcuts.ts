import { useEffect, useRef } from 'react';

export interface KeyboardShortcutHandlers {
  enabled?: boolean;
  /** Triggered on Cmd/Ctrl + S */
  onSave?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + Enter */
  onDeploy?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + B */
  onToggleLibrary?: () => boolean | void;
  /** Triggered on Cmd/Ctrl + P */
  onQuickOpen?: () => boolean | void;
  /** Triggered on Escape */
  onEscape?: () => boolean | void;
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

        if (lowerKey === 'p' && current.onQuickOpen) {
          const handled = current.onQuickOpen();
          if (handled !== false) {
            e.preventDefault();
            e.stopPropagation();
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
