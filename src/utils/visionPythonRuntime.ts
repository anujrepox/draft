import { WorkspaceFile } from '../types';
import { RunStreamEvent } from './localRunApi';
import {
  getSharedOpenCvPyodide,
  getSharedPyodide,
  loadExternalBrowserScript,
} from './pyodideLoader';
import { sanitizeVirtualPath } from './virtualPreviewBundler';

export type VisionSourceMode = 'webcam' | 'demo-ball' | 'demo-street' | 'custom-image';

export interface VisionDetectionItem {
  label: string;
  score: number;
  box: [number, number, number, number]; // [x, y, width, height]
}

export interface VisionFramePayload {
  windowName: string;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  fps: number;
}

export interface VisionRuntimeSessionHooks {
  onFrame: (payload: VisionFramePayload) => void;
  onDestroyWindow: (windowName: string | null) => void;
  onSourceChange?: (mode: VisionSourceMode, error?: string | null) => void;
  onDetectorStatus?: (status: string | null) => void;
}

interface VisionGlobalWindow extends Window {
  tf?: unknown;
  cocoSsd?: {
    load: (config?: { base?: string }) => Promise<{
      detect: (
        img: HTMLCanvasElement | HTMLVideoElement | ImageData,
        maxNumBoxes?: number,
        minScore?: number,
      ) => Promise<Array<{ class: string; score: number; bbox: [number, number, number, number] }>>;
    }>;
  };
}

function getVisionWindow(): VisionGlobalWindow {
  return window as unknown as VisionGlobalWindow;
}

let cocoModelPromise: Promise<{
  detect: (
    img: HTMLCanvasElement | HTMLVideoElement | ImageData,
    maxNumBoxes?: number,
    minScore?: number,
  ) => Promise<Array<{ class: string; score: number; bbox: [number, number, number, number] }>>;
}> | null = null;

async function getCocoSsdDetector(onLog?: (msg: string) => void) {
  if (!cocoModelPromise) {
    cocoModelPromise = (async () => {
      onLog?.('Loading AI Object Detection model (COCO-SSD)...');
      const win = getVisionWindow();
      if (!win.tf) {
        await loadExternalBrowserScript(
          'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js',
        );
      }
      if (!win.cocoSsd) {
        await loadExternalBrowserScript(
          'https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js',
        );
      }
      if (!win.cocoSsd) {
        throw new Error('COCO-SSD detector failed to initialize.');
      }
      return win.cocoSsd.load({ base: 'lite_mobilenet_v2' });
    })().catch((err) => {
      cocoModelPromise = null;
      throw err;
    });
  }
  return cocoModelPromise;
}

function decodeDataUrlToBytes(dataUrl: string): Uint8Array | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const meta = dataUrl.slice(5, commaIdx);
    const payload = dataUrl.slice(commaIdx + 1);
    if (meta.includes(';base64')) {
      const bin = atob(payload.replace(/\s+/g, ''));
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new TextEncoder().encode(decodeURIComponent(payload));
  } catch {
    return null;
  }
}

export function preloadVisionRuntime(withOpenCv = true, withDetector = false): void {
  if (withOpenCv) {
    void getSharedOpenCvPyodide().catch(() => {});
  } else {
    void getSharedPyodide().catch(() => {});
  }
  if (withDetector) {
    void getCocoSsdDetector().catch(() => {});
  }
}

function hasCv2ImportsOrCalls(source: string): boolean {
  return (
    /(^|\n)\s*(import\s+cv2\b|from\s+cv2\b|import\s+imutils\b|from\s+imutils\b)/m.test(source) ||
    /\bcv2\.(VideoCapture|imshow|waitKey|detect_objects|draw_detections|cvtColor|inRange|imread|imwrite|GaussianBlur|Canny|findContours)\b/.test(
      source,
    )
  );
}

export function isVisionPythonScript(files: WorkspaceFile[], entryPath: string): boolean {
  if (!/\.pyw?$/i.test(entryPath)) return false;
  const cleanEntry = sanitizeVirtualPath(entryPath);
  const entryFile = files.find((f) => !f.isBinary && sanitizeVirtualPath(f.path) === cleanEntry);
  if (!entryFile) return false;
  if (hasCv2ImportsOrCalls(entryFile.content)) return true;

  // Also detect if entry script imports a local .py module that uses cv2/imutils
  const pyModules = files.filter((f) => !f.isBinary && /\.pyw?$/i.test(f.path) && f.path !== entryFile.path);
  for (const mod of pyModules) {
    if (!hasCv2ImportsOrCalls(mod.content)) continue;
    const modStem = sanitizeVirtualPath(mod.path).replace(/\.pyw?$/i, '').split('/').pop();
    if (modStem && new RegExp(`\\b(import|from)\\s+${modStem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(entryFile.content)) {
      return true;
    }
  }
  return false;
}

class VisionFeedEngine {
  private sourceMode: VisionSourceMode = 'demo-ball';
  private webcamStream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private webcamInitPromise: Promise<boolean> | null = null;
  private webcamCancelWait: (() => void) | null = null;
  private captureCanvas: HTMLCanvasElement;
  private captureCtx: CanvasRenderingContext2D;
  private customImage: HTMLImageElement | null = null;
  private startTs = performance.now();
  private lastError: string | null = null;
  private keyQueue: number[] = [];
  private waitingKeyResolve: ((code: number) => void) | null = null;
  private aborted = false;
  private onSourceChange?: (mode: VisionSourceMode, error?: string | null) => void;

  constructor(initialMode: VisionSourceMode = 'webcam') {
    this.sourceMode = initialMode;
    this.captureCanvas = document.createElement('canvas');
    this.captureCanvas.width = 480;
    this.captureCanvas.height = 360;
    const ctx = this.captureCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas unavailable for video capture.');
    this.captureCtx = ctx;
  }

  setSourceChangeListener(fn?: (mode: VisionSourceMode, error?: string | null) => void) {
    this.onSourceChange = fn;
  }

  getMode(): VisionSourceMode {
    return this.sourceMode;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  warmWebcam(): void {
    if (this.sourceMode === 'webcam') {
      void this.ensureWebcam();
    }
  }

  pushKey(keyCode: number) {
    if (this.waitingKeyResolve) {
      const resolve = this.waitingKeyResolve;
      this.waitingKeyResolve = null;
      resolve(keyCode);
      return;
    }
    if (this.keyQueue.length < 32) {
      this.keyQueue.push(keyCode);
    }
  }

  async waitKey(delayMs: number): Promise<number> {
    if (this.aborted) return 27;
    if (this.keyQueue.length > 0) {
      await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
      return this.keyQueue.shift() ?? -1;
    }
    if (delayMs === 0) {
      return new Promise<number>((resolve) => {
        this.waitingKeyResolve = resolve;
      });
    }
    const clamped = Math.max(1, Math.min(delayMs, 200));
    await new Promise<void>((resolve) => {
      if (clamped <= 16) {
        window.requestAnimationFrame(() => resolve());
      } else {
        window.setTimeout(resolve, clamped);
      }
    });
    if (this.aborted) return 27;
    return this.keyQueue.length > 0 ? this.keyQueue.shift() ?? -1 : -1;
  }

  async setSourceMode(mode: VisionSourceMode, customImageUrl?: string): Promise<void> {
    this.lastError = null;
    if (mode !== 'webcam') {
      this.stopWebcam();
    }
    if (mode === 'custom-image' && customImageUrl) {
      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          this.customImage = img;
          resolve();
        };
        img.onerror = () => reject(new Error('Failed to load custom image.'));
        img.src = customImageUrl;
      });
      this.sourceMode = 'custom-image';
      this.onSourceChange?.('custom-image', null);
      return;
    }

    if (mode === 'webcam') {
      this.sourceMode = 'webcam';
      this.webcamInitPromise = null;
      const ok = await this.ensureWebcam();
      if (!ok) {
        this.sourceMode = 'demo-ball';
        this.onSourceChange?.('demo-ball', this.lastError);
        return;
      }
      this.onSourceChange?.('webcam', null);
      return;
    }

    this.sourceMode = mode;
    this.onSourceChange?.(mode, null);
  }

  private async ensureWebcam(): Promise<boolean> {
    if (this.webcamStream && this.videoEl && this.videoEl.readyState >= 2 && this.videoEl.videoWidth > 0) {
      return true;
    }
    if (this.webcamInitPromise) {
      return this.webcamInitPromise;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.lastError = 'Camera API unavailable in this browser — switched to Demo feed.';
      return false;
    }

    this.webcamInitPromise = (async () => {
      try {
        // Fast check if camera permission is already explicitly denied (avoids blocking frame 1)
        if (navigator.permissions?.query) {
          try {
            const perm = await navigator.permissions.query({ name: 'camera' as PermissionName });
            if (perm.state === 'denied') {
              this.lastError = 'Camera permission denied — running live Demo feed.';
              return false;
            }
          } catch {
            // ignore unsupported PermissionName
          }
        }

        const streamPromise = navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 480 },
            height: { ideal: 360 },
            facingMode: 'user',
          },
          audio: false,
        });

        // Hard 2.2s ceiling so embedded iframes never hang forever waiting for a camera prompt
        const stream = await Promise.race<MediaStream | null>([
          streamPromise,
          new Promise<null>((resolve) => {
            const timer = window.setTimeout(() => resolve(null), 2200);
            this.webcamCancelWait = () => {
              window.clearTimeout(timer);
              resolve(null);
            };
          }),
        ]);
        this.webcamCancelWait = null;

        if (!stream) {
          this.lastError = 'Camera unavailable or timed out — running live Demo feed.';
          // If the delayed stream eventually resolves after timeout, release it cleanly
          void streamPromise
            .then((lateStream) => lateStream.getTracks().forEach((t) => t.stop()))
            .catch(() => {});
          return false;
        }

        if (this.aborted || this.sourceMode !== 'webcam') {
          stream.getTracks().forEach((t) => t.stop());
          return false;
        }

        const video = document.createElement('video');
        video.playsInline = true;
        video.muted = true;
        video.srcObject = stream;

        const ready = await Promise.race<boolean>([
          (async () => {
            await video.play().catch(() => {});
            if (video.readyState >= 2 && video.videoWidth > 0) return true;
            await new Promise<void>((resolve) => {
              const onReady = () => {
                video.removeEventListener('loadeddata', onReady);
                video.removeEventListener('canplay', onReady);
                resolve();
              };
              video.addEventListener('loadeddata', onReady);
              video.addEventListener('canplay', onReady);
            });
            return video.readyState >= 2 && video.videoWidth > 0;
          })(),
          new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 1800)),
        ]);

        if (!ready || this.aborted || this.sourceMode !== 'webcam') {
          stream.getTracks().forEach((t) => t.stop());
          this.lastError = 'Camera stream did not start — running live Demo feed.';
          return false;
        }

        this.webcamStream = stream;
        this.videoEl = video;
        return true;
      } catch {
        this.lastError = 'Camera permission blocked or no webcam found — running live Demo feed.';
        return false;
      }
    })();

    return this.webcamInitPromise;
  }

  private stopWebcam() {
    if (this.webcamCancelWait) {
      this.webcamCancelWait();
      this.webcamCancelWait = null;
    }
    this.webcamInitPromise = null;
    if (this.webcamStream) {
      this.webcamStream.getTracks().forEach((t) => t.stop());
      this.webcamStream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
      this.videoEl = null;
    }
  }

  dispose() {
    this.aborted = true;
    this.stopWebcam();
    if (this.waitingKeyResolve) {
      this.waitingKeyResolve(27);
      this.waitingKeyResolve = null;
    }
  }

  private drawSyntheticBallScene(ctx: CanvasRenderingContext2D, w: number, h: number, tSec: number) {
    // Soft indoor studio wall & shadow
    const wallGrad = ctx.createLinearGradient(0, 0, w, h);
    wallGrad.addColorStop(0, '#d9dcd6');
    wallGrad.addColorStop(0.55, '#c4c8c0');
    wallGrad.addColorStop(1, '#9ca198');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle background poster frame
    ctx.fillStyle = '#1f2b5a';
    ctx.fillRect(w * 0.56, h * 0.24, w * 0.36, h * 0.44);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(w * 0.59, h * 0.28, w * 0.3, h * 0.36);

    // Subtle window highlight on left
    const winGrad = ctx.createLinearGradient(0, 0, w * 0.32, 0);
    winGrad.addColorStop(0, 'rgba(255,255,255,0.75)');
    winGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = winGrad;
    ctx.fillRect(0, 0, w * 0.32, h * 0.85);

    // Smooth figure-8 / diagonal bouncing trajectory for realistic motion deltas
    const bx = w * 0.5 + Math.sin(tSec * 1.45) * (w * 0.28) + Math.cos(tSec * 0.65) * 32;
    const by = h * 0.5 + Math.cos(tSec * 1.15) * (h * 0.24) + Math.sin(tSec * 0.85) * 24;
    const r = 42;

    // Grounded drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(bx + 10, by + r + 14, r * 0.85, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp bright lime-green ball (matches HSV range (29, 86, 6) -> (64, 255, 255))
    const ballGrad = ctx.createRadialGradient(bx - r * 0.32, by - r * 0.32, r * 0.1, bx, by, r);
    ballGrad.addColorStop(0, '#c4f536');
    ballGrad.addColorStop(0.55, '#6fd41c');
    ballGrad.addColorStop(1, '#39960b');
    ctx.fillStyle = ballGrad;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawSyntheticStreetScene(ctx: CanvasRenderingContext2D, w: number, h: number, tSec: number) {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.55);
    sky.addColorStop(0, '#c7dcf2');
    sky.addColorStop(1, '#e8eef5');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Buildings on left & right
    ctx.fillStyle = '#6c737d';
    ctx.fillRect(0, h * 0.08, w * 0.32, h * 0.44);
    ctx.fillStyle = '#8b8378';
    ctx.fillRect(w * 0.66, h * 0.06, w * 0.34, h * 0.46);

    // Horizon road & sidewalk
    ctx.fillStyle = '#4c5157';
    ctx.fillRect(0, h * 0.52, w, h * 0.48);
    ctx.fillStyle = '#d4d4d8';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(w * 0.18 + i * 74, h * 0.72, 42, 10);
    }

    // Traffic light post
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(w * 0.24, h * 0.28, 12, h * 0.24);
    ctx.fillRect(w * 0.23, h * 0.26, 32, 44);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(w * 0.23 + 16, h * 0.26 + 14, 5, 0, Math.PI * 2);
    ctx.fill();

    // Animated car
    const carX = ((tSec * 65) % (w + 180)) - 140;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(carX, h * 0.54, 120, 32);
    ctx.fillStyle = '#334155';
    ctx.fillRect(carX + 18, h * 0.50, 74, 16);
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(carX + 26, h * 0.61, 10, 0, Math.PI * 2);
    ctx.arc(carX + 94, h * 0.61, 10, 0, Math.PI * 2);
    ctx.fill();

    // Pedestrian walking
    const px = w * 0.72 - Math.sin(tSec * 0.7) * 40;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px - 10, h * 0.56, 20, 44);
    ctx.fillStyle = '#e5a97c';
    ctx.beginPath();
    ctx.arc(px, h * 0.54, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  async captureRgbaFrame(): Promise<{ width: number; height: number; data: Uint8Array }> {
    const tSec = (performance.now() - this.startTs) / 1000;
    const w = 480;
    const h = 360;
    const toUint8 = (img: ImageData) =>
      new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength);

    if (this.captureCanvas.width !== w || this.captureCanvas.height !== h) {
      this.captureCanvas.width = w;
      this.captureCanvas.height = h;
    }

    if (this.sourceMode === 'webcam') {
      const ok = await this.ensureWebcam();
      if (ok && this.videoEl && this.videoEl.readyState >= 2) {
        const rawVw = this.videoEl.videoWidth || w;
        const rawVh = this.videoEl.videoHeight || h;
        const scale = rawVw > 480 ? 480 / rawVw : 1;
        const vw = Math.max(160, Math.round(rawVw * scale));
        const vh = Math.max(120, Math.round(rawVh * scale));
        if (vw > 0 && vh > 0) {
          this.captureCanvas.width = vw;
          this.captureCanvas.height = vh;
          // Mirror horizontally like laptop webcams
          this.captureCtx.save();
          this.captureCtx.translate(vw, 0);
          this.captureCtx.scale(-1, 1);
          this.captureCtx.drawImage(this.videoEl, 0, 0, vw, vh);
          this.captureCtx.restore();
          const img = this.captureCtx.getImageData(0, 0, vw, vh);
          return { width: vw, height: vh, data: toUint8(img) };
        }
      } else {
        this.sourceMode = 'demo-ball';
        this.onSourceChange?.('demo-ball', this.lastError);
      }
    }

    if (this.sourceMode === 'custom-image' && this.customImage) {
      const iw = this.customImage.naturalWidth || w;
      const ih = this.customImage.naturalHeight || h;
      const maxW = 640;
      const scale = iw > maxW ? maxW / iw : 1;
      const dw = Math.max(160, Math.round(iw * scale));
      const dh = Math.max(120, Math.round(ih * scale));
      this.captureCanvas.width = dw;
      this.captureCanvas.height = dh;
      this.captureCtx.drawImage(this.customImage, 0, 0, dw, dh);
      const img = this.captureCtx.getImageData(0, 0, dw, dh);
      return { width: dw, height: dh, data: toUint8(img) };
    }

    if (this.sourceMode === 'demo-street') {
      this.drawSyntheticStreetScene(this.captureCtx, w, h, tSec);
    } else {
      this.drawSyntheticBallScene(this.captureCtx, w, h, tSec);
    }

    const img = this.captureCtx.getImageData(0, 0, w, h);
    return {
      width: w,
      height: h,
      data: toUint8(img),
    };
  }
}

export interface ActiveVisionSessionController {
  setSourceMode: (mode: VisionSourceMode, customImageUrl?: string) => Promise<void>;
  getSourceMode: () => VisionSourceMode;
  sendKey: (keyCode: number) => void;
  stop: () => void;
}

let activeVisionController: ActiveVisionSessionController | null = null;

export function getActiveVisionController(): ActiveVisionSessionController | null {
  return activeVisionController;
}

export async function runVisionPythonSession(params: {
  files: WorkspaceFile[];
  entryPath: string;
  initialStdin?: string;
  initialSourceMode?: VisionSourceMode;
  signal?: AbortSignal;
  onEvent: (event: RunStreamEvent) => void;
  visionHooks: VisionRuntimeSessionHooks;
}): Promise<void> {
  const startMs = Date.now();
  const sessionId = `vision-${Math.random().toString(36).slice(2, 10)}`;
  const feed = new VisionFeedEngine(params.initialSourceMode ?? 'webcam');
  feed.setSourceChangeListener(params.visionHooks.onSourceChange);
  // Warm camera in parallel while Pyodide/OpenCV initializes instead of blocking Frame 1 sequentially
  feed.warmWebcam();

  let closed = false;
  const controller: ActiveVisionSessionController = {
    setSourceMode: (mode, customUrl) => feed.setSourceMode(mode, customUrl),
    getSourceMode: () => feed.getMode(),
    sendKey: (code) => feed.pushKey(code),
    stop: () => {
      closed = true;
      feed.dispose();
    },
  };
  activeVisionController = controller;

  const abortListener = () => controller.stop();
  params.signal?.addEventListener('abort', abortListener, { once: true });

  params.onEvent({
    type: 'session',
    sessionId,
    language: 'python',
    compiling: true,
  });

  try {
    const pyodide = await getSharedOpenCvPyodide((msg) => {
      params.visionHooks.onDetectorStatus?.(msg);
      params.onEvent({ type: 'warn', text: `${msg}\n` });
    });
    if (params.signal?.aborted || closed) return;
    params.visionHooks.onDetectorStatus?.('Starting OpenCV script...');

    const rootDir = '/workspace_run';
    for (const f of params.files) {
      const clean = sanitizeVirtualPath(f.path);
      if (!clean) continue;
      const full = `${rootDir}/${clean}`;
      const slashIdx = full.lastIndexOf('/');
      if (slashIdx > 0) {
        pyodide.FS.mkdirTree(full.slice(0, slashIdx));
      }
      if (f.isBinary) {
        if (f.dataUrl) {
          const bytes = decodeDataUrlToBytes(f.dataUrl);
          if (bytes) pyodide.FS.writeFile(full, bytes);
        }
      } else {
        pyodide.FS.writeFile(full, f.content);
      }
    }

    // Provide lightweight `imutils` helper module if workspace doesn't already supply one
    const hasImutils = params.files.some(
      (f) => sanitizeVirtualPath(f.path).toLowerCase() === 'imutils.py',
    );
    if (!hasImutils) {
      pyodide.FS.writeFile(
        `${rootDir}/imutils.py`,
        `import cv2
def resize(image, width=None, height=None, inter=cv2.INTER_AREA):
    dim = None
    (h, w) = image.shape[:2]
    if width is None and height is None:
        return image
    if width is None:
        r = height / float(h)
        dim = (int(w * r), height)
    else:
        r = width / float(w)
        dim = (width, int(h * r))
    return cv2.resize(image, dim, interpolation=inter)

def grab_contours(cnts):
    if len(cnts) == 2:
        return cnts[0]
    elif len(cnts) == 3:
        return cnts[1]
    raise Exception("Contours tuple must have length 2 or 3.")
`,
      );
    }

    const cleanEntry = sanitizeVirtualPath(params.entryPath);
    const entryFull = `${rootDir}/${cleanEntry}`;
    const entryDir = entryFull.slice(0, entryFull.lastIndexOf('/')) || rootDir;

    // Frame FPS tracking per window
    const windowFps = new Map<string, { frames: number; lastTs: number; fps: number }>();

    const extractClampedBytes = (flatRgba: unknown): Uint8ClampedArray => {
      if (flatRgba instanceof Uint8ClampedArray) {
        return new Uint8ClampedArray(flatRgba);
      }
      if (flatRgba instanceof Uint8Array) {
        return new Uint8ClampedArray(flatRgba);
      }
      const proxy = flatRgba as {
        getBuffer?: (kind?: string) => { data: ArrayLike<number>; release: () => void };
        toJs?: () => unknown;
      };
      if (proxy && typeof proxy.getBuffer === 'function') {
        try {
          const buf = proxy.getBuffer('u8clamped');
          try {
            return new Uint8ClampedArray(buf.data);
          } finally {
            buf.release();
          }
        } catch {
          const buf = proxy.getBuffer('u8');
          try {
            return new Uint8ClampedArray(buf.data);
          } finally {
            buf.release();
          }
        }
      }
      if (proxy && typeof proxy.toJs === 'function') {
        const jsVal = proxy.toJs() as ArrayLike<number>;
        return new Uint8ClampedArray(jsVal);
      }
      return new Uint8ClampedArray(Array.from(flatRgba as ArrayLike<number>));
    };

    let firstFrameShown = false;
    const hostBridge = {
      isAborted: () => Boolean(params.signal?.aborted || closed),
      captureFrame: async () => {
        if (params.signal?.aborted || closed) return null;
        return feed.captureRgbaFrame();
      },
      showFrame: (winName: string, width: number, height: number, flatRgba: unknown) => {
        if (params.signal?.aborted || closed) return;
        if (!firstFrameShown) {
          firstFrameShown = true;
          params.visionHooks.onDetectorStatus?.(null);
        }
        const view = extractClampedBytes(flatRgba);
        const now = performance.now();
        const stats = windowFps.get(winName) || { frames: 0, lastTs: now, fps: 0 };
        stats.frames += 1;
        const elapsed = now - stats.lastTs;
        if (elapsed >= 500) {
          stats.fps = Math.round((stats.frames * 1000) / elapsed);
          stats.frames = 0;
          stats.lastTs = now;
        }
        windowFps.set(winName, stats);
        params.visionHooks.onFrame({
          windowName: winName || 'Frame',
          width,
          height,
          rgba: view,
          fps: stats.fps,
        });
      },
      destroyWindow: (winName: string | null) => {
        params.visionHooks.onDestroyWindow(winName);
      },
      waitKey: async (delayMs: number) => {
        return feed.waitKey(delayMs);
      },
      detectObjects: async (
        width: number,
        height: number,
        flatRgba: unknown,
        threshold: number,
      ): Promise<string> => {
        if (params.signal?.aborted || closed) return '[]';
        const detector = await getCocoSsdDetector((msg) => {
          params.visionHooks.onDetectorStatus?.(msg);
          params.onEvent({ type: 'warn', text: `${msg}\n` });
        });
        params.visionHooks.onDetectorStatus?.(null);

        const view = extractClampedBytes(flatRgba);

        const off = document.createElement('canvas');
        off.width = width;
        off.height = height;
        const offCtx = off.getContext('2d');
        if (!offCtx) return '[]';
        const imgData = new ImageData(new Uint8ClampedArray(view), width, height);
        offCtx.putImageData(imgData, 0, 0);

        const preds = await detector.detect(off, 25, threshold);
        const mapped: VisionDetectionItem[] = preds.map((p) => ({
          label: p.class,
          score: Math.round(p.score * 1000) / 1000,
          box: [
            Math.round(p.bbox[0]),
            Math.round(p.bbox[1]),
            Math.round(p.bbox[2]),
            Math.round(p.bbox[3]),
          ],
        }));
        return JSON.stringify(mapped);
      },
    };

    pyodide.setStdout({
      batched: (text: string) => {
        params.onEvent({ type: 'stdout', text: `${text}\n` });
      },
    });
    pyodide.setStderr({
      batched: (text: string) => {
        params.onEvent({ type: 'stderr', text: `${text}\n` });
      },
    });

    params.onEvent({ type: 'status', phase: 'running' });

    pyodide.globals.set('__vision_host', hostBridge);
    pyodide.globals.set('__dl_stdin_text', params.initialStdin || '');
    pyodide.globals.set('__dl_entry_path', entryFull);
    pyodide.globals.set('__dl_entry_dir', entryDir);
    pyodide.globals.set('__dl_root_dir', rootDir);

    await pyodide.runPythonAsync(`
import ast, asyncio, inspect, io, json, os, sys, time
import cv2
import numpy as np

sys.stdin = io.StringIO(__dl_stdin_text)
for _p in (__dl_entry_dir, __dl_root_dir):
    if _p not in sys.path:
        sys.path.insert(0, _p)
os.chdir(__dl_entry_dir)

def _rgba_to_bgr(rgba_buf, w, h):
    arr = np.asarray(rgba_buf, dtype=np.uint8).reshape((h, w, 4))
    return cv2.cvtColor(arr, cv2.COLOR_RGBA2BGR)

def _mat_to_rgba(mat):
    arr = np.asarray(mat)
    if arr.dtype != np.uint8:
        arr = np.clip(arr, 0, 255).astype(np.uint8)
    if arr.ndim == 2:
        rgba = cv2.cvtColor(arr, cv2.COLOR_GRAY2RGBA)
    elif arr.ndim == 3 and arr.shape[2] == 3:
        rgba = cv2.cvtColor(arr, cv2.COLOR_BGR2RGBA)
    elif arr.ndim == 3 and arr.shape[2] == 4:
        rgba = cv2.cvtColor(arr, cv2.COLOR_BGRA2RGBA)
    else:
        raise ValueError(f"Unsupported image shape for cv2.imshow: {arr.shape}")
    h, w = rgba.shape[:2]
    return w, h, np.ascontiguousarray(rgba).ravel()

class _WebVideoCapture:
    def __init__(self, source=0, *args, **kwargs):
        self.source = source
        self._opened = True

    def isOpened(self):
        return self._opened and not __vision_host.isAborted()

    async def read(self):
        if not self.isOpened():
            return False, None
        frame_obj = await __vision_host.captureFrame()
        if frame_obj is None:
            return False, None
        w = int(frame_obj.width)
        h = int(frame_obj.height)
        js_data = frame_obj.data
        if hasattr(js_data, "to_bytes"):
            raw = np.frombuffer(js_data.to_bytes(), dtype=np.uint8)
        elif hasattr(js_data, "to_memoryview"):
            raw = np.frombuffer(js_data.to_memoryview(), dtype=np.uint8)
        else:
            raw = np.asarray(js_data.to_py(), dtype=np.uint8)
        bgr = _rgba_to_bgr(raw, w, h)
        return True, bgr

    def grab(self):
        return self.isOpened()

    def set(self, prop_id, value):
        return True

    def get(self, prop_id):
        if prop_id == 3:
            return 480.0
        if prop_id == 4:
            return 360.0
        if prop_id == 5:
            return 30.0
        return 0.0

    def release(self):
        self._opened = False

def _web_imshow(winname, mat):
    if __vision_host.isAborted() or mat is None:
        return
    w, h, flat = _mat_to_rgba(mat)
    __vision_host.showFrame(str(winname or "Frame"), int(w), int(h), flat)

async def _web_waitKey(delay=0):
    if __vision_host.isAborted():
        return 27
    return int(await __vision_host.waitKey(int(delay)))

def _web_destroyAllWindows():
    __vision_host.destroyWindow(None)

def _web_destroyWindow(winname):
    __vision_host.destroyWindow(str(winname))

def _web_namedWindow(winname, flags=0):
    pass

_LABEL_PALETTE = [
    (255, 0, 255),   # magenta (person)
    (255, 255, 0),   # yellow/cyan
    (0, 255, 0),     # neon green
    (255, 190, 0),   # amber-blue
    (0, 165, 255),   # orange
    (255, 80, 120),
    (80, 220, 255),
]

async def _web_detect_objects(frame, threshold=0.45):
    if __vision_host.isAborted() or frame is None:
        return []
    w, h, flat = _mat_to_rgba(frame)
    raw_json = await __vision_host.detectObjects(int(w), int(h), flat, float(threshold))
    return json.loads(raw_json)

async def _web_draw_detections(frame, detections=None, threshold=0.45):
    if detections is None:
        detections = await _web_detect_objects(frame, threshold=threshold)
    out = frame.copy()
    for det in detections:
        x, y, bw, bh = [int(v) for v in det.get("box", [0, 0, 0, 0])]
        label = str(det.get("label", "object"))
        idx = sum(ord(c) for c in label) % len(_LABEL_PALETTE)
        color = _LABEL_PALETTE[idx]
        cv2.rectangle(out, (x, y), (x + bw, y + bh), color, 2)
        text = f"{label}"
        (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 2)
        ty = max(th + 6, y)
        cv2.rectangle(out, (x, ty - th - 6), (x + tw + 8, ty), color, -1)
        lum = color[0] * 0.114 + color[1] * 0.587 + color[2] * 0.299
        txt_color = (15, 15, 18) if lum > 155 else (255, 255, 255)
        cv2.putText(out, text, (x + 4, ty - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.52, txt_color, 1, cv2.LINE_AA)
    return out

cv2.VideoCapture = _WebVideoCapture
cv2.imshow = _web_imshow
cv2.waitKey = _web_waitKey
cv2.destroyAllWindows = _web_destroyAllWindows
cv2.destroyWindow = _web_destroyWindow
cv2.namedWindow = _web_namedWindow
cv2.detect_objects = _web_detect_objects
cv2.draw_detections = _web_draw_detections

_orig_sleep = time.sleep
async def _web_sleep(sec):
    await asyncio.sleep(max(0.0, float(sec)))
time.sleep = _web_sleep

async def __cv_maybe_await(val):
    if inspect.isawaitable(val):
        return await val
    return val

async def __cv_tick():
    if __vision_host.isAborted():
        raise KeyboardInterrupt("Stopped by user")
    await asyncio.sleep(0)

_ASYNC_ATTR_CALLS = {"read", "waitKey", "sleep", "detect_objects", "draw_detections"}
_ASYNC_NAME_CALLS = {"waitKey", "sleep", "detect_objects", "draw_detections"}

def _node_contains_async_call(node, async_fn_names):
    for child in ast.walk(node):
        if isinstance(child, ast.Call):
            fn = child.func
            if isinstance(fn, ast.Attribute) and fn.attr in _ASYNC_ATTR_CALLS:
                return True
            if isinstance(fn, ast.Name) and (fn.id in _ASYNC_NAME_CALLS or fn.id in async_fn_names):
                return True
        if isinstance(child, ast.While):
            return True
    return False

with open(__dl_entry_path, "r", encoding="utf-8") as _f:
    _user_source = _f.read()

_tree = ast.parse(_user_source, filename=__dl_entry_path, mode="exec")

_async_fn_names = set()
for _pass in range(4):
    for _n in ast.walk(_tree):
        if isinstance(_n, ast.FunctionDef) and not (_n.name.startswith("__") and _n.name.endswith("__")):
            if _node_contains_async_call(_n, _async_fn_names):
                _async_fn_names.add(_n.name)

class _VisionAsyncRewriter(ast.NodeTransformer):
    def __init__(self, async_fn_names):
        self.async_fn_names = async_fn_names
        self._in_async_scope = True

    def visit_Lambda(self, node):
        return node

    def visit_FunctionDef(self, node):
        if node.name in self.async_fn_names:
            prev = self._in_async_scope
            self._in_async_scope = True
            self.generic_visit(node)
            self._in_async_scope = prev
            async_fn = ast.AsyncFunctionDef(
                name=node.name,
                args=node.args,
                body=node.body,
                decorator_list=node.decorator_list,
                returns=node.returns,
                type_comment=node.type_comment,
            )
            return ast.copy_location(async_fn, node)
        prev = self._in_async_scope
        self._in_async_scope = False
        self.generic_visit(node)
        self._in_async_scope = prev
        return node

    def visit_AsyncFunctionDef(self, node):
        prev = self._in_async_scope
        self._in_async_scope = True
        self.generic_visit(node)
        self._in_async_scope = prev
        return node

    def visit_While(self, node):
        self.generic_visit(node)
        if self._in_async_scope:
            tick_stmt = ast.Expr(
                value=ast.Await(
                    value=ast.Call(
                        func=ast.Name(id="__cv_tick", ctx=ast.Load()),
                        args=[],
                        keywords=[],
                    )
                )
            )
            node.body.append(tick_stmt)
        return node

    def visit_Call(self, node):
        self.generic_visit(node)
        if not self._in_async_scope:
            return node
        fn = node.func
        should_wrap = False
        if isinstance(fn, ast.Attribute) and (fn.attr in _ASYNC_ATTR_CALLS or fn.attr in self.async_fn_names):
            should_wrap = True
        elif isinstance(fn, ast.Name) and (fn.id in _ASYNC_NAME_CALLS or fn.id in self.async_fn_names):
            should_wrap = True
        if not should_wrap:
            return node
        wrapped = ast.Await(
            value=ast.Call(
                func=ast.Name(id="__cv_maybe_await", ctx=ast.Load()),
                args=[node],
                keywords=[],
            )
        )
        return ast.copy_location(wrapped, node)

_tree = _VisionAsyncRewriter(_async_fn_names).visit(_tree)
ast.fix_missing_locations(_tree)
_code = compile(_tree, __dl_entry_path, "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)
_ns = {
    "__name__": "__main__",
    "__file__": __dl_entry_path,
    "__cv_maybe_await": __cv_maybe_await,
    "__cv_tick": __cv_tick,
}
_coro = eval(_code, _ns, _ns)
if inspect.isawaitable(_coro):
    try:
        await _coro
    except KeyboardInterrupt:
        pass
`);

    params.visionHooks.onDetectorStatus?.(null);
    params.onEvent({
      type: 'exit',
      ok: true,
      exitCode: 0,
      durationMs: Date.now() - startMs,
    });
  } catch (err) {
    params.visionHooks.onDetectorStatus?.(null);
    if (!params.signal?.aborted && !closed) {
      const msg = err instanceof Error ? err.message : String(err);
      params.onEvent({ type: 'stderr', text: `${msg}\n` });
      params.onEvent({
        type: 'exit',
        ok: false,
        exitCode: 1,
        durationMs: Date.now() - startMs,
      });
    } else {
      params.onEvent({
        type: 'exit',
        ok: true,
        exitCode: 0,
        durationMs: Date.now() - startMs,
      });
    }
  } finally {
    params.visionHooks.onDetectorStatus?.(null);
    params.signal?.removeEventListener('abort', abortListener);
    feed.dispose();
    if (activeVisionController === controller) {
      activeVisionController = null;
    }
  }
}
