import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  SharedWorkspaceDoc,
  WorkspaceAccessMode,
  WorkspaceChatMessage,
  WorkspaceCollabRef,
  WorkspaceFile,
  WorkspaceJoinRequestRecord,
  WorkspaceJoinRequestStatus,
  WorkspaceMemberRecord,
  WorkspaceMemberRole,
  WorkspaceNote,
  WorkspacePresenceRecord,
} from '../types';
import { slugify } from './zipDownload';

const COLLAB_COLORS = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#0891b2',
  '#ea580c',
];

function clampStr(val: string, max: number): string {
  return val.length > max ? val.slice(0, max) : val;
}

export function sanitizeCollabDisplayName(user: User): string {
  const raw =
    user.displayName?.trim() ||
    user.email?.split('@')[0]?.trim() ||
    'Collaborator';
  return clampStr(raw || 'Collaborator', 80);
}

export function pickCollaboratorColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return COLLAB_COLORS[hash % COLLAB_COLORS.length];
}

export function isValidFirestoreId(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

/**
 * Deterministic URL-safe Firestore document ID derived from a workspace file path.
 * Ensures two collaborators creating or updating the same path hit the same doc ID.
 */
export function pathToFileDocId(filePath: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < filePath.length; i++) {
    const c = filePath.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex = `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
  const safeBase = filePath
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `f_${safeBase || 'file'}_${hex}`;
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export function formatCollabCodeDisplay(code: string): string {
  const clean = code.trim().replace(/[\s-]+/g, '').toUpperCase();
  if (clean.length === 6) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  if (clean.length === 8) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return clean;
}

export function normalizeCollabCodeInput(rawInput: string): string | null {
  const clean = rawInput.trim().replace(/[\s-]+/g, '').toUpperCase();
  if (clean.length < 6 || clean.length > 16 || !/^[A-Z0-9]+$/.test(clean)) {
    return null;
  }
  return clean;
}

export function generateWorkspaceId(title: string): string {
  const safeSlug = slugify(title || 'workspace')
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 32) || 'workspace';
  const rand = generateInviteCode().slice(0, 6).toLowerCase();
  return `ws_${safeSlug}_${rand}`;
}

export function parseCollabHashParams(hash: string): {
  workspaceId: string | null;
  inviteCode: string | null;
} {
  const queryIdx = hash.indexOf('?');
  if (queryIdx === -1) return { workspaceId: null, inviteCode: null };
  const params = new URLSearchParams(hash.slice(queryIdx + 1));
  const rawWs = params.get('collab')?.trim() || '';
  const rawCode = params.get('code')?.trim() || '';
  return {
    workspaceId: isValidFirestoreId(rawWs) ? rawWs : null,
    inviteCode:
      rawCode.length >= 6 && rawCode.length <= 32 && /^[a-zA-Z0-9_-]+$/.test(rawCode)
        ? rawCode
        : null,
  };
}

export function parseCollabInviteInput(rawInput: string): {
  workspaceId: string | null;
  inviteCode: string | null;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) return { workspaceId: null, inviteCode: null };

  // Support full URL with #/workspace?collab=...&code=...
  if (trimmed.includes('collab=')) {
    const hashIdx = trimmed.indexOf('#');
    const target = hashIdx !== -1 ? trimmed.slice(hashIdx) : trimmed;
    const parsed = parseCollabHashParams(target);
    if (parsed.workspaceId) return parsed;
  }

  // Support shorthand ws_xxx:INVITECODE
  if (trimmed.includes(':')) {
    const [wsPart, codePart] = trimmed.split(':').map((s) => s.trim());
    return {
      workspaceId: isValidFirestoreId(wsPart) ? wsPart : null,
      inviteCode:
        codePart && codePart.length >= 6 && codePart.length <= 32 && /^[a-zA-Z0-9_-]+$/.test(codePart)
          ? codePart
          : null,
    };
  }

  return {
    workspaceId: isValidFirestoreId(trimmed) ? trimmed : null,
    inviteCode: null,
  };
}

export function buildCollabShareUrl(workspaceId: string, inviteCode: string): string {
  const base =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  return `${base}#/workspace?collab=${encodeURIComponent(workspaceId)}&code=${encodeURIComponent(inviteCode)}`;
}

function normalizeWorkspaceSlug(title: string): string {
  const s = slugify(title || 'untitled-site').replace(/[^a-z0-9-]/g, '');
  return clampStr(s || 'untitled-site', 100);
}

function normalizeFoldersList(folders: string[]): string[] {
  return folders
    .map((f) => clampStr(f.trim(), 200))
    .filter((f) => f.length > 0)
    .slice(0, 100);
}

export async function createSharedWorkspace(params: {
  user: User;
  title: string;
  folders: string[];
  files: WorkspaceFile[];
  customDomain: string;
  defaultAccess: WorkspaceAccessMode;
}): Promise<{
  workspaceId: string;
  inviteCode: string;
  skippedBinaryCount: number;
  workspaceDoc: SharedWorkspaceDoc;
  ownerMember: WorkspaceMemberRecord;
}> {
  const { user, title, folders, files, customDomain, defaultAccess } = params;
  const cleanTitle = clampStr(title.trim() || 'Untitled Site', 100);
  const cleanSlug = normalizeWorkspaceSlug(cleanTitle);
  const workspaceId = generateWorkspaceId(cleanTitle);
  const inviteCode = generateInviteCode();
  const displayName = sanitizeCollabDisplayName(user);
  const cleanFolders = normalizeFoldersList(folders);
  const cleanDomain = clampStr(customDomain.trim(), 160);

  try {
    const metaBatch = writeBatch(db);
    metaBatch.set(doc(db, 'workspaces', workspaceId), {
      title: cleanTitle,
      slug: cleanSlug,
      ownerId: user.uid,
      ownerName: displayName,
      folders: cleanFolders,
      customDomain: cleanDomain,
      defaultAccess,
      inviteCode,
      lastEditedBy: displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    metaBatch.set(doc(db, 'collabCodes', inviteCode), {
      code: inviteCode,
      workspaceId,
      workspaceTitle: cleanTitle,
      ownerId: user.uid,
      ownerName: displayName,
      createdAt: serverTimestamp(),
    });
    metaBatch.set(doc(db, 'workspaces', workspaceId, 'members', user.uid), {
      workspaceId,
      userId: user.uid,
      displayName,
      role: 'owner',
      inviteCodeProvided: inviteCode,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    metaBatch.set(doc(db, 'users', user.uid, 'collabRefs', workspaceId), {
      workspaceId,
      title: cleanTitle,
      role: 'owner',
      ownerName: displayName,
      updatedAt: serverTimestamp(),
    });
    await metaBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}`);
  }

  let skippedBinaryCount = 0;
  const syncableFiles: WorkspaceFile[] = [];
  for (const file of files) {
    const cleanPath = clampStr(file.path.trim(), 240);
    if (!cleanPath) continue;
    if (file.isBinary) {
      if ((file.dataUrl || '').length > 400000) {
        skippedBinaryCount += 1;
        continue;
      }
    }
    syncableFiles.push({
      ...file,
      path: cleanPath,
      content: clampStr(file.content || '', 800000),
      mimeType: clampStr(file.mimeType || '', 100),
      dataUrl: clampStr(file.dataUrl || '', 400000),
    });
  }

  const CHUNK_SIZE = 100;
  for (let i = 0; i < syncableFiles.length; i += CHUNK_SIZE) {
    const chunk = syncableFiles.slice(i, i + CHUNK_SIZE);
    try {
      const fileBatch = writeBatch(db);
      for (const file of chunk) {
        const fileId = pathToFileDocId(file.path);
        fileBatch.set(doc(db, 'workspaces', workspaceId, 'files', fileId), {
          workspaceId,
          path: file.path,
          content: file.isBinary ? '' : file.content,
          isBinary: Boolean(file.isBinary),
          mimeType: file.mimeType || '',
          dataUrl: file.dataUrl || '',
          updatedByUid: user.uid,
          updatedByName: displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await fileBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}/files`);
    }
  }

  const nowMs = Date.now();
  return {
    workspaceId,
    inviteCode,
    skippedBinaryCount,
    workspaceDoc: {
      id: workspaceId,
      title: cleanTitle,
      slug: cleanSlug,
      ownerId: user.uid,
      ownerName: displayName,
      folders: cleanFolders,
      customDomain: cleanDomain,
      defaultAccess,
      inviteCode,
      lastEditedBy: displayName,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
    ownerMember: {
      id: user.uid,
      workspaceId,
      userId: user.uid,
      displayName,
      role: 'owner',
      joinedAtMs: nowMs,
      updatedAtMs: nowMs,
    },
  };
}

export async function joinSharedWorkspace(params: {
  user: User;
  workspaceId: string;
  inviteCode?: string | null;
}): Promise<{
  workspaceId: string;
  role: WorkspaceMemberRole;
  title: string;
}> {
  const { user, workspaceId, inviteCode } = params;
  if (!isValidFirestoreId(workspaceId)) {
    throw new Error('Invalid workspace room ID.');
  }

  const displayName = sanitizeCollabDisplayName(user);
  const memberRef = doc(db, 'workspaces', workspaceId, 'members', user.uid);
  const wsRef = doc(db, 'workspaces', workspaceId);
  const refDoc = doc(db, 'users', user.uid, 'collabRefs', workspaceId);

  // 1. Fetch membership doc, workspace metadata, and existing bookmark concurrently
  let existingMemberSnap: Awaited<ReturnType<typeof getDoc>> | null = null;
  let existingWsSnap: Awaited<ReturnType<typeof getDoc>> | null = null;
  let existingRefSnap: Awaited<ReturnType<typeof getDoc>> | null = null;

  const [memberRes, wsRes, refRes] = await Promise.allSettled([
    getDoc(memberRef),
    getDoc(wsRef),
    getDoc(refDoc),
  ]);

  if (memberRes.status === 'fulfilled') {
    existingMemberSnap = memberRes.value;
  } else {
    handleFirestoreError(
      memberRes.reason,
      OperationType.GET,
      `workspaces/${workspaceId}/members/${user.uid}`,
    );
  }
  if (wsRes.status === 'fulfilled') {
    existingWsSnap = wsRes.value;
  }
  if (refRes.status === 'fulfilled') {
    existingRefSnap = refRes.value;
  }

  const syncBookmarkIfNeeded = async (
    title: string,
    role: WorkspaceMemberRole,
    ownerName: string,
  ) => {
    const cleanTitle = clampStr(title || 'Shared Workspace', 100);
    const cleanOwner = clampStr(ownerName || 'Owner', 80);
    const prev = existingRefSnap?.exists() ? (existingRefSnap.data() as Record<string, unknown>) : null;
    if (
      prev &&
      prev.title === cleanTitle &&
      prev.role === role &&
      prev.ownerName === cleanOwner
    ) {
      return;
    }
    await setDoc(refDoc, {
      workspaceId,
      title: cleanTitle,
      role,
      ownerName: cleanOwner,
      updatedAt: serverTimestamp(),
    });
  };

  if (existingMemberSnap?.exists()) {
    const mData = existingMemberSnap.data() as Record<string, unknown>;
    const wsSnap = existingWsSnap ?? (await getDoc(wsRef));
    if (!wsSnap.exists()) {
      throw new Error('Workspace room no longer exists.');
    }
    const wsData = wsSnap.data() as Record<string, unknown>;
    const role = ((mData.role as WorkspaceMemberRole) || 'editor') as WorkspaceMemberRole;
    const title = String(wsData.title || 'Shared Workspace');
    await syncBookmarkIfNeeded(title, role, String(wsData.ownerName || 'Owner'));
    return {
      workspaceId,
      role,
      title,
    };
  }

  // 2. Check if user is owner without member doc (or inspect readable defaultAccess)
  let hintedAccess: WorkspaceAccessMode | null = null;
  if (existingWsSnap?.exists()) {
    const wsData = existingWsSnap.data() as Record<string, unknown>;
    if (wsData.ownerId === user.uid) {
      const title = String(wsData.title || 'Shared Workspace');
      await syncBookmarkIfNeeded(title, 'owner', String(wsData.ownerName || displayName));
      return {
        workspaceId,
        role: 'owner',
        title,
      };
    }
    if (wsData.defaultAccess === 'link_viewer' || wsData.defaultAccess === 'link_editor') {
      hintedAccess = wsData.defaultAccess as WorkspaceAccessMode;
    }
  }

  const cleanCode = (inviteCode || '').trim();
  if (cleanCode.length < 6 || cleanCode.length > 32 || !/^[a-zA-Z0-9_-]+$/.test(cleanCode)) {
    throw new Error('Enter a valid invite link or invite code to join this workspace.');
  }

  // 3. Join using hinted role when known, otherwise try editor then viewer
  const tryJoinAs = async (requestedRole: 'editor' | 'viewer'): Promise<boolean> => {
    try {
      const batch = writeBatch(db);
      batch.set(memberRef, {
        workspaceId,
        userId: user.uid,
        displayName,
        role: requestedRole,
        inviteCodeProvided: cleanCode,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'permission-denied' || msg.toLowerCase().includes('insufficient permissions')) {
        return false;
      }
      handleFirestoreError(err, OperationType.CREATE, `workspaces/${workspaceId}/members/${user.uid}`);
    }
  };

  let joinedRole: WorkspaceMemberRole | null = null;
  if (hintedAccess === 'link_viewer') {
    if (await tryJoinAs('viewer')) joinedRole = 'viewer';
  } else if (await tryJoinAs('editor')) {
    joinedRole = 'editor';
  } else if (await tryJoinAs('viewer')) {
    joinedRole = 'viewer';
  }

  if (!joinedRole) {
    throw new Error(
      'Unable to join workspace. Check that the invite code is valid and link sharing is enabled by the owner.',
    );
  }

  // Now authenticated member can read workspace metadata and save collab bookmark
  try {
    const wsSnap = existingWsSnap?.exists() ? existingWsSnap : await getDoc(wsRef);
    const wsData = wsSnap.exists() ? (wsSnap.data() as Record<string, unknown>) : null;
    const title = String(wsData?.title || 'Shared Workspace');
    const ownerName = String(wsData?.ownerName || 'Owner');
    await syncBookmarkIfNeeded(title, joinedRole, ownerName);
    return { workspaceId, role: joinedRole, title };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}`);
  }
}

export async function syncWorkspaceFileToCloud(params: {
  workspaceId: string;
  user: User;
  file: WorkspaceFile;
  existsInCloud: boolean;
}): Promise<boolean> {
  const { workspaceId, user, file, existsInCloud } = params;
  const cleanPath = clampStr(file.path.trim(), 240);
  if (!cleanPath) return false;
  if (file.isBinary && (file.dataUrl || '').length > 400000) {
    return false;
  }

  const fileId = pathToFileDocId(cleanPath);
  const fileRef = doc(db, 'workspaces', workspaceId, 'files', fileId);
  const displayName = sanitizeCollabDisplayName(user);
  const payloadFields = {
    content: file.isBinary ? '' : clampStr(file.content || '', 800000),
    isBinary: Boolean(file.isBinary),
    mimeType: clampStr(file.mimeType || '', 100),
    dataUrl: clampStr(file.dataUrl || '', 400000),
    updatedByUid: user.uid,
    updatedByName: displayName,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existsInCloud) {
      await updateDoc(fileRef, payloadFields);
    } else {
      await setDoc(fileRef, {
        workspaceId,
        path: cleanPath,
        ...payloadFields,
        createdAt: serverTimestamp(),
      });
    }
    return true;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (existsInCloud && code === 'not-found') {
      try {
        await setDoc(fileRef, {
          workspaceId,
          path: cleanPath,
          ...payloadFields,
          createdAt: serverTimestamp(),
        });
        return true;
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.WRITE, `workspaces/${workspaceId}/files/${fileId}`);
      }
    }
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceId}/files/${fileId}`);
  }
}

export async function batchSyncNewFilesToCloud(params: {
  workspaceId: string;
  user: User;
  files: WorkspaceFile[];
  existingCloudPaths: Set<string>;
}): Promise<number> {
  const { workspaceId, user, files, existingCloudPaths } = params;
  const displayName = sanitizeCollabDisplayName(user);
  let skippedBinaryCount = 0;

  const valid = files.filter((f) => {
    if (!f.path.trim()) return false;
    if (f.isBinary && (f.dataUrl || '').length > 400000) {
      skippedBinaryCount += 1;
      return false;
    }
    return true;
  });

  const CHUNK_SIZE = 100;
  for (let i = 0; i < valid.length; i += CHUNK_SIZE) {
    const chunk = valid.slice(i, i + CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      for (const file of chunk) {
        const cleanPath = clampStr(file.path.trim(), 240);
        const fileId = pathToFileDocId(cleanPath);
        const ref = doc(db, 'workspaces', workspaceId, 'files', fileId);
        const fields = {
          content: file.isBinary ? '' : clampStr(file.content || '', 800000),
          isBinary: Boolean(file.isBinary),
          mimeType: clampStr(file.mimeType || '', 100),
          dataUrl: clampStr(file.dataUrl || '', 400000),
          updatedByUid: user.uid,
          updatedByName: displayName,
          updatedAt: serverTimestamp(),
        };
        if (existingCloudPaths.has(cleanPath)) {
          batch.update(ref, fields);
        } else {
          batch.set(ref, {
            workspaceId,
            path: cleanPath,
            ...fields,
            createdAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceId}/files`);
    }
  }
  return skippedBinaryCount;
}

export async function renameWorkspaceFileInCloud(params: {
  workspaceId: string;
  user: User;
  oldPath: string;
  newFile: WorkspaceFile;
}): Promise<void> {
  const { workspaceId, user, oldPath, newFile } = params;
  const oldId = pathToFileDocId(oldPath);
  const cleanNewPath = clampStr(newFile.path.trim(), 240);
  const newId = pathToFileDocId(cleanNewPath);
  const displayName = sanitizeCollabDisplayName(user);

  try {
    const batch = writeBatch(db);
    if (oldId !== newId) {
      batch.delete(doc(db, 'workspaces', workspaceId, 'files', oldId));
    }
    batch.set(doc(db, 'workspaces', workspaceId, 'files', newId), {
      workspaceId,
      path: cleanNewPath,
      content: newFile.isBinary ? '' : clampStr(newFile.content || '', 800000),
      isBinary: Boolean(newFile.isBinary),
      mimeType: clampStr(newFile.mimeType || '', 100),
      dataUrl: clampStr(newFile.dataUrl || '', 400000),
      updatedByUid: user.uid,
      updatedByName: displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceId}/files/${newId}`);
  }
}

export async function deleteWorkspaceFilesInCloud(params: {
  workspaceId: string;
  paths: string[];
}): Promise<void> {
  const { workspaceId, paths } = params;
  if (paths.length === 0) return;
  const CHUNK_SIZE = 100;
  for (let i = 0; i < paths.length; i += CHUNK_SIZE) {
    const chunk = paths.slice(i, i + CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      for (const p of chunk) {
        batch.delete(doc(db, 'workspaces', workspaceId, 'files', pathToFileDocId(p)));
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `workspaces/${workspaceId}/files`);
    }
  }
}

export async function syncWorkspaceMetadataToCloud(params: {
  workspaceId: string;
  user: User;
  isOwner: boolean;
  title?: string;
  folders?: string[];
  customDomain?: string;
  defaultAccess?: WorkspaceAccessMode;
  inviteCode?: string;
}): Promise<void> {
  const { workspaceId, user, isOwner, title, folders, customDomain, defaultAccess, inviteCode } =
    params;
  const displayName = sanitizeCollabDisplayName(user);
  const wsRef = doc(db, 'workspaces', workspaceId);

  const updates: Record<string, unknown> = {
    lastEditedBy: displayName,
    updatedAt: serverTimestamp(),
  };

  if (folders !== undefined) {
    updates.folders = normalizeFoldersList(folders);
  }

  if (isOwner) {
    if (title !== undefined) {
      const cleanTitle = clampStr(title.trim() || 'Untitled Site', 100);
      updates.title = cleanTitle;
      updates.slug = normalizeWorkspaceSlug(cleanTitle);
    }
    if (customDomain !== undefined) {
      updates.customDomain = clampStr(customDomain.trim(), 160);
    }
    if (defaultAccess !== undefined) {
      updates.defaultAccess = defaultAccess;
    }
    if (inviteCode !== undefined) {
      updates.inviteCode = inviteCode;
    }
  }

  try {
    await updateDoc(wsRef, updates);
    if (isOwner && title !== undefined) {
      await updateDoc(doc(db, 'users', user.uid, 'collabRefs', workspaceId), {
        title: clampStr(title.trim() || 'Untitled Site', 100),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${workspaceId}`);
  }
}

export async function updateMemberRoleInCloud(params: {
  workspaceId: string;
  memberUid: string;
  role: 'editor' | 'viewer';
}): Promise<void> {
  const { workspaceId, memberUid, role } = params;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'members', memberUid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `workspaces/${workspaceId}/members/${memberUid}`,
    );
  }
}

export async function removeMemberFromCloud(params: {
  workspaceId: string;
  memberUid: string;
}): Promise<void> {
  const { workspaceId, memberUid } = params;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'workspaces', workspaceId, 'members', memberUid));
    batch.delete(doc(db, 'workspaces', workspaceId, 'presence', memberUid));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `workspaces/${workspaceId}/members/${memberUid}`,
    );
  }
}

export async function leaveSharedWorkspace(params: {
  workspaceId: string;
  user: User;
}): Promise<void> {
  const { workspaceId, user } = params;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'workspaces', workspaceId, 'members', user.uid));
    batch.delete(doc(db, 'workspaces', workspaceId, 'presence', user.uid));
    batch.delete(doc(db, 'users', user.uid, 'collabRefs', workspaceId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `workspaces/${workspaceId}/members/${user.uid}`,
    );
  }
}

export async function deleteSharedWorkspaceFromCloud(params: {
  workspaceId: string;
  user: User;
  inviteCode?: string;
}): Promise<void> {
  const { workspaceId, user, inviteCode } = params;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId));
    await deleteDoc(doc(db, 'users', user.uid, 'collabRefs', workspaceId)).catch(() => {});
    if (inviteCode && /^[A-Z0-9]{6,16}$/.test(inviteCode)) {
      await deleteDoc(doc(db, 'collabCodes', inviteCode)).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `workspaces/${workspaceId}`);
  }
}

export async function regenerateWorkspaceCollabCode(params: {
  workspaceId: string;
  user: User;
  oldCode?: string;
  workspaceTitle: string;
}): Promise<string> {
  const { workspaceId, user, oldCode, workspaceTitle } = params;
  const newCode = generateInviteCode();
  const displayName = sanitizeCollabDisplayName(user);
  const cleanTitle = clampStr(workspaceTitle.trim() || 'Shared Workspace', 100);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId), {
      inviteCode: newCode,
      lastEditedBy: displayName,
      updatedAt: serverTimestamp(),
    });
    if (oldCode && /^[A-Z0-9]{6,16}$/.test(oldCode)) {
      batch.delete(doc(db, 'collabCodes', oldCode));
    }
    batch.set(doc(db, 'collabCodes', newCode), {
      code: newCode,
      workspaceId,
      workspaceTitle: cleanTitle,
      ownerId: user.uid,
      ownerName: displayName,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return newCode;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${workspaceId}`);
  }
}

export async function submitCodeJoinRequest(params: {
  user: User;
  rawCodeInput: string;
}): Promise<
  | {
      kind: 'already_member';
      workspaceId: string;
      workspaceTitle: string;
      ownerName: string;
      role: WorkspaceMemberRole;
      code: string;
    }
  | {
      kind: 'pending';
      workspaceId: string;
      workspaceTitle: string;
      ownerName: string;
      code: string;
    }
> {
  const { user, rawCodeInput } = params;
  const normalizedShortCode = normalizeCollabCodeInput(rawCodeInput);
  const parsedUrl = parseCollabInviteInput(rawCodeInput);
  const displayName = sanitizeCollabDisplayName(user);

  let workspaceId = '';
  let workspaceTitle = 'Shared Workspace';
  let ownerId = '';
  let ownerName = 'Owner';
  let resolvedCode = '';

  if (normalizedShortCode) {
    try {
      const codeSnap = await getDoc(doc(db, 'collabCodes', normalizedShortCode));
      if (codeSnap.exists()) {
        const cData = codeSnap.data();
        workspaceId = cData.workspaceId || '';
        workspaceTitle = cData.workspaceTitle || 'Shared Workspace';
        ownerId = cData.ownerId || '';
        ownerName = cData.ownerName || 'Owner';
        resolvedCode = normalizedShortCode;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `collabCodes/${normalizedShortCode}`);
    }
  }

  if (!workspaceId && parsedUrl.workspaceId && parsedUrl.inviteCode) {
    // Support full URL / ws_id:CODE directly via joinSharedWorkspace or code lookup
    const joined = await joinSharedWorkspace({
      user,
      workspaceId: parsedUrl.workspaceId,
      inviteCode: parsedUrl.inviteCode,
    });
    return {
      kind: 'already_member',
      workspaceId: joined.workspaceId,
      workspaceTitle: joined.title,
      ownerName: 'Owner',
      role: joined.role,
      code: parsedUrl.inviteCode,
    };
  }

  if (!workspaceId || !resolvedCode) {
    throw new Error('Invalid collaboration code. Ask the project owner for an active code.');
  }

  if (ownerId === user.uid) {
    return {
      kind: 'already_member',
      workspaceId,
      workspaceTitle,
      ownerName,
      role: 'owner',
      code: resolvedCode,
    };
  }

  const memberRef = doc(db, 'workspaces', workspaceId, 'members', user.uid);
  try {
    const memberSnap = await getDoc(memberRef);
    if (memberSnap.exists()) {
      const role = (memberSnap.data().role as WorkspaceMemberRole) || 'editor';
      await setDoc(doc(db, 'users', user.uid, 'collabRefs', workspaceId), {
        workspaceId,
        title: clampStr(workspaceTitle, 100),
        role,
        ownerName: clampStr(ownerName, 80),
        updatedAt: serverTimestamp(),
      });
      return {
        kind: 'already_member',
        workspaceId,
        workspaceTitle,
        ownerName,
        role,
        code: resolvedCode,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}/members/${user.uid}`);
  }

  const reqRef = doc(db, 'workspaces', workspaceId, 'requests', user.uid);
  try {
    const existingReq = await getDoc(reqRef);
    if (existingReq.exists()) {
      await updateDoc(reqRef, {
        displayName,
        codeProvided: resolvedCode,
        status: 'pending',
        assignedRole: 'none',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(reqRef, {
        workspaceId,
        userId: user.uid,
        ownerId,
        displayName,
        codeProvided: resolvedCode,
        status: 'pending',
        assignedRole: 'none',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      kind: 'pending',
      workspaceId,
      workspaceTitle,
      ownerName,
      code: resolvedCode,
    };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied' || msg.toLowerCase().includes('insufficient permissions')) {
      throw new Error(
        'This collaboration code is expired or the owner paused new join requests.',
      );
    }
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceId}/requests/${user.uid}`);
  }
}

export async function cancelOwnJoinRequest(params: {
  workspaceId: string;
  userId: string;
}): Promise<void> {
  const { workspaceId, userId } = params;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'requests', userId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `workspaces/${workspaceId}/requests/${userId}`);
  }
}

export async function approveWorkspaceJoinRequest(params: {
  workspaceId: string;
  requesterUid: string;
  requesterDisplayName: string;
  role: 'editor' | 'viewer';
  inviteCode: string;
}): Promise<void> {
  const { workspaceId, requesterUid, requesterDisplayName, role, inviteCode } = params;
  const cleanName = clampStr(requesterDisplayName.trim() || 'Collaborator', 80);
  const memberRef = doc(db, 'workspaces', workspaceId, 'members', requesterUid);
  const reqRef = doc(db, 'workspaces', workspaceId, 'requests', requesterUid);

  try {
    const existingMember = await getDoc(memberRef).catch(() => null);
    const batch = writeBatch(db);
    if (existingMember && existingMember.exists()) {
      batch.update(memberRef, {
        role,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(memberRef, {
        workspaceId,
        userId: requesterUid,
        displayName: cleanName,
        role,
        inviteCodeProvided: inviteCode,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(reqRef, {
      status: 'accepted',
      assignedRole: role,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `workspaces/${workspaceId}/requests/${requesterUid}`,
    );
  }
}

export async function declineWorkspaceJoinRequest(params: {
  workspaceId: string;
  requesterUid: string;
}): Promise<void> {
  const { workspaceId, requesterUid } = params;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'requests', requesterUid), {
      status: 'declined',
      assignedRole: 'none',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `workspaces/${workspaceId}/requests/${requesterUid}`,
    );
  }
}

export function subscribeToWorkspaceJoinRequests(params: {
  workspaceId: string;
  ownerId: string;
  onUpdate: (requests: WorkspaceJoinRequestRecord[]) => void;
}): () => void {
  const { workspaceId, ownerId, onUpdate } = params;
  const path = `workspaces/${workspaceId}/requests`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'requests'),
    where('workspaceId', '==', workspaceId),
    where('ownerId', '==', ownerId),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WorkspaceJoinRequestRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          workspaceId: data.workspaceId || workspaceId,
          userId: data.userId || d.id,
          ownerId: data.ownerId || ownerId,
          displayName: data.displayName || 'Collaborator',
          codeProvided: data.codeProvided || '',
          status: (data.status as WorkspaceJoinRequestStatus) || 'pending',
          assignedRole: (data.assignedRole as 'none' | 'editor' | 'viewer') || 'none',
          createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
          updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onUpdate(list);
    },
    (error) => {
      const code = (error as { code?: string })?.code || '';
      if (code !== 'permission-denied') {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
  );
}

export function subscribeToOwnJoinRequest(params: {
  workspaceId: string;
  userId: string;
  onUpdate: (req: WorkspaceJoinRequestRecord | null) => void;
}): () => void {
  const { workspaceId, userId, onUpdate } = params;
  const path = `workspaces/${workspaceId}/requests/${userId}`;
  return onSnapshot(
    doc(db, 'workspaces', workspaceId, 'requests', userId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data();
      onUpdate({
        id: snap.id,
        workspaceId: data.workspaceId || workspaceId,
        userId: data.userId || userId,
        ownerId: data.ownerId || '',
        displayName: data.displayName || 'Collaborator',
        codeProvided: data.codeProvided || '',
        status: (data.status as WorkspaceJoinRequestStatus) || 'pending',
        assignedRole: (data.assignedRole as 'none' | 'editor' | 'viewer') || 'none',
        createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
        updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
      });
    },
    (error) => {
      const code = (error as { code?: string })?.code || '';
      if (code !== 'permission-denied') {
        handleFirestoreError(error, OperationType.GET, path);
      }
    },
  );
}

export async function updateWorkspacePresence(params: {
  workspaceId: string;
  user: User;
  activeFilePath: string | null;
  isEditing: boolean;
}): Promise<void> {
  const { workspaceId, user, activeFilePath, isEditing } = params;
  const presenceRef = doc(db, 'workspaces', workspaceId, 'presence', user.uid);
  try {
    await setDoc(presenceRef, {
      workspaceId,
      userId: user.uid,
      displayName: sanitizeCollabDisplayName(user),
      color: pickCollaboratorColor(user.uid),
      activeFilePath: clampStr(activeFilePath || '', 240),
      isEditing,
      lastSeenAt: serverTimestamp(),
    });
  } catch {
    // Presence heartbeats should fail silently if user just left or was removed
  }
}

export async function clearWorkspacePresence(workspaceId: string, userId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'presence', userId));
  } catch {
    // Ignore cleanup failures on unmount
  }
}

export function subscribeToUserCollabRefs(
  userId: string,
  onUpdate: (refs: WorkspaceCollabRef[]) => void,
): () => void {
  const path = `users/${userId}/collabRefs`;
  const q = query(
    collection(db, 'users', userId, 'collabRefs'),
    orderBy('updatedAt', 'desc'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WorkspaceCollabRef[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          workspaceId: data.workspaceId || d.id,
          title: data.title || 'Shared Workspace',
          role: (data.role as WorkspaceMemberRole) || 'editor',
          ownerName: data.ownerName || 'Owner',
          updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
        };
      });
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export interface RemoteWorkspaceFileEvent {
  file: WorkspaceFile;
  updatedByUid: string;
  updatedByName: string;
  updatedAtMs: number;
}

export function subscribeToSharedWorkspace(params: {
  workspaceId: string;
  userId: string;
  onWorkspaceDoc: (doc: SharedWorkspaceDoc | null) => void;
  onMembers: (members: WorkspaceMemberRecord[]) => void;
  onFiles: (files: RemoteWorkspaceFileEvent[]) => void;
  onPresence: (presence: WorkspacePresenceRecord[]) => void;
  onAccessRevoked: (reason: string) => void;
}): () => void {
  const {
    workspaceId,
    userId,
    onWorkspaceDoc,
    onMembers,
    onFiles,
    onPresence,
    onAccessRevoked,
  } = params;

  let revoked = false;
  const triggerRevoke = (reason: string, err?: unknown, path?: string) => {
    if (revoked) return;
    revoked = true;
    if (err && path) {
      const code = (err as { code?: string })?.code || '';
      if (code !== 'permission-denied') {
        handleFirestoreError(err, OperationType.GET, path);
      }
    }
    onAccessRevoked(reason);
  };

  const unsubWorkspace = onSnapshot(
    doc(db, 'workspaces', workspaceId),
    (snap) => {
      if (!snap.exists()) {
        triggerRevoke('This shared workspace was deleted by its owner.');
        return;
      }
      const data = snap.data();
      onWorkspaceDoc({
        id: snap.id,
        title: data.title || 'Shared Workspace',
        slug: data.slug || snap.id,
        ownerId: data.ownerId || '',
        ownerName: data.ownerName || 'Owner',
        folders: Array.isArray(data.folders) ? data.folders : [],
        customDomain: data.customDomain || '',
        defaultAccess: (data.defaultAccess as WorkspaceAccessMode) || 'link_editor',
        inviteCode: data.inviteCode || '',
        lastEditedBy: data.lastEditedBy || 'Collaborator',
        createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
        updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
      });
    },
    (error) => {
      triggerRevoke(
        'Access to this shared workspace was removed.',
        error,
        `workspaces/${workspaceId}`,
      );
    },
  );

  const membersQuery = query(
    collection(db, 'workspaces', workspaceId, 'members'),
    where('workspaceId', '==', workspaceId),
    limit(100),
  );
  const unsubMembers = onSnapshot(
    membersQuery,
    (snap) => {
      const list: WorkspaceMemberRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          workspaceId: data.workspaceId || workspaceId,
          userId: data.userId || d.id,
          displayName: data.displayName || 'Collaborator',
          role: (data.role as WorkspaceMemberRole) || 'viewer',
          joinedAtMs: data.joinedAt?.toMillis?.() || Date.now(),
          updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
        };
      });
      onMembers(list);
      if (list.length > 0 && !list.some((m) => m.userId === userId)) {
        triggerRevoke('You are no longer a member of this shared workspace.');
      }
    },
    (error) => {
      triggerRevoke(
        'Access to workspace members ended.',
        error,
        `workspaces/${workspaceId}/members`,
      );
    },
  );

  const filesQuery = query(
    collection(db, 'workspaces', workspaceId, 'files'),
    where('workspaceId', '==', workspaceId),
    limit(300),
  );
  const unsubFiles = onSnapshot(
    filesQuery,
    (snap) => {
      const items: RemoteWorkspaceFileEvent[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          file: {
            path: data.path || d.id,
            content: data.content || '',
            isBinary: Boolean(data.isBinary),
            mimeType: data.mimeType || undefined,
            dataUrl: data.dataUrl || undefined,
          },
          updatedByUid: data.updatedByUid || '',
          updatedByName: data.updatedByName || 'Collaborator',
          updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
        };
      });
      onFiles(items);
    },
    (error) => {
      triggerRevoke(
        'File sync access ended.',
        error,
        `workspaces/${workspaceId}/files`,
      );
    },
  );

  const presenceQuery = query(
    collection(db, 'workspaces', workspaceId, 'presence'),
    where('workspaceId', '==', workspaceId),
    limit(100),
  );
  const unsubPresence = onSnapshot(
    presenceQuery,
    (snap) => {
      const items: WorkspacePresenceRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          workspaceId: data.workspaceId || workspaceId,
          userId: data.userId || d.id,
          displayName: data.displayName || 'Collaborator',
          color: data.color || pickCollaboratorColor(d.id),
          activeFilePath: data.activeFilePath || '',
          isEditing: Boolean(data.isEditing),
          lastSeenAtMs: data.lastSeenAt?.toMillis?.() || Date.now(),
        };
      });
      onPresence(items);
    },
    (error) => {
      const code = (error as { code?: string })?.code || '';
      if (code !== 'permission-denied') {
        handleFirestoreError(error, OperationType.LIST, `workspaces/${workspaceId}/presence`);
      }
    },
  );

  return () => {
    unsubWorkspace();
    unsubMembers();
    unsubFiles();
    unsubPresence();
  };
}

const pendingMessageTimestampMap = new Map<string, number>();

export function generateCollabMessageId(): string {
  // Inverted epoch ms guarantees newest messages sort first by Firestore default __name__ index
  const invTs = Math.max(0, 9999999999999 - Date.now())
    .toString()
    .padStart(13, '0');
  const rand = Math.random().toString(36).slice(2, 8);
  return `msg_${invTs}_${rand}`;
}

export function subscribeToWorkspaceMessages(params: {
  workspaceId: string;
  onUpdate: (messages: WorkspaceChatMessage[]) => void;
}): () => void {
  const { workspaceId, onUpdate } = params;
  const path = `workspaces/${workspaceId}/messages`;
  const messagesQuery = query(
    collection(db, 'workspaces', workspaceId, 'messages'),
    where('workspaceId', '==', workspaceId),
    limit(200),
  );

  return onSnapshot(
    messagesQuery,
    (snapshot) => {
      const list: WorkspaceChatMessage[] = snapshot.docs.map((d) => {
        const data = d.data();
        const serverCreatedMs = data.createdAt?.toMillis?.();
        let createdAtMs: number;
        if (typeof serverCreatedMs === 'number') {
          createdAtMs = serverCreatedMs;
          pendingMessageTimestampMap.delete(d.id);
        } else {
          const cached = pendingMessageTimestampMap.get(d.id);
          if (cached !== undefined) {
            createdAtMs = cached;
          } else {
            createdAtMs = Date.now();
            pendingMessageTimestampMap.set(d.id, createdAtMs);
          }
        }
        const serverUpdatedMs = data.updatedAt?.toMillis?.();
        const updatedAtMs =
          typeof serverUpdatedMs === 'number' ? serverUpdatedMs : createdAtMs;
        const senderUid = typeof data.senderUid === 'string' ? data.senderUid : '';
        return {
          id: d.id,
          workspaceId: typeof data.workspaceId === 'string' ? data.workspaceId : workspaceId,
          senderUid,
          senderName:
            typeof data.senderName === 'string' && data.senderName
              ? data.senderName
              : 'Collaborator',
          senderColor:
            typeof data.senderColor === 'string' && data.senderColor
              ? data.senderColor
              : pickCollaboratorColor(senderUid || d.id),
          body: typeof data.body === 'string' ? data.body : '',
          filePath: typeof data.filePath === 'string' ? data.filePath : '',
          createdAtMs,
          updatedAtMs,
          isEdited: updatedAtMs - createdAtMs > 1500,
        };
      });

      list.sort((a, b) => a.createdAtMs - b.createdAtMs || b.id.localeCompare(a.id));
      onUpdate(list);
    },
    (error) => {
      const code = (error as { code?: string })?.code || '';
      if (code !== 'permission-denied') {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
  );
}

export async function sendWorkspaceChatMessage(params: {
  workspaceId: string;
  user: User;
  body: string;
  filePath?: string | null;
}): Promise<string> {
  const { workspaceId, user, body, filePath } = params;
  const cleanBody = clampStr(body.trim(), 1500);
  if (!cleanBody) {
    throw new Error('Message cannot be empty.');
  }
  const messageId = generateCollabMessageId();
  const path = `workspaces/${workspaceId}/messages/${messageId}`;
  pendingMessageTimestampMap.set(messageId, Date.now());

  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'messages', messageId), {
      workspaceId,
      senderUid: user.uid,
      senderName: sanitizeCollabDisplayName(user),
      senderColor: pickCollaboratorColor(user.uid),
      body: cleanBody,
      filePath: clampStr((filePath || '').trim(), 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return messageId;
  } catch (err) {
    pendingMessageTimestampMap.delete(messageId);
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function editWorkspaceChatMessage(params: {
  workspaceId: string;
  messageId: string;
  body: string;
}): Promise<void> {
  const { workspaceId, messageId, body } = params;
  const cleanBody = clampStr(body.trim(), 1500);
  if (!cleanBody) {
    throw new Error('Message cannot be empty.');
  }
  const path = `workspaces/${workspaceId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'messages', messageId), {
      body: cleanBody,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteWorkspaceChatMessage(params: {
  workspaceId: string;
  messageId: string;
}): Promise<void> {
  const { workspaceId, messageId } = params;
  const path = `workspaces/${workspaceId}/messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function generateWorkspaceNoteId(): string {
  return `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function subscribeToWorkspaceNotes(params: {
  workspaceId: string;
  onUpdate: (notes: WorkspaceNote[]) => void;
}): () => void {
  const { workspaceId, onUpdate } = params;
  const path = `workspaces/${workspaceId}/notes`;
  const notesQuery = query(
    collection(db, 'workspaces', workspaceId, 'notes'),
    where('workspaceId', '==', workspaceId),
    limit(100),
  );

  return onSnapshot(
    notesQuery,
    (snapshot) => {
      const list: WorkspaceNote[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAtMs = data.createdAt?.toMillis?.() || Date.now();
        const updatedAtMs = data.updatedAt?.toMillis?.() || createdAtMs;
        return {
          id: d.id,
          workspaceId: typeof data.workspaceId === 'string' ? data.workspaceId : workspaceId,
          title: typeof data.title === 'string' && data.title ? data.title : 'Untitled note',
          body: typeof data.body === 'string' ? data.body : '',
          pinned: Boolean(data.pinned),
          createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : '',
          createdByName:
            typeof data.createdByName === 'string' && data.createdByName
              ? data.createdByName
              : 'Collaborator',
          updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
          updatedByName:
            typeof data.updatedByName === 'string' && data.updatedByName
              ? data.updatedByName
              : 'Collaborator',
          createdAtMs,
          updatedAtMs,
        };
      });
      list.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAtMs - a.updatedAtMs;
      });
      onUpdate(list);
    },
    (error) => {
      const code = (error as { code?: string })?.code || '';
      if (code !== 'permission-denied') {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
  );
}

export async function createWorkspaceNote(params: {
  workspaceId: string;
  user: User;
  title: string;
  body?: string;
  pinned?: boolean;
}): Promise<string> {
  const { workspaceId, user, title, body = '', pinned = false } = params;
  const noteId = generateWorkspaceNoteId();
  const path = `workspaces/${workspaceId}/notes/${noteId}`;
  const cleanTitle = clampStr(title.trim() || 'Untitled note', 120);
  const cleanBody = clampStr(body, 20000);
  const actorName = sanitizeCollabDisplayName(user);

  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'notes', noteId), {
      workspaceId,
      title: cleanTitle,
      body: cleanBody,
      pinned: Boolean(pinned),
      createdByUid: user.uid,
      createdByName: actorName,
      updatedByUid: user.uid,
      updatedByName: actorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return noteId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateWorkspaceNote(params: {
  workspaceId: string;
  user: User;
  noteId: string;
  patch: Partial<{
    title: string;
    body: string;
    pinned: boolean;
  }>;
}): Promise<void> {
  const { workspaceId, user, noteId, patch } = params;
  const path = `workspaces/${workspaceId}/notes/${noteId}`;
  const actorName = sanitizeCollabDisplayName(user);
  const payload: Record<string, unknown> = {
    updatedByUid: user.uid,
    updatedByName: actorName,
    updatedAt: serverTimestamp(),
  };

  if (typeof patch.title === 'string') {
    payload.title = clampStr(patch.title.trim() || 'Untitled note', 120);
  }
  if (typeof patch.body === 'string') {
    payload.body = clampStr(patch.body, 20000);
  }
  if (typeof patch.pinned === 'boolean') {
    payload.pinned = patch.pinned;
  }

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'notes', noteId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteWorkspaceNote(params: {
  workspaceId: string;
  noteId: string;
}): Promise<void> {
  const { workspaceId, noteId } = params;
  const path = `workspaces/${workspaceId}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'notes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
