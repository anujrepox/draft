import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  CornerDownLeft,
  GripHorizontal,
  Loader2,
  PanelBottom,
  PanelRight,
  PictureInPicture2,
  Play,
  Terminal,
  X,
} from 'lucide-react';
import { extractErrorLocation } from '../utils/errorLocation';

export type TerminalDockMode = 'bottom' | 'right' | 'popup';

export interface TerminalLogEntry {
  id: number;
  level: 'log' | 'info' | 'warn' | 'error' | 'input';
  message: string;
  time: string;
}

export interface TerminalQuickCommand {
  label: string;
  command: string;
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
  cwd: string;
  commandHistory: string[];
  autocompletePaths: string[];
  quickCommands: TerminalQuickCommand[];
  onRunCommand: (command: string) => void;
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
  workspaceFilePaths?: string[];
  onJumpToLocation?: (file: string, line: number, column?: number) => void;
}

const POPUP_MIN_W = 360;
const POPUP_MIN_H = 260;

const COMMON_SHELL_COMMANDS = [
  'help',
  'clear',
  'ls',
  'll',
  'cd',
  'pwd',
  'cat',
  'head',
  'tail',
  'mkdir',
  'touch',
  'rm',
  'mv',
  'cp',
  'echo',
  'node',
  'npm',
  'npx',
  'bun',
  'tsx',
  'tsc',
  'vite',
  'esbuild',
  'eslint',
  'prettier',
  'tailwindcss',
  'vitest',
  'python3',
  'pip3',
  'git',
  'gcc',
  'g++',
  'javac',
  'java',
];

function longestCommonPrefix(items: string[]): string {
  if (items.length === 0) return '';
  let prefix = items[0];
  for (let i = 1; i < items.length; i++) {
    while (!items[i].startsWith(prefix)) {
      prefix = prefix.slice(0, -1);
      if (!prefix) return '';
    }
  }
  return prefix;
}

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
  cwd,
  commandHistory,
  autocompletePaths,
  quickCommands,
  onRunCommand,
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
  workspaceFilePaths = [],
  onJumpToLocation,
}) => {
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const [commandInput, setCommandInput] = useState('');
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const draftBeforeHistoryRef = useRef('');
  const commandInputRef = useRef<HTMLInputElement | null>(null);

  const [popupRect, setPopupRect] = useState(() => {
    if (typeof window === 'undefined') {
      return { x: 420, y: 260, w: 620, h: 400 };
    }
    const w = Math.min(640, Math.max(POPUP_MIN_W, window.innerWidth - 32));
    const h = Math.min(420, Math.max(POPUP_MIN_H, window.innerHeight - 120));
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

  // Focus command prompt when opening or transitioning back to idle
  useEffect(() => {
    if (!isRunning) {
      const timer = window.setTimeout(() => {
        commandInputRef.current?.focus();
      }, 30);
      return () => window.clearTimeout(timer);
    }
  }, [isRunning, mode]);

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

  const handleSubmitCommand = () => {
    const trimmed = commandInput.trim();
    if (!trimmed || isRunning) return;
    setCommandInput('');
    setHistoryIndex(-1);
    draftBeforeHistoryRef.current = '';
    onRunCommand(trimmed);
  };

  const handleCommandKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'l') {
        e.preventDefault();
        onClear();
        return;
      }
      if (k === 'c') {
        e.preventDefault();
        setCommandInput('');
        setHistoryIndex(-1);
        return;
      }
    }

    if (e.key === 'ArrowUp') {
      if (commandHistory.length === 0) return;
      e.preventDefault();
      const nextIdx = historyIndex === -1 ? commandHistory.length - 1 : Math.max(0, historyIndex - 1);
      if (historyIndex === -1) {
        draftBeforeHistoryRef.current = commandInput;
      }
      setHistoryIndex(nextIdx);
      setCommandInput(commandHistory[nextIdx] ?? '');
      return;
    }

    if (e.key === 'ArrowDown') {
      if (historyIndex === -1) return;
      e.preventDefault();
      if (historyIndex >= commandHistory.length - 1) {
        setHistoryIndex(-1);
        setCommandInput(draftBeforeHistoryRef.current);
      } else {
        const nextIdx = historyIndex + 1;
        setHistoryIndex(nextIdx);
        setCommandInput(commandHistory[nextIdx] ?? '');
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const raw = commandInput;
      const lastSpace = raw.lastIndexOf(' ');
      const prefixPart = lastSpace === -1 ? '' : raw.slice(0, lastSpace + 1);
      const token = (lastSpace === -1 ? raw : raw.slice(lastSpace + 1)).trimStart();
      const isFirstWord = !prefixPart.trim();

      const cwdPrefix = cwd === '~' || !cwd ? '' : `${cwd.replace(/^~\/?/, '')}/`;
      const relPaths = autocompletePaths.map((p) => {
        if (cwdPrefix && p.startsWith(cwdPrefix)) {
          return p.slice(cwdPrefix.length);
        }
        return p;
      });
      const pool = isFirstWord
        ? Array.from(new Set([...COMMON_SHELL_COMMANDS, ...relPaths]))
        : Array.from(new Set([...relPaths, ...autocompletePaths]));

      const matches = pool.filter((item) => item.startsWith(token) && item !== token);
      if (matches.length === 1) {
        setCommandInput(`${prefixPart}${matches[0]}`);
      } else if (matches.length > 1) {
        const common = longestCommonPrefix(matches);
        if (common && common.length > token.length) {
          setCommandInput(`${prefixPart}${common}`);
        }
      }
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
        ? `w-full lg:w-[400px] xl:w-[460px] shrink-0 border-t lg:border-t-0 lg:border-l ${
            isBlackSurface
              ? 'border-zinc-200 dark:border-white/[0.08] bg-black'
              : 'border-zinc-200 dark:border-zinc-800 bg-[#09090b]'
          } text-zinc-100 flex flex-col min-h-[260px] lg:min-h-0`
        : `h-60 border-t ${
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
          <span
            title={`Working directory: ${cwd || '~'}`}
            className="text-[11px] font-mono text-zinc-400 truncate max-w-[160px]"
          >
            {cwd || '~'}
          </span>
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
            title="Pre-fill standard input (stdin) for interactive programs"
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

      {/* Slim Project Scripts Strip (only shown when relevant scripts exist) */}
      {quickCommands.length > 0 && (
        <div className="h-7 px-3.5 border-b border-white/[0.06] bg-white/[0.015] flex items-center gap-1.5 overflow-x-auto shrink-0">
          <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 mr-0.5 whitespace-nowrap shrink-0">
            Run
          </span>
          {quickCommands.map((item) => (
            <button
              key={item.command}
              type="button"
              disabled={isRunning}
              onClick={() => onRunCommand(item.command)}
              title={item.command}
              className="h-5 px-2 rounded border border-white/[0.08] bg-white/[0.025] hover:bg-white/[0.08] disabled:opacity-40 disabled:pointer-events-none text-[10.5px] font-mono text-zinc-300 hover:text-white inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="w-2.5 h-2.5 text-zinc-400 shrink-0" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}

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
        onClick={() => {
          const sel = window.getSelection()?.toString();
          if (sel) return;
          if (isRunning && activeRunSessionId) {
            liveInputRef.current?.focus();
          } else if (!isRunning) {
            commandInputRef.current?.focus();
          }
        }}
        className="flex-1 overflow-y-auto px-3.5 py-2.5 font-mono text-[12px] leading-[1.6] space-y-0.5 selection:bg-white/20 selection:text-white cursor-text"
      >
        {logs.length === 0 ? (
          <div className="text-[11.5px] font-sans text-zinc-500 py-0.5">
            Run web dev commands (
            <span className="font-mono text-zinc-400">npm</span>,{' '}
            <span className="font-mono text-zinc-400">npx</span>,{' '}
            <span className="font-mono text-zinc-400">tsc</span>,{' '}
            <span className="font-mono text-zinc-400">vite</span>,{' '}
            <span className="font-mono text-zinc-400">esbuild</span>,{' '}
            <span className="font-mono text-zinc-400">node</span>,{' '}
            <span className="font-mono text-zinc-400">tsx</span>,{' '}
            <span className="font-mono text-zinc-400">python3</span>,{' '}
            <span className="font-mono text-zinc-400">ls</span>) or type{' '}
            <span className="font-mono text-zinc-300">help</span>.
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
                      ? '$'
                      : '';
            const loc =
              onJumpToLocation &&
              (entry.level === 'error' || entry.level === 'warn') &&
              workspaceFilePaths.length > 0
                ? extractErrorLocation(entry.message, workspaceFilePaths)
                : null;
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
                <span className="break-words min-w-0 flex-1 whitespace-pre-wrap">{entry.message}</span>
                {loc && onJumpToLocation && (
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      onJumpToLocation(loc.file, loc.line, loc.column);
                    }}
                    title={`Open ${loc.file} at line ${loc.line}${loc.column ? `:${loc.column}` : ''}`}
                    className={`shrink-0 ml-1 px-1.5 py-0.5 rounded text-[10.5px] font-mono leading-tight border transition-colors cursor-pointer whitespace-nowrap ${
                      entry.level === 'error'
                        ? 'border-red-500/35 text-red-200 bg-red-500/15 hover:bg-red-500/25'
                        : 'border-amber-400/35 text-amber-200 bg-amber-500/15 hover:bg-amber-500/25'
                    }`}
                  >
                    {loc.file.split('/').pop()}:{loc.line}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Interactive Command / Live Stdin Prompt Footer */}
      {isRunning ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (activeRunSessionId) onSendLiveInput();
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
            disabled={!activeRunSessionId || liveStdinSentEof}
            onChange={(e) => onChangeLiveStdinInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'c') {
                e.preventDefault();
                onStopRunning();
              }
            }}
            placeholder={
              !activeRunSessionId
                ? 'Starting command...'
                : liveStdinSentEof
                  ? 'EOF sent — waiting for command to finish...'
                  : 'Enter live input or press Stop / Ctrl+C...'
            }
            aria-label="Live program standard input"
            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            {activeRunSessionId && (
              <>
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
                  title="Send End-of-File (Ctrl+D)"
                  className="h-6 px-2 text-[11px] font-mono text-zinc-300 bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  EOF
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onStopRunning}
              className="h-6 px-2.5 text-[11px] font-medium text-zinc-200 bg-transparent hover:bg-white/[0.08] border border-white/[0.14] rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              Stop
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmitCommand();
          }}
          className={`h-10 px-3.5 border-t border-white/[0.08] bg-white/[0.025] flex items-center gap-2 shrink-0 ${
            mode === 'popup' ? 'pr-6' : ''
          }`}
        >
          <span className="text-[11px] font-mono text-zinc-400 select-none shrink-0 max-w-[120px] truncate">
            {cwd || '~'}
          </span>
          <span className="text-xs font-mono font-semibold text-white select-none shrink-0">
            $
          </span>
          <input
            ref={commandInputRef}
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            onKeyDown={handleCommandKeyDown}
            placeholder="npm install, npm run build, tsc --noEmit, node app.js..."
            aria-label="Terminal command input"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-white placeholder:text-zinc-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!commandInput.trim()}
            title="Run command (Enter)"
            className="h-6 px-2.5 text-[11px] font-medium text-zinc-950 bg-white hover:bg-zinc-200 disabled:opacity-30 disabled:pointer-events-none rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Run</span>
            <CornerDownLeft className="w-3 h-3 shrink-0" />
          </button>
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
