import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import { WorkspaceFile } from '../types';
import { pathToFileDocId } from './workspaceCollab';

export interface CloudSavedWorkspaceProjectMeta {
  id: string;
  siteTitle: string;
  description?: string;
  folders: string[];
  sourceOrigin: string;
  customDomain: string;
  activeFilePath: string | null;
  fileCount: number;
  updatedAtMs: number;
}

function clampStr(val: string, max: number): string {
  return val.length > max ? val.slice(0, max) : val;
}

function normalizeSavedFolders(folders: string[]): string[] {
  return folders
    .map((f) => clampStr(f.trim(), 200))
    .filter((f) => f.length > 0)
    .slice(0, 100);
}

export function subscribeToUserSavedProjects(
  userId: string,
  onUpdate: (projects: CloudSavedWorkspaceProjectMeta[]) => void,
): () => void {
  const path = `users/${userId}/savedProjects`;
  const q = query(
    collection(db, 'users', userId, 'savedProjects'),
    where('ownerId', '==', userId),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CloudSavedWorkspaceProjectMeta[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          siteTitle: data.siteTitle || 'Untitled Site',
          description: data.description || undefined,
          folders: Array.isArray(data.folders) ? data.folders : [],
          sourceOrigin: data.sourceOrigin || 'Saved project',
          customDomain: data.customDomain || '',
          activeFilePath: data.activeFilePath || null,
          fileCount: typeof data.fileCount === 'number' ? data.fileCount : 0,
          updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function loadUserSavedProjectFilesFromCloud(params: {
  userId: string;
  projectId: string;
}): Promise<WorkspaceFile[]> {
  const { userId, projectId } = params;
  const path = `users/${userId}/savedProjects/${projectId}/files`;
  try {
    const q = query(
      collection(db, 'users', userId, 'savedProjects', projectId, 'files'),
      where('ownerId', '==', userId),
      where('projectId', '==', projectId),
    );
    const snap = await getDocs(q);
    const files: WorkspaceFile[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        path: data.path || d.id,
        content: data.content || '',
        isBinary: Boolean(data.isBinary),
        mimeType: data.mimeType || undefined,
        dataUrl: data.dataUrl || undefined,
      };
    });
    return files.sort((a, b) => a.path.localeCompare(b.path));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveUserWorkspaceProjectToCloud(params: {
  user: User;
  projectId: string;
  siteTitle: string;
  description?: string;
  folders: string[];
  files: WorkspaceFile[];
  sourceOrigin: string;
  customDomain: string;
  activeFilePath: string | null;
}): Promise<{ skippedBinaryCount: number }> {
  const {
    user,
    projectId,
    siteTitle,
    description,
    folders,
    files,
    sourceOrigin,
    customDomain,
    activeFilePath,
  } = params;

  const cleanTitle = clampStr(siteTitle.trim() || 'Untitled Site', 100);
  const cleanDescription = clampStr((description || '').trim(), 500);
  const cleanFolders = normalizeSavedFolders(folders);
  const cleanOrigin = clampStr(sourceOrigin.trim() || 'Saved project', 80);
  const cleanDomain = clampStr(customDomain.trim(), 160);
  const cleanActiveFile = clampStr((activeFilePath || '').trim(), 240);

  let skippedBinaryCount = 0;
  const syncableFiles: WorkspaceFile[] = [];
  for (const file of files) {
    if (syncableFiles.length >= 500) break;
    const cleanPath = clampStr(file.path.trim(), 240);
    if (!cleanPath) continue;
    if (file.isBinary && (file.dataUrl || '').length > 400000) {
      skippedBinaryCount += 1;
      continue;
    }
    syncableFiles.push({
      path: cleanPath,
      content: file.isBinary ? '' : clampStr(file.content || '', 800000),
      isBinary: Boolean(file.isBinary),
      mimeType: clampStr(file.mimeType || '', 100),
      dataUrl: clampStr(file.dataUrl || '', 400000),
    });
  }

  const projectRef = doc(db, 'users', user.uid, 'savedProjects', projectId);
  const projectPath = `users/${user.uid}/savedProjects/${projectId}`;

  let projectExists = false;
  try {
    const existingSnap = await getDoc(projectRef);
    projectExists = existingSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, projectPath);
  }

  const existingFilesMap = new Map<string, string>();
  if (projectExists) {
    try {
      const filesSnap = await getDocs(
        query(
          collection(db, 'users', user.uid, 'savedProjects', projectId, 'files'),
          where('ownerId', '==', user.uid),
          where('projectId', '==', projectId),
        ),
      );
      for (const d of filesSnap.docs) {
        const data = d.data();
        existingFilesMap.set(d.id, typeof data.path === 'string' ? data.path : '');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `${projectPath}/files`);
    }
  }

  const nextFileIds = new Set<string>();
  type FileWriteOp = {
    kind: 'create' | 'update' | 'delete';
    fileId: string;
    file?: WorkspaceFile;
  };
  const ops: FileWriteOp[] = [];

  for (const file of syncableFiles) {
    const fileId = pathToFileDocId(file.path);
    nextFileIds.add(fileId);
    const existingPath = existingFilesMap.get(fileId);
    if (existingPath !== undefined && existingPath === file.path) {
      ops.push({ kind: 'update', fileId, file });
    } else {
      ops.push({ kind: 'create', fileId, file });
    }
  }

  for (const existingId of existingFilesMap.keys()) {
    if (!nextFileIds.has(existingId)) {
      ops.push({ kind: 'delete', fileId: existingId });
    }
  }

  const metadataFields = {
    siteTitle: cleanTitle,
    description: cleanDescription,
    folders: cleanFolders,
    sourceOrigin: cleanOrigin,
    customDomain: cleanDomain,
    activeFilePath: cleanActiveFile,
    fileCount: syncableFiles.length,
    updatedAt: serverTimestamp(),
  };

  // First batch always includes the project doc write so file creates pass existsAfter/getAfter
  const FIRST_CHUNK = 350;
  const firstOps = ops.slice(0, FIRST_CHUNK);
  try {
    const batch = writeBatch(db);
    if (projectExists) {
      batch.update(projectRef, metadataFields);
    } else {
      batch.set(projectRef, {
        ownerId: user.uid,
        ...metadataFields,
        createdAt: serverTimestamp(),
      });
    }
    for (const op of firstOps) {
      const fRef = doc(db, 'users', user.uid, 'savedProjects', projectId, 'files', op.fileId);
      if (op.kind === 'delete') {
        batch.delete(fRef);
      } else if (op.kind === 'update' && op.file) {
        batch.update(fRef, {
          content: op.file.content,
          isBinary: Boolean(op.file.isBinary),
          mimeType: op.file.mimeType || '',
          dataUrl: op.file.dataUrl || '',
          updatedAt: serverTimestamp(),
        });
      } else if (op.file) {
        batch.set(fRef, {
          projectId,
          ownerId: user.uid,
          path: op.file.path,
          content: op.file.content,
          isBinary: Boolean(op.file.isBinary),
          mimeType: op.file.mimeType || '',
          dataUrl: op.file.dataUrl || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, projectPath);
  }

  for (let i = FIRST_CHUNK; i < ops.length; i += 350) {
    const chunk = ops.slice(i, i + 350);
    try {
      const batch = writeBatch(db);
      for (const op of chunk) {
        const fRef = doc(db, 'users', user.uid, 'savedProjects', projectId, 'files', op.fileId);
        if (op.kind === 'delete') {
          batch.delete(fRef);
        } else if (op.kind === 'update' && op.file) {
          batch.update(fRef, {
            content: op.file.content,
            isBinary: Boolean(op.file.isBinary),
            mimeType: op.file.mimeType || '',
            dataUrl: op.file.dataUrl || '',
            updatedAt: serverTimestamp(),
          });
        } else if (op.file) {
          batch.set(fRef, {
            projectId,
            ownerId: user.uid,
            path: op.file.path,
            content: op.file.content,
            isBinary: Boolean(op.file.isBinary),
            mimeType: op.file.mimeType || '',
            dataUrl: op.file.dataUrl || '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${projectPath}/files`);
    }
  }

  return { skippedBinaryCount };
}

export async function deleteUserSavedProjectFromCloud(params: {
  userId: string;
  projectId: string;
}): Promise<void> {
  const { userId, projectId } = params;
  const projectRef = doc(db, 'users', userId, 'savedProjects', projectId);
  const projectPath = `users/${userId}/savedProjects/${projectId}`;

  try {
    const filesSnap = await getDocs(
      query(
        collection(db, 'users', userId, 'savedProjects', projectId, 'files'),
        where('ownerId', '==', userId),
        where('projectId', '==', projectId),
      ),
    );
    const docs = filesSnap.docs;
    for (let i = 0; i < docs.length; i += 350) {
      const chunk = docs.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.delete(d.ref);
      }
      if (i + 350 >= docs.length) {
        batch.delete(projectRef);
      }
      await batch.commit();
    }
    if (docs.length === 0) {
      const batch = writeBatch(db);
      batch.delete(projectRef);
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, projectPath);
  }
}
