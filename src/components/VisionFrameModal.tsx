import React, { useEffect, useRef } from 'react';
import {
  Camera,
  Download,
  ImagePlus,
  Loader2,
  Sparkles,
  Square,
  Video,
  X,
} from 'lucide-react';
import { VisionFramePayload, VisionSourceMode } from '../utils/visionPythonRuntime';

interface VisionFrameModalProps {
  open: boolean;
  isRunning: boolean;
  frame: VisionFramePayload | null;
  sourceMode: VisionSourceMode;
  sourceWarning: string | null;
  detectorStatus: string | null;
  isBlackSurface: boolean;
  onChangeSource: (mode: VisionSourceMode, customImageUrl?: string) => void;
  onSendKey: (keyCode: number) => void;
  onStop: () => void;
  onClose: () => void;
}

export const VisionFrameModal: React.FC<VisionFrameModalProps> = ({
  open,
  isRunning,
  frame,
  sourceMode,
  sourceWarning,
  detectorStatus,
  isBlackSurface,
  onChangeSource,
  onSendKey,
  onStop,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!frame || !canvasRef.current) return;
    const canvas = canvasRef.current;
    if (canvas.width !== frame.width || canvas.height !== frame.height) {
      canvas.width = frame.width;
      canvas.height = frame.height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const imgData = new ImageData(new Uint8ClampedArray(frame.rgba), frame.width, frame.height);
    ctx.putImageData(imgData, 0, 0);
  }, [frame]);

  useEffect(() => {
    if (!open || !isRunning) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Escape') {
        onSendKey(27);
      } else if (e.key.length === 1) {
        onSendKey(e.key.charCodeAt(0));
      } else if (e.key === 'Enter') {
        onSendKey(13);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, isRunning, onSendKey]);

  if (!open) return null;

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeSource('custom-image', reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(frame?.windowName || 'frame').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    a.click();
  };

  return (
    <div
      className="fixed bottom-4 right-4 z-50 w-[min(94vw,660px)] rounded-xl overflow-hidden border shadow-[0_24px_64px_rgba(0,0,0,0.45)] transition-colors select-none"
      style={{
        backgroundColor: isBlackSurface ? '#09090b' : undefined,
      }}
    >
      <div
        className={`${
          isBlackSurface
            ? 'bg-[#0b0b0e] border-white/[0.12]'
            : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800'
        } flex flex-col`}
      >
        {/* Native-Style Vision Window Header */}
        <div
          className={`h-9 px-3 flex items-center justify-between border-b ${
            isBlackSurface
              ? 'bg-[#121216] border-white/[0.08]'
              : 'bg-zinc-100/90 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                title="Close Vision Window"
                aria-label="Close Vision Window"
                className="w-3 h-3 rounded-full bg-rose-500/90 hover:bg-rose-500 transition-colors cursor-pointer"
              />
              <span className="w-3 h-3 rounded-full bg-amber-400/90" />
              <span className="w-3 h-3 rounded-full bg-emerald-500/90" />
            </div>
            <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
              {frame?.windowName || 'Frame'}
            </span>
            {frame && (
              <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                {frame.width}×{frame.height}
                {frame.fps > 0 ? ` · ${frame.fps} fps` : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isRunning && (
              <button
                type="button"
                onClick={onStop}
                title="Stop execution (or press Q / Esc)"
                className="inline-flex items-center gap-1 h-6 px-2 text-[11px] font-medium text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 rounded-md transition-colors cursor-pointer"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>Stop</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveSnapshot}
              disabled={!frame}
              title="Download frame snapshot"
              className="p-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white rounded hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white rounded hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Input Source Switcher Bar */}
        <div
          className={`px-3 py-1.5 flex items-center justify-between gap-2 border-b text-[11px] ${
            isBlackSurface
              ? 'bg-[#09090c] border-white/[0.07]'
              : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200/80 dark:border-zinc-800/80'
          }`}
        >
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => onChangeSource('webcam')}
              className={`inline-flex items-center gap-1 h-6 px-2 rounded-md font-medium transition-colors cursor-pointer ${
                sourceMode === 'webcam'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Camera className="w-3 h-3" />
              <span>Webcam</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeSource('demo-ball')}
              className={`inline-flex items-center gap-1 h-6 px-2 rounded-md font-medium transition-colors cursor-pointer ${
                sourceMode === 'demo-ball'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Video className="w-3 h-3" />
              <span>Demo: Motion</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeSource('demo-street')}
              className={`inline-flex items-center gap-1 h-6 px-2 rounded-md font-medium transition-colors cursor-pointer ${
                sourceMode === 'demo-street'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Demo: Street</span>
            </button>
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className={`inline-flex items-center gap-1 h-6 px-2 rounded-md font-medium transition-colors cursor-pointer ${
                sourceMode === 'custom-image'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]'
              }`}
            >
              <ImagePlus className="w-3 h-3" />
              <span>Photo</span>
            </button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="hidden"
            />
          </div>

          <span className="hidden sm:inline text-[10px] font-mono text-zinc-400 dark:text-zinc-500">
            Press Q / Esc for waitKey
          </span>
        </div>

        {(sourceWarning || detectorStatus) && (
          <div className="px-3 py-1.5 text-[11px] bg-amber-500/10 text-amber-700 dark:text-amber-300 border-b border-amber-500/20 flex items-center gap-2">
            {detectorStatus && <Loader2 className="w-3 h-3 animate-spin shrink-0" />}
            <span className="truncate">{detectorStatus || sourceWarning}</span>
          </div>
        )}

        {/* Video / CV Output Canvas */}
        <div className="relative bg-black flex items-center justify-center min-h-[260px] max-h-[60vh]">
          <canvas
            ref={canvasRef}
            className="max-w-full max-h-[58vh] w-auto h-auto block object-contain"
          />
          {!frame && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-6 text-center text-zinc-400 text-xs">
              {isRunning ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-zinc-300" />
                  <span className="text-zinc-200 font-medium">
                    {detectorStatus || 'Initializing OpenCV frame output...'}
                  </span>
                  <span className="text-[11px] text-zinc-500 max-w-sm">
                    First load caches OpenCV in your browser so future runs start in under a second.
                  </span>
                </>
              ) : (
                <>
                  <span className="text-zinc-300 font-medium">
                    Script stopped before rendering a frame
                  </span>
                  <span className="text-[11px] text-zinc-500 max-w-sm">
                    Check the Terminal panel below for any Python output or syntax errors.
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
