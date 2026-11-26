import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import { TodoItem, TodoPriority } from '../types';

const LOCAL_TODOS_STORAGE_KEY = 'draftline_local_todos_v1';

function clampStr(val: string, max: number): string {
  return val.length > max ? val.slice(0, max) : val;
}

export function generateTodoId(): string {
  return `todo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizePriority(value: unknown): TodoPriority {
  if (value === 'high' || value === 'medium' || value === 'low') {
    return value;
  }
  return 'medium';
}

function getDisplayName(user: User): string {
  return clampStr(user.displayName?.trim() || user.email?.split('@')[0] || 'Creator', 80) || 'Creator';
}

export function readLocalTodos(): TodoItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_TODOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string')
      .map((item) => ({
        id: item.id,
        title: clampStr(item.title, 200),
        completed: Boolean(item.completed),
        priority: normalizePriority(item.priority),
        projectKey: typeof item.projectKey === 'string' && item.projectKey ? item.projectKey : 'general',
        projectLabel:
          typeof item.projectLabel === 'string' && item.projectLabel ? item.projectLabel : 'General',
        createdAtMs: typeof item.createdAtMs === 'number' ? item.createdAtMs : Date.now(),
        updatedAtMs: typeof item.updatedAtMs === 'number' ? item.updatedAtMs : Date.now(),
        source: 'local' as const,
      }));
  } catch {
    return [];
  }
}

export function writeLocalTodos(items: TodoItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_TODOS_STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent('draftline-local-todos-updated'));
  } catch {
    // ignore quota errors
  }
}

export function subscribeToPersonalTodos(
  userId: string,
  onUpdate: (items: TodoItem[]) => void,
): () => void {
  const path = `users/${userId}/todos`;
  const q = query(collection(db, 'users', userId, 'todos'), where('ownerId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: TodoItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: typeof data.title === 'string' ? data.title : 'Untitled task',
          completed: Boolean(data.completed),
          priority: normalizePriority(data.priority),
          projectKey: typeof data.projectKey === 'string' && data.projectKey ? data.projectKey : 'general',
          projectLabel:
            typeof data.projectLabel === 'string' && data.projectLabel ? data.projectLabel : 'General',
          createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
          updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
          source: 'personal',
        };
      });
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function createPersonalTodo(params: {
  user: User;
  title: string;
  priority: TodoPriority;
  projectKey: string;
  projectLabel: string;
}): Promise<string> {
  const { user, title, priority, projectKey, projectLabel } = params;
  const todoId = generateTodoId();
  const path = `users/${user.uid}/todos/${todoId}`;
  const cleanTitle = clampStr(title.trim(), 200);
  if (!cleanTitle) throw new Error('Task title cannot be empty.');
  const cleanKey = clampStr(projectKey.trim() || 'general', 128);
  const cleanLabel = clampStr(projectLabel.trim() || 'General', 100);

  try {
    await setDoc(doc(db, 'users', user.uid, 'todos', todoId), {
      ownerId: user.uid,
      title: cleanTitle,
      completed: false,
      priority: normalizePriority(priority),
      projectKey: cleanKey,
      projectLabel: cleanLabel,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return todoId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePersonalTodo(params: {
  user: User;
  todoId: string;
  patch: Partial<{
    title: string;
    completed: boolean;
    priority: TodoPriority;
    projectKey: string;
    projectLabel: string;
  }>;
}): Promise<void> {
  const { user, todoId, patch } = params;
  const path = `users/${user.uid}/todos/${todoId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.title === 'string') {
    const cleanTitle = clampStr(patch.title.trim(), 200);
    if (!cleanTitle) return;
    payload.title = cleanTitle;
  }
  if (typeof patch.completed === 'boolean') {
    payload.completed = patch.completed;
  }
  if (patch.priority) {
    payload.priority = normalizePriority(patch.priority);
  }
  if (typeof patch.projectKey === 'string') {
    payload.projectKey = clampStr(patch.projectKey.trim() || 'general', 128);
  }
  if (typeof patch.projectLabel === 'string') {
    payload.projectLabel = clampStr(patch.projectLabel.trim() || 'General', 100);
  }

  try {
    await updateDoc(doc(db, 'users', user.uid, 'todos', todoId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePersonalTodo(params: { user: User; todoId: string }): Promise<void> {
  const { user, todoId } = params;
  const path = `users/${user.uid}/todos/${todoId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'todos', todoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearCompletedPersonalTodos(params: {
  user: User;
  todoIds: string[];
}): Promise<void> {
  const { user, todoIds } = params;
  if (todoIds.length === 0) return;
  const path = `users/${user.uid}/todos`;
  try {
    const batch = writeBatch(db);
    for (const id of todoIds) {
      batch.delete(doc(db, 'users', user.uid, 'todos', id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToWorkspaceTodos(
  workspaceId: string,
  onUpdate: (items: TodoItem[]) => void,
): () => void {
  const path = `workspaces/${workspaceId}/todos`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'todos'),
    where('workspaceId', '==', workspaceId),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: TodoItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: typeof data.title === 'string' ? data.title : 'Untitled task',
          completed: Boolean(data.completed),
          priority: normalizePriority(data.priority),
          projectKey: workspaceId,
          projectLabel: 'Shared Room',
          createdByName: typeof data.createdByName === 'string' ? data.createdByName : undefined,
          updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : undefined,
          createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
          updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
          source: 'workspace',
        };
      });
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function createWorkspaceTodo(params: {
  workspaceId: string;
  user: User;
  title: string;
  priority: TodoPriority;
}): Promise<string> {
  const { workspaceId, user, title, priority } = params;
  const todoId = generateTodoId();
  const path = `workspaces/${workspaceId}/todos/${todoId}`;
  const cleanTitle = clampStr(title.trim(), 200);
  if (!cleanTitle) throw new Error('Task title cannot be empty.');
  const actorName = getDisplayName(user);

  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'todos', todoId), {
      workspaceId,
      title: cleanTitle,
      completed: false,
      priority: normalizePriority(priority),
      createdByUid: user.uid,
      createdByName: actorName,
      updatedByUid: user.uid,
      updatedByName: actorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return todoId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWorkspaceTodo(params: {
  workspaceId: string;
  user: User;
  todoId: string;
  patch: Partial<{
    title: string;
    completed: boolean;
    priority: TodoPriority;
  }>;
}): Promise<void> {
  const { workspaceId, user, todoId, patch } = params;
  const path = `workspaces/${workspaceId}/todos/${todoId}`;
  const actorName = getDisplayName(user);
  const payload: Record<string, unknown> = {
    updatedByUid: user.uid,
    updatedByName: actorName,
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.title === 'string') {
    const cleanTitle = clampStr(patch.title.trim(), 200);
    if (!cleanTitle) return;
    payload.title = cleanTitle;
  }
  if (typeof patch.completed === 'boolean') {
    payload.completed = patch.completed;
  }
  if (patch.priority) {
    payload.priority = normalizePriority(patch.priority);
  }

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'todos', todoId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWorkspaceTodo(params: {
  workspaceId: string;
  todoId: string;
}): Promise<void> {
  const { workspaceId, todoId } = params;
  const path = `workspaces/${workspaceId}/todos/${todoId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'todos', todoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearCompletedWorkspaceTodos(params: {
  workspaceId: string;
  todoIds: string[];
}): Promise<void> {
  const { workspaceId, todoIds } = params;
  if (todoIds.length === 0) return;
  const path = `workspaces/${workspaceId}/todos`;
  try {
    const batch = writeBatch(db);
    for (const id of todoIds) {
      batch.delete(doc(db, 'workspaces', workspaceId, 'todos', id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
