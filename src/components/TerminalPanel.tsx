import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  GripHorizontal,
  Loader2,
  PanelBottom,
  PanelRight,
  PictureInPicture2,
  Terminal,
  X,
} from 'lucide-react';

export type TerminalDockMode = 'bottom' | 'right' | 'popup';

export interface TerminalLogEntry {
  id: number;
  level: 'log' | 'info' | 'warn' | 'error' | 'input';
  message: string;
  time: string;
}

interface TerminalPanelProps {
  mode: TerminalDockMode;
  onChangeMode: (next: TerminalDockMode) => void;
  onClose: () => void;
  logs: TerminalLogEntry[];
  onClear: () => void;
  onNotify: (message: string) => void;
  isBlackSurface: boolean;
  isRunning: boolean;
  activeRunSessionId: string | null;
  showStdinInput: boolean;
  onToggleStdinInput: () => void;
  runStdin: string;
  onChangeRunStdin: (value: string) => void;
  liveStdinInput: string;
  onChangeLiveStdinInput: (value: string) => void;
  liveStdinSentEof: boolean;
  onSendLiveInput: () => void;
  onSendLiveEof: () => void;
  onStopRunning: () => void;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  liveInputRef: React.RefObject<HTMLInputElement | null>;
}

const POPUP_MIN_W = 340;
const POPUP_MIN_H = 240;

export const TerminalPanel: React.FC<TerminalPanelProps> = ({
  mode,
  onChangeMode,
  onClose,
  logs,
  onClear,
  onNotify,
  isBlackSurface,
  isRunning,
  activeRunSessionId,
  showStdinInput,
  onToggleStdinInput,
  runStdin,
  onChangeRunStdin,
  liveStdinInput,
  onChangeLiveStdinInput,
  liveStdinSentEof,
  onSendLiveInput,
  onSendLiveEof,
  onStopRunning,
  scrollContainerRef,
  liveInputRef,
}) => {
  const [copiedJustNow, setCopiedJustNow] = useState(false);

  const [popupRect, setPopupRect] = useState(() => {
    if (typeof window === 'undefined') {
      return { x: 420, y: 260, w: 560, h: 380 };
    }
    const w = Math.min(580, Math.max(POPUP_MIN_W, window.innerWidth - 32));
    const h = Math.min(400, Math.max(POPUP_MIN_H, window.innerHeight - 120));
    const x = Math.max(16, window.innerWidth - w - 24);
    const y = Math.max(64, window.innerHeight - h - 24);
    return { x, y, w, h };
  });

  const dragStateRef = useRef<{
    kind: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    if (mode !== 'popup') return;
    const clampPopup = () => {
      setPopupRect((prev) => {
        const maxW = Math.max(POPUP_MIN_W, window.innerWidth - 24);
        const maxH = Math.max(POPUP_MIN_H, window.innerHeight - 24);
        const w = Math.min(prev.w, maxW);
        const h = Math.min(prev.h, maxH);
        const x = Math.max(12, Math.min(prev.x, window.innerWidth - w - 12));
        const y = Math.max(12, Math.min(prev.y, window.innerHeight - h - 12));
        if (x === prev.x && y === prev.y && w === prev.w && h === prev.h) return prev;
        return { x, y, w, h };
      });
    };
    clampPopup();
    window.addEventListener('resize', clampPopup);
    return () => window.removeEventListener('resize', clampPopup);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'popup') return;

    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (drag.kind === 'move') {
        const nextX = Math.max(
          12,
          Math.min(drag.origX + dx, window.innerWidth - drag.origW - 12),
        );
        const nextY = Math.max(
          12,
          Math.min(drag.origY + dy, window.innerHeight - drag.origH - 12),
        );
        setPopupRect((prev) => ({ ...prev, x: nextX, y: nextY }));
      } else {
        const maxW = Math.max(POPUP_MIN_W, window.innerWidth - drag.origX - 12);
        const maxH = Math.max(POPUP_MIN_H, window.innerHeight - drag.origY - 12);
        const nextW = Math.max(POPUP_MIN_W, Math.min(drag.origW + dx, maxW));
        const nextH = Math.max(POPUP_MIN_H, Math.min(drag.origH + dy, maxH));
        setPopupRect((prev) => ({ ...prev, w: nextW, h: nextH }));
      }
    };

    const handlePointerUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [mode]);

  const handleCopyOutput = async () => {
    if (logs.length === 0) return;
    try {
      const text = logs.map((entry) => `[${entry.time}] ${entry.message}`).join('\n');
      await navigator.clipboard.writeText(text);
      setCopiedJustNow(true);
      onNotify('Copied terminal output');
      window.setTimeout(() => setCopiedJustNow(false), 1400);
    } catch {
      onNotify('Unable to copy terminal output');
    }
  };

  const containerClass =
    mode === 'popup'
      ? `fixed z-[65] rounded-xl border ${
          isBlackSurface
            ? 'border-white/[0.14] bg-black'
            : 'border-white/[0.12] bg-[#09090b]'
        } shadow-[0_24px_64px_-16px_rgba(0,0,0,0.88)] text-zinc-100 flex flex-col overflow-hidden animate-ui-pop`
      : mode === 'right'
        ? `w-full lg:w-[380px] xl:w-[440px] shrink-0 border-t lg:border-t-0 lg:border-l ${
            isBlackSurface
              ? 'border-zinc-200 dark:border-white/[0.08] bg-black'
              : 'border-zinc-200 dark:border-zinc-800 bg-[#09090b]'
          } text-zinc-100 flex flex-col min-h-[260px] lg:min-h-0`
        : `h-56 border-t ${
            isBlackSurface
              ? 'border-zinc-200 dark:border-white/[0.08] bg-black'
              : 'border-zinc-200 dark:border-zinc-800 bg-[#09090b]'
          } text-zinc-100 flex flex-col shrink-0`;

  const containerStyle =
    mode === 'popup'
      ? {
          left: `${popupRect.x}px`,
          top: `${popupRect.y}px`,
          width: `${popupRect.w}px`,
          height: `${popupRect.h}px`,
        }
      : undefined;

  return (
    <div className={containerClass} style={containerStyle} role="region" aria-label="Terminal">
      {/* Header Bar */}
      <div
        onPointerDown={(e) => {
          if (mode !== 'popup') return;
          if ((e.target as HTMLElement).closest('button')) return;
          dragStateRef.current = {
            kind: 'move',
            startX: e.clientX,
            startY: e.clientY,
            origX: popupRect.x,
            origY: popupRect.y,
            origW: popupRect.w,
            origH: popupRect.h,
          };
        }}
        className={`h-9 px-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0 ${
          mode === 'popup'
            ? 'bg-white/[0.025] cursor-grab active:cursor-grabbing select-none'
            : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {mode === 'popup' ? (
            <GripHorizontal className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          ) : (
            <Terminal className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          )}
          <span className="text-[11px] font-medium tracking-tight text-zinc-100 whitespace-nowrap">
            Terminal
          </span>
          {logs.length > 0 && (
            <span className="text-[11px] font-mono text-zinc-500 tabular-nums whitespace-nowrap">
              · {logs.length}
            </span>
          )}
          {isRunning && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 ml-0.5 whitespace-nowrap">
              <Loader2 className="w-3 h-3 animate-spin text-zinc-300 shrink-0" />
              <span>Running</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleStdinInput}
            title="Pre-fill standard input (stdin) for cin, scanf, or input()"
            className={`h-6 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showStdinInput || runStdin
                ? 'bg-white/[0.12] text-white'
                : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
            }`}
          >
            stdin{runStdin ? ' · active' : ''}
          </button>

          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => void handleCopyOutput()}
              title="Copy terminal output"
              className="h-6 px-2 rounded-md text-[11px] font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedJustNow ? (
                <>
                  <Check className="w-3 h-3 text-white shrink-0" />
                  <span className="text-white">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">Copy</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onClear}
            disabled={logs.length === 0}
            className="h-6 px-2 rounded-md text-[11px] font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
          >
            Clear
          </button>

          <span className="h-3.5 w-px bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

          {/* Dock / Popup Position Switcher */}
          <div
            role="group"
            aria-label="Terminal position"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-white/[0.04] border border-white/[0.08]"
          >
            <button
              type="button"
              onClick={() => onChangeMode('bottom')}
              title="Dock to bottom"
              aria-label="Dock terminal to bottom"
              aria-pressed={mode === 'bottom'}
              className={`w-6 h-5 rounded inline-flex items-center justify-center transition-colors cursor-pointer ${
                mode === 'bottom'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <PanelBottom className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('right')}
              title="Dock to right side"
              aria-label="Dock terminal to right side"
              aria-pressed={mode === 'right'}
              className={`w-6 h-5 rounded inline-flex items-center justify-center transition-colors cursor-pointer ${
                mode === 'right'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <PanelRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('popup')}
              title="Open as floating popup"
              aria-label="Open terminal as floating popup"
              aria-pressed={mode === 'popup'}
              className={`w-6 h-5 rounded inline-flex items-center justify-center transition-colors cursor-pointer ${
                mode === 'popup'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <PictureInPicture2 className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close terminal"
            className="w-6 h-6 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors cursor-pointer ml-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Optional Pre-run Stdin Drawer */}
      {showStdinInput && (
        <div className="px-3.5 py-2 border-b border-white/[0.08] bg-white/[0.02] flex items-start gap-2.5 shrink-0">
          <span className="text-[11px] font-mono text-zinc-400 pt-1.5 shrink-0">stdin</span>
          <textarea
            rows={2}
            value={runStdin}
            onChange={(e) => onChangeRunStdin(e.target.value)}
            placeholder="Pre-fill input lines before running (for input(), scanf, cin)..."
            className="flex-1 bg-black/50 border border-white/[0.1] rounded-md px-2.5 py-1.5 text-[11px] font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/25 resize-none"
          />
          {runStdin && (
            <button
              type="button"
              onClick={() => onChangeRunStdin('')}
              className="h-6 px-2 text-[11px] font-medium text-zinc-400 hover:text-white rounded-md hover:bg-white/[0.06] cursor-pointer shrink-0"
            >
              Reset
            </button>
          )}
        </div>
      )}

      {/* Output Log Stream */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-3.5 py-3 font-mono text-[12px] leading-[1.6] space-y-1 selection:bg-white/20 selection:text-white"
      >
        {logs.length === 0 ? (
          <div className="text-[11.5px] font-sans text-zinc-500 py-0.5">
            Run any <span className="font-mono text-zinc-400">.js</span>,{' '}
            <span className="font-mono text-zinc-400">.ts</span>,{' '}
            <span className="font-mono text-zinc-400">.py</span>,{' '}
            <span className="font-mono text-zinc-400">.c</span>,{' '}
            <span className="font-mono text-zinc-400">.cpp</span>, or{' '}
            <span className="font-mono text-zinc-400">.java</span> file to view output and enter live input.
          </div>
        ) : (
          logs.map((entry) => {
            const marker =
              entry.level === 'error'
                ? '×'
                : entry.level === 'warn'
                  ? '!'
                  : entry.level === 'info'
                    ? '·'
                    : entry.level === 'input'
                      ? '›'
                      : '';
            return (
              <div
                key={entry.id}
                className={`group flex items-start gap-2.5 px-1.5 -mx-1.5 py-0.5 rounded hover:bg-white/[0.03] transition-colors ${
                  entry.level === 'error'
                    ? 'text-red-400'
                    : entry.level === 'warn'
                      ? 'text-amber-300'
                      : entry.level === 'input'
                        ? 'text-white'
                        : entry.level === 'info'
                          ? 'text-zinc-400'
                          : 'text-zinc-100'
                }`}
              >
                <span className="text-[10.5px] text-zinc-600 tabular-nums select-none shrink-0 pt-[2px]">
                  {entry.time}
                </span>
                <span
                  aria-hidden="true"
                  className={`w-2.5 text-center select-none shrink-0 ${
                    entry.level === 'error'
                      ? 'text-red-400/90'
                      : entry.level === 'warn'
                        ? 'text-amber-400/90'
                        : entry.level === 'input'
                          ? 'text-zinc-300'
                          : 'text-zinc-600'
                  }`}
                >
                  {marker}
                </span>
                <span className="break-words min-w-0 whitespace-pre-wrap">{entry.message}</span>
              </div>
            );
          })
        )}
      </div>

      {/* Live Stdin Prompt Footer (while process is running) */}
      {isRunning && activeRunSessionId && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSendLiveInput();
          }}
          className={`h-10 px-3.5 border-t border-white/[0.08] bg-white/[0.025] flex items-center gap-2.5 shrink-0 ${
            mode === 'popup' ? 'pr-6' : ''
          }`}
        >
          <span className="text-xs font-mono font-semibold text-white select-none shrink-0">
            &gt;
          </span>
          <input
            ref={liveInputRef}
            type="text"
            value={liveStdinInput}
            disabled={liveStdinSentEof}
            onChange={(e) => onChangeLiveStdinInput(e.target.value)}
            placeholder={
              liveStdinSentEof
                ? 'EOF sent — waiting for program to exit...'
                : 'Enter input for running program...'
            }
            aria-label="Live program standard input"
            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="submit"
              disabled={liveStdinSentEof}
              className="h-6 px-2.5 text-[11px] font-medium text-zinc-950 bg-white hover:bg-zinc-200 disabled:opacity-40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              Send
            </button>
            <button
              type="button"
              disabled={liveStdinSentEof}
              onClick={onSendLiveEof}
              title="Send End-of-File (Ctrl+D) to end input loops"
              className="h-6 px-2 text-[11px] font-mono text-zinc-300 bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              EOF
            </button>
            <button
              type="button"
              onClick={onStopRunning}
              className="h-6 px-2.5 text-[11px] font-medium text-zinc-200 bg-transparent hover:bg-white/[0.08] border border-white/[0.14] rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              Stop
            </button>
          </div>
        </form>
      )}

      {/* Resize Grip (Popup mode only) */}
      {mode === 'popup' && (
        <div
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            dragStateRef.current = {
              kind: 'resize',
              startX: e.clientX,
              startY: e.clientY,
              origX: popupRect.x,
              origY: popupRect.y,
              origW: popupRect.w,
              origH: popupRect.h,
            };
          }}
          title="Drag to resize terminal"
          aria-hidden="true"
          className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-1 text-zinc-600 hover:text-zinc-300 transition-colors"
        >
          <svg viewBox="0 0 10 10" className="w-2.5 h-2.5 stroke-current" fill="none">
            <path d="M2 9 L9 2 M5.5 9 L9 5.5" strokeWidth="1.25" strokeLinecap="round" />
          </svg>
        </div>
      )}
    </div>
  );
};
