import { WorkspaceFile } from '../types';

export interface WorkspaceDraftPayload {
  activeProjectId: string | null;
  siteTitle: string;
  description: string;
  files: WorkspaceFile[];
  folders: string[];
  sourceOrigin: string;
  activeFilePath: string | null;
  customDomain: string;
  updatedAtMs: number;
}

const IDB_NAME = 'lostatom_workspace_db';
const IDB_VERSION = 1;
const IDB_STORE = 'drafts';
const CURRENT_DRAFT_KEY = 'current_draft';

function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
  });
}

export async function saveWorkspaceDraftIdb(payload: WorkspaceDraftPayload): Promise<void> {
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(payload, CURRENT_DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save workspace draft.'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted.'));
    });
    db.close();
  } catch {
    // Graceful degradation when IndexedDB is restricted (e.g. strict private mode)
  }
}

export async function loadWorkspaceDraftIdb(): Promise<WorkspaceDraftPayload | null> {
  try {
    const db = await openWorkspaceDb();
    const record = await new Promise<WorkspaceDraftPayload | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(CURRENT_DRAFT_KEY);
      req.onsuccess = () => {
        const val = req.result as WorkspaceDraftPayload | undefined;
        if (!val || (!Array.isArray(val.files) && !Array.isArray(val.folders))) {
          resolve(null);
          return;
        }
        resolve(val);
      };
      req.onerror = () => reject(req.error || new Error('Failed to read workspace draft.'));
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function clearWorkspaceDraftIdb(): Promise<void> {
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.delete(CURRENT_DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to clear workspace draft.'));
    });
    db.close();
  } catch {
    // ignore
  }
}
