import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import type { V86 as V86Instance } from 'v86';
import {
  AlertCircle,
  ArrowLeft,
  ExternalLink,
  HelpCircle,
  History,
  PanelLeft,
  PanelLeftClose,
  Pause,
  Play,
  RotateCcw,
  Save,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from 'lucide-react';

interface LinuxPageProps {
  darkSurface: 'default' | 'black';
  onBackToHome?: () => void;
  onNotify?: (message: string) => void;
}

type DistroProfile = 'wsl-shell' | 'linux-vga';
type BootStatus = 'downloading' | 'booting' | 'running' | 'paused' | 'stopped' | 'error';

const HELP_COMMANDS: Array<{ label: string; cmd: string; description: string }> = [
  { label: 'uname -a', cmd: 'uname -a', description: 'Kernel version and architecture' },
  { label: 'cat /etc/os-release', cmd: 'cat /etc/os-release', description: 'Distribution details' },
  { label: 'free -m', cmd: 'free -m', description: 'Memory allocation & usage' },
  { label: 'df -h', cmd: 'df -h', description: 'Mounted filesystems' },
  { label: 'ps', cmd: 'ps', description: 'Running processes' },
  { label: 'top -n 1', cmd: 'top -n 1', description: 'Live process & CPU snapshot' },
  { label: 'head -n 20 /proc/cpuinfo', cmd: 'head -n 20 /proc/cpuinfo', description: 'Emulated CPU info' },
  { label: 'dmesg | tail -n 12', cmd: 'dmesg | tail -n 12', description: 'Recent kernel log lines' },
  { label: 'lua -e "print(2^16)"', cmd: 'lua -e "print(2^16)"', description: 'Evaluate Lua expression' },
  {
    label: 'hello.sh',
    cmd: 'cat << \'EOF\' > hello.sh\n#!/bin/sh\necho "Linux $(uname -r) on $(uname -m)"\nEOF\nchmod +x hello.sh && ./hello.sh',
    description: 'Create and execute a sample script',
  },
];

type V86Constructor = new (options: Record<string, unknown>) => V86Instance;

let cachedV86Ctor: V86Constructor | null = null;

function ensureImmediateShim() {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.global !== 'object' || g.global === null) {
    g.global = globalThis;
  }
  const glb = g.global as Record<string, unknown>;
  if (typeof glb.setImmediate !== 'function') {
    glb.setImmediate = (cb: (...args: unknown[]) => void, ...args: unknown[]) => {
      if (typeof MessageChannel !== 'undefined') {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => cb(...args);
        channel.port2.postMessage(null);
        return 0;
      }
      return window.setTimeout(() => cb(...args), 0);
    };
  }
}

async function loadV86(): Promise<V86Constructor> {
  if (cachedV86Ctor) {
    return cachedV86Ctor;
  }

  // esbuild-wasm defines globalThis.process in browser tabs, which causes v86's
  // top-level `typeof process !== "undefined"` check to select Node's global.setImmediate
  // instead of its browser Web Worker scheduler. Temporarily hide process during v86 load,
  // then restore it cleanly so esbuild-wasm continues working in Workspace.
  const g = globalThis as Record<string, unknown>;
  const hasProcess = 'process' in g;
  const savedDescriptor = hasProcess ? Object.getOwnPropertyDescriptor(g, 'process') : undefined;
  let hidProcess = false;

  if (hasProcess) {
    try {
      hidProcess = delete g.process;
    } catch {
      hidProcess = false;
    }
  }

  if (!hidProcess && 'process' in g) {
    ensureImmediateShim();
  }

  try {
    const mod = await import('v86');
    cachedV86Ctor = mod.V86 as unknown as V86Constructor;
    return cachedV86Ctor;
  } finally {
    if (hidProcess && savedDescriptor) {
      try {
        Object.defineProperty(g, 'process', savedDescriptor);
      } catch {
        g.process = savedDescriptor.value;
      }
    }
  }
}

export const LinuxPage: React.FC<LinuxPageProps> = ({
  darkSurface,
  onBackToHome,
  onNotify,
}) => {
  const isBlackSurface = darkSurface === 'black';

  const [distro, setDistro] = useState<DistroProfile>('wsl-shell');
  const [memoryMb, setMemoryMb] = useState<256 | 512>(256);
  const [status, setStatus] = useState<BootStatus>('downloading');
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [bootNonce, setBootNonce] = useState(0);
  const [shellReady, setShellReady] = useState(false);
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [termDims, setTermDims] = useState<{ cols: number; rows: number }>({ cols: 80, rows: 24 });
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (!helpOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHelpOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [helpOpen]);

  const xtermHostRef = useRef<HTMLDivElement | null>(null);
  const vgaScreenRef = useRef<HTMLDivElement | null>(null);
  const emulatorRef = useRef<V86Instance | null>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const snapshotBufferRef = useRef<ArrayBuffer | null>(null);
  const shellReadyRef = useRef(false);
  const queuedCommandsRef = useRef<string[]>([]);
  const serialSenderRef = useRef<(text: string) => void>(() => {});

  const boxBtnClass = isBlackSurface
    ? 'bg-white dark:bg-[#0a0a0d] border-zinc-200/90 dark:border-white/[0.1] text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-white/[0.06] hover:border-zinc-300 dark:hover:border-white/[0.18]'
    : 'bg-white dark:bg-zinc-900 border-zinc-200/90 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700';

  const sendInput = useCallback(
    (text: string) => {
      const emu = emulatorRef.current;
      if (!emu) return;
      if (distro === 'wsl-shell') {
        if (!shellReadyRef.current) {
          queuedCommandsRef.current.push(text);
          onNotify?.('Command queued until shell finishes booting.');
          return;
        }
        serialSenderRef.current(text);
        xtermRef.current?.focus();
      } else {
        emu.keyboard_send_text(text);
      }
    },
    [distro, onNotify],
  );

  useEffect(() => {
    let cancelled = false;
    let rafId = 0;
    let pasteTimerId: number | null = null;
    let configFallbackTimer: number | null = null;
    const pendingBytes: number[] = [];
    let pasteQueue = '';

    type SerialStage = 'booting' | 'configuring' | 'ready';
    let serialStage: SerialStage = 'booting';
    let bootBuf = '';
    let configBuf = '';
    let readyTail = '';
    let hasShownPrompt = false;
    let bootProgressLineWritten = false;

    const screenRows: string[][] = Array.from({ length: 25 }, () => Array(80).fill(' '));
    let lastShownBootStage = '';

    shellReadyRef.current = false;
    queuedCommandsRef.current = [];

    setStatus('downloading');
    setDownloadPct(0);
    setErrorText(null);
    setShellReady(false);

    snapshotBufferRef.current = null;
    setHasSnapshot(false);

    const isSerialMode = distro === 'wsl-shell';
    let term: XTerm | null = null;
    let fitAddon: FitAddon | null = null;
    let resizeObserver: ResizeObserver | null = null;

    if (isSerialMode && xtermHostRef.current) {
      xtermHostRef.current.innerHTML = '';
      term = new XTerm({
        cursorBlink: true,
        cursorStyle: 'block',
        fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 13.5,
        lineHeight: 1.4,
        scrollback: 5000,
        convertEol: false,
        theme: {
          background: isBlackSurface ? '#000000' : '#0c0c0e',
          foreground: '#e4e4e7',
          cursor: '#4ade80',
          cursorAccent: '#09090b',
          selectionBackground: 'rgba(74, 222, 128, 0.25)',
          black: '#18181b',
          red: '#f87171',
          green: '#4ade80',
          yellow: '#facc15',
          blue: '#60a5fa',
          magenta: '#c084fc',
          cyan: '#22d3ee',
          white: '#f4f4f5',
          brightBlack: '#71717a',
          brightRed: '#fca5a5',
          brightGreen: '#86efac',
          brightYellow: '#fde047',
          brightBlue: '#93c5fd',
          brightMagenta: '#d8b4fe',
          brightCyan: '#67e8f9',
          brightWhite: '#ffffff',
        },
      });
      fitAddon = new FitAddon();
      term.loadAddon(fitAddon);
      term.open(xtermHostRef.current);
      try {
        fitAddon.fit();
        setTermDims({ cols: term.cols, rows: term.rows });
      } catch {
        // ignore initial size race
      }
      term.write('\x1b[90mDownloading Linux kernel image...\x1b[0m');
      bootProgressLineWritten = true;

      xtermRef.current = term;
      fitAddonRef.current = fitAddon;

      resizeObserver = new ResizeObserver(() => {
        try {
          fitAddon?.fit();
          if (term) {
            setTermDims({ cols: term.cols, rows: term.rows });
          }
        } catch {
          // ignore resize race
        }
      });
      resizeObserver.observe(xtermHostRef.current);
    }

    const flushSerialQueue = () => {
      rafId = 0;
      if (cancelled || !term || pendingBytes.length === 0) return;
      const batch = new Uint8Array(pendingBytes.splice(0, pendingBytes.length));
      term.write(batch);
    };

    let emulator: V86Instance | null = null;

    // Pace larger pastes in 8-byte chunks so the emulated 16550 UART 16-byte RX FIFO
    // never drops newlines or mid-string characters when pasting multi-line commands.
    const sendPacedSerial = (raw: string) => {
      const emu = emulator;
      if (!emu || cancelled || !raw) return;
      const normalized = raw.replace(/\r\n/g, '\r').replace(/\n/g, '\r');
      if (normalized.length <= 4 && !pasteQueue.length) {
        emu.serial0_send(normalized);
        return;
      }
      pasteQueue += normalized;
      if (pasteTimerId !== null) return;
      pasteTimerId = window.setInterval(() => {
        if (cancelled || !emulator || !pasteQueue.length) {
          if (pasteTimerId !== null) {
            window.clearInterval(pasteTimerId);
            pasteTimerId = null;
          }
          pasteQueue = '';
          return;
        }
        const chunk = pasteQueue.slice(0, 8);
        pasteQueue = pasteQueue.slice(8);
        emulator.serial0_send(chunk);
        if (!pasteQueue.length && pasteTimerId !== null) {
          window.clearInterval(pasteTimerId);
          pasteTimerId = null;
        }
      }, 14);
    };
    serialSenderRef.current = sendPacedSerial;

    if (term) {
      term.onData((data) => {
        sendPacedSerial(data);
      });
    }

    const finalizeShellReady = () => {
      if (hasShownPrompt || cancelled) return;
      hasShownPrompt = true;
      shellReadyRef.current = true;
      setShellReady(true);
      setStatus('running');
      term?.focus();
      if (queuedCommandsRef.current.length > 0) {
        const pending = queuedCommandsRef.current.splice(0, queuedCommandsRef.current.length);
        for (const cmd of pending) {
          sendPacedSerial(cmd);
        }
      }
    };

    const enterCleanInteractiveShell = () => {
      if (serialStage === 'ready' || cancelled) return;
      serialStage = 'ready';
      if (configFallbackTimer !== null) {
        window.clearTimeout(configFallbackTimer);
        configFallbackTimer = null;
      }
      pendingBytes.length = 0;
      if (term) {
        term.reset();
        term.writeln('\x1b[1;32mLostAtom Linux\x1b[0m \x1b[90m· 5.6.15 i686 (ttyS0)\x1b[0m');
      }
    };

    const handleDownloadProgress = (e: {
      file_name: string;
      lengthComputable: boolean;
      total: number;
      loaded: number;
    }) => {
      if (cancelled) return;
      if (e.lengthComputable && e.total > 0) {
        const pct = Math.min(100, Math.round((e.loaded / e.total) * 100));
        setDownloadPct(pct);
      }
    };

    const handleDownloadError = (e: { file_name: string }) => {
      if (cancelled) return;
      const msg = `Failed to load Linux asset (${e.file_name}). Check connection and retry.`;
      setStatus('error');
      setErrorText(msg);
      term?.writeln(`\r\n\x1b[31m${msg}\x1b[0m`);
    };

    const handleEmulatorLoaded = () => {
      if (cancelled || !emulator) return;
      setDownloadPct(100);
      setStatus(isSerialMode ? 'booting' : 'running');
      if (isSerialMode && term) {
        if (bootProgressLineWritten) {
          term.write('\r\x1b[2K');
        }
        term.write('\x1b[90mBooting Linux kernel 5.6.15...\x1b[0m');
        bootProgressLineWritten = true;
      }
      try {
        void emulator.run();
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setErrorText(err instanceof Error ? err.message : 'Unable to start Linux VM.');
        }
      }
    };

    const handleEmulatorStarted = () => {
      if (cancelled) return;
      setStatus(() => {
        if (!isSerialMode) return 'running';
        return shellReadyRef.current ? 'running' : 'booting';
      });
    };

    const handleEmulatorStopped = () => {
      if (cancelled) return;
      setStatus((prev) => (prev === 'error' ? 'error' : 'paused'));
    };

    const handleScreenPutChar = (payload: [number, number, number]) => {
      if (cancelled || !isSerialMode || serialStage !== 'booting' || !term) return;
      if (!Array.isArray(payload) || payload.length < 3) return;
      const [row, col, code] = payload;
      if (row < 0 || row >= 25 || col < 0 || col >= 80) return;
      const ch = code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
      screenRows[row][col] = ch;
      const line = screenRows[row].join('').trim();
      if (
        line &&
        (line.includes('Decompressing Linux') ||
          line.includes('Parsing ELF') ||
          line.includes('Booting the kernel')) &&
        line !== lastShownBootStage
      ) {
        lastShownBootStage = line;
        term.write(`\r\x1b[2K\x1b[90m${line}\x1b[0m`);
        bootProgressLineWritten = true;
      }
    };

    const handleSerialByte = (byte: number) => {
      if (cancelled || !isSerialMode) return;
      const ch = String.fromCharCode(byte);

      if (serialStage === 'booting') {
        bootBuf = (bootBuf + ch).slice(-128);
        if (bootBuf.endsWith('~% ')) {
          serialStage = 'configuring';
          configBuf = '';
          const cols = Math.max(40, term?.cols || 100);
          const rows = Math.max(12, term?.rows || 24);
          if (term && bootProgressLineWritten) {
            term.write('\r\x1b[2K\x1b[90mStarting interactive shell...\x1b[0m');
          }
          sendPacedSerial(
            `E=$(printf '\\033'); stty cols ${cols} rows ${rows} 2>/dev/null; export PS1="\\[\${E}[1;32m\\]root@lostatom\\[\${E}[0m\\]:\\[\${E}[1;34m\\]\\w\\[\${E}[0m\\]# "; clear\r`,
          );
          configFallbackTimer = window.setTimeout(() => {
            if (!cancelled && serialStage === 'configuring') {
              enterCleanInteractiveShell();
              sendPacedSerial('\r');
              finalizeShellReady();
            }
          }, 3000);
        }
        return;
      }

      if (serialStage === 'configuring') {
        configBuf = (configBuf + ch).slice(-256);
        if (configBuf.includes('\x1b[J') || configBuf.includes('\x1b[2J')) {
          enterCleanInteractiveShell();
        }
        return;
      }

      pendingBytes.push(byte);
      if (!rafId) {
        rafId = window.requestAnimationFrame(flushSerialQueue);
      }

      if (!hasShownPrompt) {
        readyTail = (readyTail + ch).slice(-48);
        if (readyTail.endsWith('# ') || readyTail.endsWith('~% ')) {
          finalizeShellReady();
        }
      }
    };

    const startVm = async () => {
      try {
        const V86Ctor = await loadV86();
        if (cancelled) return;

        const commonOptions: Record<string, unknown> = {
          wasm_path: '/v86/v86.wasm',
          memory_size: memoryMb * 1024 * 1024,
          vga_memory_size: 8 * 1024 * 1024,
          bios: { url: '/v86/seabios.bin' },
          vga_bios: { url: '/v86/vgabios.bin' },
          autostart: false,
          disable_speaker: true,
        };

        if (isSerialMode) {
          emulator = new V86Ctor({
            ...commonOptions,
            bzimage: {
              url: '/api/linux/image/buildroot-bzimage.bin',
              async: false,
            },
            filesystem: {},
            cmdline: 'tsc=reliable mitigations=off random.trust_cpu=on',
            disable_keyboard: true,
            disable_mouse: true,
          });
        } else {
          if (vgaScreenRef.current) {
            vgaScreenRef.current.innerHTML =
              '<div style="white-space: pre; font: 14px monospace; line-height: 16px;"></div><canvas style="display: none;"></canvas>';
          }
          emulator = new V86Ctor({
            ...commonOptions,
            screen_container: vgaScreenRef.current,
            cdrom: {
              url: '/api/linux/image/linux4.iso',
              async: false,
            },
            disable_keyboard: false,
            disable_mouse: true,
          });
        }

        emulatorRef.current = emulator;
        emulator.add_listener('download-progress', handleDownloadProgress);
        emulator.add_listener('download-error', handleDownloadError);
        emulator.add_listener('emulator-loaded', handleEmulatorLoaded);
        emulator.add_listener('emulator-started', handleEmulatorStarted);
        emulator.add_listener('emulator-stopped', handleEmulatorStopped);
        if (isSerialMode) {
          emulator.add_listener('screen-put-char', handleScreenPutChar);
          emulator.add_listener('serial0-output-byte', handleSerialByte);
        }
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Unable to initialize x86 WebAssembly VM.';
        setStatus('error');
        setErrorText(msg);
        term?.writeln(`\r\n\x1b[31mError: ${msg}\x1b[0m`);
      }
    };

    void startVm();

    return () => {
      cancelled = true;
      serialSenderRef.current = () => {};
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      if (pasteTimerId !== null) {
        window.clearInterval(pasteTimerId);
      }
      if (configFallbackTimer !== null) {
        window.clearTimeout(configFallbackTimer);
      }
      resizeObserver?.disconnect();
      if (emulator) {
        try {
          emulator.remove_listener('download-progress', handleDownloadProgress);
          emulator.remove_listener('download-error', handleDownloadError);
          emulator.remove_listener('emulator-loaded', handleEmulatorLoaded);
          emulator.remove_listener('emulator-started', handleEmulatorStarted);
          emulator.remove_listener('emulator-stopped', handleEmulatorStopped);
          if (isSerialMode) {
            emulator.remove_listener('screen-put-char', handleScreenPutChar);
            emulator.remove_listener('serial0-output-byte', handleSerialByte);
          }
          void emulator.destroy();
        } catch {
          // ignore teardown error
        }
        if (emulatorRef.current === emulator) {
          emulatorRef.current = null;
        }
      }
      if (vgaScreenRef.current) {
        vgaScreenRef.current.innerHTML = '';
      }
      term?.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    };
  }, [distro, memoryMb, bootNonce]);

  useEffect(() => {
    const term = xtermRef.current;
    if (!term) return;
    term.options.theme = {
      ...term.options.theme,
      background: isBlackSurface ? '#000000' : '#0c0c0e',
    };
  }, [isBlackSurface]);

  const handleTogglePause = async () => {
    const emu = emulatorRef.current;
    if (!emu) return;
    if (emu.is_running()) {
      await emu.stop();
      setStatus('paused');
    } else {
      await emu.run();
      setStatus(distro === 'wsl-shell' && !shellReadyRef.current ? 'booting' : 'running');
      xtermRef.current?.focus();
    }
  };

  const handleRestart = () => {
    setBootNonce((n) => n + 1);
  };

  const handleClearTerminal = () => {
    if (distro === 'wsl-shell' && xtermRef.current) {
      xtermRef.current.clear();
      emulatorRef.current?.serial0_send('\x0c');
      xtermRef.current.focus();
    }
  };

  const handleSaveSnapshot = async () => {
    const emu = emulatorRef.current;
    if (!emu || snapshotBusy) return;
    setSnapshotBusy(true);
    try {
      const stateBuf = await emu.save_state();
      snapshotBufferRef.current = stateBuf;
      setHasSnapshot(true);
      onNotify?.(`Saved Linux VM snapshot (${Math.round(stateBuf.byteLength / (1024 * 1024))} MB)`);
    } catch {
      onNotify?.('Unable to save VM snapshot right now.');
    } finally {
      setSnapshotBusy(false);
    }
  };

  const handleRestoreSnapshot = async () => {
    const emu = emulatorRef.current;
    const buf = snapshotBufferRef.current;
    if (!emu || !buf || snapshotBusy) return;
    setSnapshotBusy(true);
    try {
      await emu.restore_state(buf);
      if (!emu.is_running()) {
        await emu.run();
      }
      shellReadyRef.current = distro === 'wsl-shell';
      if (distro === 'wsl-shell') setShellReady(true);
      setStatus('running');
      onNotify?.('Restored Linux VM snapshot');
      xtermRef.current?.focus();
    } catch {
      onNotify?.('Snapshot restore failed for current VM configuration.');
    } finally {
      setSnapshotBusy(false);
    }
  };

  const statusMeta =
    status === 'downloading'
      ? {
          label: `Loading OS${downloadPct !== null ? ` ${downloadPct}%` : ''}`,
          dot: 'bg-amber-400',
        }
      : status === 'booting'
        ? { label: 'Booting kernel', dot: 'bg-amber-400' }
        : status === 'running'
          ? { label: 'Online', dot: 'bg-emerald-500' }
          : status === 'paused'
            ? { label: 'Paused', dot: 'bg-zinc-400' }
            : status === 'error'
              ? { label: 'Boot error', dot: 'bg-red-500' }
              : { label: 'Stopped', dot: 'bg-zinc-500' };

  return (
    <div
      className={`flex-1 flex flex-col min-h-[100dvh] h-[100dvh] overflow-hidden ${
        isBlackSurface ? 'bg-white dark:bg-black' : 'bg-[#F8FAFC] dark:bg-[#050507]'
      }`}
    >
      {/* Top Linux Toolbar — Clean Boxed Controls */}
      <div
        className={`h-12 px-3 sm:px-5 border-b flex items-center justify-between gap-2 shrink-0 ${
          isBlackSurface
            ? 'border-zinc-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-black/95'
            : 'border-zinc-200/80 dark:border-zinc-800/80 bg-white/95 dark:bg-[#09090B]/95'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              title="Back to Home"
              className={`inline-flex items-center gap-1.5 h-8 px-2 sm:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${boxBtnClass}`}
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Home</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? 'Hide inspector' : 'Show inspector'}
            aria-label={sidebarOpen ? 'Hide inspector' : 'Show inspector'}
            className={`inline-flex items-center justify-center w-8 h-8 border rounded-lg transition-all duration-150 shrink-0 cursor-pointer active:scale-[0.98] ${boxBtnClass}`}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-3.5 h-3.5" />
            ) : (
              <PanelLeft className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Distro Switcher */}
          <div
            className={`inline-flex items-center h-8 p-0.5 border rounded-lg shrink-0 ${
              isBlackSurface
                ? 'bg-zinc-100/90 dark:bg-white/[0.04] border-zinc-200/80 dark:border-white/[0.1]'
                : 'bg-zinc-100/90 dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800'
            }`}
          >
            <button
              type="button"
              onClick={() => setDistro('wsl-shell')}
              className={`h-7 px-2 sm:px-2.5 text-xs font-medium rounded-[6px] transition-all whitespace-nowrap cursor-pointer ${
                distro === 'wsl-shell'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <span className="sm:hidden">Shell</span>
              <span className="hidden sm:inline">Linux 5.6 (Shell)</span>
            </button>
            <button
              type="button"
              onClick={() => setDistro('linux-vga')}
              className={`h-7 px-2 sm:px-2.5 text-xs font-medium rounded-[6px] transition-all whitespace-nowrap cursor-pointer ${
                distro === 'linux-vga'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <span className="sm:hidden">VGA</span>
              <span className="hidden sm:inline">Linux 4 (VGA)</span>
            </button>
          </div>

          {/* RAM Switcher */}
          <div
            className={`hidden md:inline-flex items-center h-8 p-0.5 border rounded-lg shrink-0 ${
              isBlackSurface
                ? 'bg-zinc-100/90 dark:bg-white/[0.04] border-zinc-200/80 dark:border-white/[0.1]'
                : 'bg-zinc-100/90 dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800'
            }`}
            title="VM Memory Allocation"
          >
            {([256, 512] as const).map((mb) => (
              <button
                key={mb}
                type="button"
                onClick={() => setMemoryMb(mb)}
                className={`h-7 px-2.5 text-[11.5px] font-mono tabular-nums font-medium rounded-[6px] transition-all whitespace-nowrap cursor-pointer ${
                  memoryMb === mb
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                {mb}M
              </button>
            ))}
          </div>
        </div>

        {/* Right Boxed Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {distro === 'wsl-shell' && (
            <>
              <button
                type="button"
                onClick={() => sendInput('\x03')}
                title="Send Interrupt (Ctrl+C)"
                className={`inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${boxBtnClass}`}
              >
                <span className="font-mono text-[11px]">Ctrl+C</span>
              </button>

              <button
                type="button"
                onClick={handleClearTerminal}
                title="Clear terminal screen"
                aria-label="Clear terminal screen"
                className={`hidden sm:inline-flex items-center justify-center gap-1.5 h-8 px-2 lg:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${boxBtnClass}`}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden lg:inline">Clear</span>
              </button>
            </>
          )}

          <button
            type="button"
            disabled={status === 'downloading' || status === 'error'}
            onClick={handleTogglePause}
            title={status === 'paused' ? 'Resume VM' : 'Pause VM'}
            aria-label={status === 'paused' ? 'Resume VM' : 'Pause VM'}
            className={`inline-flex items-center justify-center gap-1.5 h-8 px-2 lg:px-2.5 text-xs font-medium border rounded-lg disabled:opacity-40 disabled:pointer-events-none transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${boxBtnClass}`}
          >
            {status === 'paused' ? (
              <>
                <Play className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden lg:inline">Resume</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden lg:inline">Pause</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleRestart}
            title="Reboot Linux"
            aria-label="Reboot Linux"
            className={`inline-flex items-center justify-center gap-1.5 h-8 px-2 lg:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${boxBtnClass}`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Restart</span>
          </button>

          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            title="Commands & shortcuts"
            aria-label="Commands & shortcuts"
            className={`inline-flex items-center justify-center gap-1.5 h-8 px-2 lg:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${boxBtnClass}`}
          >
            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Help</span>
          </button>

          <a
            href="#/linux"
            target="_blank"
            rel="noopener noreferrer"
            title="Open Linux in new browser tab"
            aria-label="Open Linux in new browser tab"
            className={`hidden sm:inline-flex items-center justify-center w-8 h-8 border rounded-lg transition-all duration-150 shrink-0 cursor-pointer active:scale-[0.98] ${boxBtnClass}`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Main Split Linux Environment */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Clean Left Inspector Sidebar */}
        {sidebarOpen && (
          <aside
            className={`w-60 border-r shrink-0 flex flex-col overflow-y-auto ${
              isBlackSurface
                ? 'border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#050507]'
                : 'border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-[#09090B]'
            }`}
          >
            {/* Compact System Info Table */}
            <div className="px-4 py-3.5 border-b border-zinc-200/80 dark:border-white/[0.08]">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-2.5">
                System
              </div>
              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-500 dark:text-zinc-400">Distro</dt>
                  <dd className="font-mono text-zinc-900 dark:text-zinc-100">
                    {distro === 'wsl-shell' ? 'Buildroot 2020.05' : 'Linux 4 ISO'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-500 dark:text-zinc-400">Kernel</dt>
                  <dd className="font-mono text-zinc-900 dark:text-zinc-100">
                    {distro === 'wsl-shell' ? '5.6.15 i686' : '4.x x86'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-500 dark:text-zinc-400">Console</dt>
                  <dd className="font-mono text-zinc-900 dark:text-zinc-100">
                    {distro === 'wsl-shell' ? '/bin/ash · ttyS0' : 'VGA · tty1'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-500 dark:text-zinc-400">Memory</dt>
                  <dd className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                    {memoryMb} MB
                  </dd>
                </div>
              </dl>
            </div>

            {/* VM Snapshot Controls */}
            <div className="px-4 py-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                VM Snapshot
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={status !== 'running' || snapshotBusy}
                  onClick={() => void handleSaveSnapshot()}
                  className={`h-8 px-2 text-xs font-medium border rounded-lg inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer ${boxBtnClass}`}
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  disabled={!hasSnapshot || snapshotBusy}
                  onClick={() => void handleRestoreSnapshot()}
                  className={`h-8 px-2 text-xs font-medium border rounded-lg inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer ${boxBtnClass}`}
                >
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span>Restore</span>
                </button>
              </div>
            </div>
          </aside>
        )}

        {/* Primary Linux Terminal Surface */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col p-3 sm:p-4">
          <div
            className={`relative flex-1 min-h-0 rounded-xl border overflow-hidden flex flex-col ${
              isBlackSurface
                ? 'bg-black border-zinc-300/80 dark:border-white/[0.12]'
                : 'bg-[#0c0c0e] border-zinc-300/80 dark:border-zinc-800'
            }`}
          >
            {/* Authentic Linux Terminal Window Bar */}
            <div className="h-9 px-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0 bg-[#141418]">
              <div className="flex items-center gap-2 min-w-0 font-mono text-xs">
                <TerminalIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                {distro === 'wsl-shell' ? (
                  <div className="flex items-center gap-2 min-w-0 truncate">
                    <span className="text-emerald-400 font-semibold">root@lostatom</span>
                    <span className="text-zinc-500">:</span>
                    <span className="text-blue-400">~</span>
                    <span className="hidden sm:inline text-zinc-500">
                      — ash · {termDims.cols}×{termDims.rows}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 min-w-0 truncate text-zinc-200">
                    <span>tty1</span>
                    <span className="text-zinc-500">·</span>
                    <span className="text-zinc-400">VGA Console (Linux 4)</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] tabular-nums text-zinc-300">
                <span className={`w-2 h-2 rounded-full shrink-0 ${statusMeta.dot}`} />
                <span>{statusMeta.label}</span>
              </div>
            </div>

            {/* Boot Error Notice */}
            {status === 'error' && errorText && (
              <div className="m-4 p-3.5 rounded-lg border border-red-500/30 bg-red-950/30 text-red-200 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 text-xs">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{errorText}</span>
                </div>
                <button
                  type="button"
                  onClick={handleRestart}
                  className="h-8 px-3 rounded-lg bg-white text-zinc-950 text-xs font-medium hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Retry Boot
                </button>
              </div>
            )}

            {/* Terminal or VGA Screen Host */}
            {distro === 'wsl-shell' ? (
              <div
                key="wsl-shell"
                onClick={() => xtermRef.current?.focus()}
                className="flex-1 min-h-0 w-full p-2.5 sm:p-3.5 cursor-text"
              >
                <div ref={xtermHostRef} className="w-full h-full" />
              </div>
            ) : (
              <div
                key="linux-vga"
                onClick={() => vgaScreenRef.current?.focus()}
                tabIndex={0}
                className="flex-1 min-h-0 w-full p-4 overflow-auto flex items-start justify-center focus:outline-none"
              >
                <div
                  ref={vgaScreenRef}
                  className="font-mono text-[14px] leading-[16px] text-zinc-100 select-text"
                />
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Help & Command Reference Modal */}
      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Linux Help & Commands"
          onClick={() => setHelpOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg rounded-xl border shadow-2xl overflow-hidden ${
              isBlackSurface
                ? 'bg-white dark:bg-[#0a0a0d] border-zinc-200 dark:border-white/[0.12]'
                : 'bg-white dark:bg-[#09090B] border-zinc-200 dark:border-zinc-800'
            }`}
          >
            <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
                <TerminalIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Linux Shell Help</span>
              </div>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="w-7 h-7 rounded-md inline-flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
              {/* Shortcuts */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="px-3 py-2 rounded-lg border border-zinc-200/80 dark:border-white/[0.08]">
                  <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    Ctrl + C
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Interrupt process
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg border border-zinc-200/80 dark:border-white/[0.08]">
                  <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    Ctrl + L
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Clear terminal
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg border border-zinc-200/80 dark:border-white/[0.08]">
                  <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    Tab
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Auto-complete path
                  </div>
                </div>
              </div>

              {/* Command Reference */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    Commands
                  </span>
                  {distro === 'wsl-shell' && shellReady && (
                    <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                      Click to run in terminal
                    </span>
                  )}
                </div>

                <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06] border border-zinc-200/80 dark:border-white/[0.08] rounded-lg overflow-hidden">
                  {HELP_COMMANDS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={distro !== 'wsl-shell'}
                      onClick={() => {
                        sendInput(`${item.cmd}\n`);
                        setHelpOpen(false);
                      }}
                      className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.04] disabled:opacity-50 disabled:pointer-events-none transition-colors cursor-pointer"
                    >
                      <span className="font-mono text-xs text-zinc-900 dark:text-zinc-100 truncate">
                        <span className="text-emerald-600 dark:text-emerald-400 mr-1.5 select-none">
                          $
                        </span>
                        {item.label}
                      </span>
                      <span className="text-[11.5px] text-zinc-500 dark:text-zinc-400 shrink-0">
                        {item.description}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
