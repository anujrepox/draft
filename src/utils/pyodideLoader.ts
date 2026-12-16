export interface SharedPyodideInstance {
  FS: {
    mkdirTree: (path: string) => void;
    writeFile: (path: string, data: string | Uint8Array) => void;
  };
  globals: {
    get: (name: string) => unknown;
    set: (name: string, value: unknown) => void;
  };
  loadPackage: (packages: string | string[]) => Promise<void>;
  setStdout: (options: { batched?: (text: string) => void }) => void;
  setStderr: (options: { batched?: (text: string) => void }) => void;
  runPythonAsync: (code: string) => Promise<unknown>;
}

interface PyodideWindow extends Window {
  loadPyodide?: (options: { indexURL: string }) => Promise<SharedPyodideInstance>;
}

const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/';
const PYODIDE_SCRIPT_URL = `${PYODIDE_INDEX_URL}pyodide.js`;

let pyodideInstancePromise: Promise<SharedPyodideInstance> | null = null;
let pyodideInstanceReady = false;
let openCvPackagesPromise: Promise<void> | null = null;
let openCvPackagesReady = false;

export function loadExternalBrowserScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = Array.from(document.querySelectorAll('script')).find((s) => s.src === src);
    if (existing) {
      if (existing.dataset.loaded === '1') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      script.dataset.loaded = '1';
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

export async function getSharedPyodide(
  onStatus?: (msg: string) => void,
): Promise<SharedPyodideInstance> {
  if (!pyodideInstanceReady) {
    onStatus?.('Loading Python runtime (WebAssembly)...');
  }
  if (!pyodideInstancePromise) {
    pyodideInstancePromise = (async () => {
      const win = window as unknown as PyodideWindow;
      if (!win.loadPyodide) {
        await loadExternalBrowserScript(PYODIDE_SCRIPT_URL);
      }
      if (!win.loadPyodide) {
        throw new Error('Python WebAssembly runtime unavailable in this browser.');
      }
      const instance = await win.loadPyodide({
        indexURL: PYODIDE_INDEX_URL,
      });
      pyodideInstanceReady = true;
      return instance;
    })().catch((err) => {
      pyodideInstancePromise = null;
      pyodideInstanceReady = false;
      throw err;
    });
  }
  return pyodideInstancePromise;
}

export async function getSharedOpenCvPyodide(
  onStatus?: (msg: string) => void,
): Promise<SharedPyodideInstance> {
  const pyodide = await getSharedPyodide(onStatus);
  if (!openCvPackagesReady) {
    if (!openCvPackagesPromise) {
      onStatus?.('Loading OpenCV & NumPy (cached for instant next runs)...');
      openCvPackagesPromise = pyodide
        .loadPackage(['numpy', 'opencv-python'])
        .then(() => {
          openCvPackagesReady = true;
        })
        .catch((err) => {
          openCvPackagesPromise = null;
          throw err;
        });
    } else {
      onStatus?.('Finishing OpenCV & NumPy initialization...');
    }
    await openCvPackagesPromise;
  }
  return pyodide;
}

export function isOpenCvRuntimeReady(): boolean {
  return openCvPackagesReady;
}
