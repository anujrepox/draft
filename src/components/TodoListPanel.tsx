import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { TodoItem, TodoPriority } from '../types';

type TodoFilter = 'all' | 'active' | 'done';

interface TodoListPanelProps {
  isOpen: boolean;
  onClose: () => void;
  todos: TodoItem[];
  isSharedRoom?: boolean;
  sharedRoomTitle?: string;
  isReadOnly?: boolean;
  isSignedIn: boolean;
  onSignIn?: () => void;
  currentProjectKey?: string;
  currentProjectLabel?: string;
  onAddTodo: (title: string, priority: TodoPriority) => Promise<void> | void;
  onToggleTodo: (todo: TodoItem) => Promise<void> | void;
  onUpdateTodo: (
    todoId: string,
    patch: { title?: string; priority?: TodoPriority },
  ) => Promise<void> | void;
  onDeleteTodo: (todoId: string) => Promise<void> | void;
  onClearCompleted: (completedIds: string[]) => Promise<void> | void;
}

export const TodoListPanel: React.FC<TodoListPanelProps> = ({
  isOpen,
  onClose,
  todos,
  isSharedRoom = false,
  isReadOnly = false,
  isSignedIn,
  onSignIn,
  onAddTodo,
  onToggleTodo,
  onUpdateTodo,
  onDeleteTodo,
  onClearCompleted,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [filter, setFilter] = useState<TodoFilter>('all');
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setEditingId(null);
      return;
    }
    const timer = window.setTimeout(() => {
      if (!isReadOnly) {
        inputRef.current?.focus();
      }
    }, 50);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingId) {
          setEditingId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, isReadOnly, editingId, onClose]);

  const sortedTodos = useMemo(() => {
    return [...todos].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return b.createdAtMs - a.createdAtMs;
    });
  }, [todos]);

  const counts = useMemo(() => {
    const total = todos.length;
    const done = todos.filter((t) => t.completed).length;
    return { total, active: total - done, done };
  }, [todos]);

  const visibleTodos = useMemo(() => {
    if (filter === 'active') return sortedTodos.filter((t) => !t.completed);
    if (filter === 'done') return sortedTodos.filter((t) => t.completed);
    return sortedTodos;
  }, [sortedTodos, filter]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed || submitting || isReadOnly) return;
    setSubmitting(true);
    try {
      await onAddTodo(trimmed, 'medium');
      setNewTitle('');
      inputRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  const commitEdit = async (todo: TodoItem) => {
    const trimmed = editingTitle.trim();
    setEditingId(null);
    if (!trimmed || trimmed === todo.title) return;
    await onUpdateTodo(todo.id, { title: trimmed });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="To-Do List"
    >
      <div
        className="w-full max-w-md max-h-[82vh] bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Popup Header */}
        <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 truncate">
              {isSharedRoom ? 'Team To-Do List' : 'To-Do List'}
            </h2>
            {counts.total > 0 && (
              <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500 whitespace-nowrap">
                {counts.active > 0 ? `${counts.active} left` : 'All done'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close To-Do List"
            className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Simple Single-Line Add Input */}
        <form
          onSubmit={handleSubmit}
          className="px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800/70 flex items-center gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            disabled={isReadOnly || submitting}
            maxLength={200}
            placeholder={isReadOnly ? 'View-only mode' : 'Add a task...'}
            className="flex-1 min-w-0 px-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-600 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isReadOnly || submitting || !newTitle.trim()}
            aria-label="Add task"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-40 rounded-lg transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </form>

        {/* Quiet Filter Row (only shown when there are tasks) */}
        {counts.total > 0 && (
          <div className="px-5 py-2 border-b border-zinc-100 dark:border-zinc-800/70 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-4">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'active', label: 'To do' },
                  { id: 'done', label: 'Done' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    filter === tab.id
                      ? 'text-zinc-950 dark:text-zinc-50'
                      : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {counts.done > 0 && !isReadOnly && (
              <button
                type="button"
                onClick={() => {
                  const doneIds = todos.filter((t) => t.completed).map((t) => t.id);
                  void onClearCompleted(doneIds);
                }}
                className="text-xs text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                Clear done
              </button>
            )}
          </div>
        )}

        {/* Clean Tickable Checklist */}
        <div className="flex-1 overflow-y-auto px-5 py-2 min-h-[220px]">
          {visibleTodos.length === 0 ? (
            <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {filter === 'done'
                  ? 'No completed tasks yet.'
                  : filter === 'active' && counts.total > 0
                    ? 'Everything is done.'
                    : 'Nothing on your list yet.'}
              </p>
              {!isReadOnly && counts.total === 0 && (
                <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1">
                  Type above and press Enter to add one.
                </p>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {visibleTodos.map((todo) => {
                const isEditing = editingId === todo.id;
                return (
                  <li
                    key={todo.id}
                    className="group py-2.5 flex items-start gap-2"
                  >
                    {isEditing ? (
                      <div className="flex-1 flex items-center gap-2.5 py-0.5">
                        <span
                          aria-hidden="true"
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            todo.completed
                              ? 'bg-blue-700 dark:bg-blue-600 border-blue-700 dark:border-blue-600 text-white'
                              : 'border-zinc-300 dark:border-zinc-600 bg-transparent'
                          }`}
                        >
                          {todo.completed && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                        </span>
                        <input
                          type="text"
                          autoFocus
                          maxLength={200}
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onBlur={() => void commitEdit(todo)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void commitEdit(todo);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingId(null);
                            }
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-zinc-50 dark:bg-zinc-900 border border-blue-600 rounded-md text-zinc-950 dark:text-zinc-100 focus:outline-none"
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={todo.completed}
                        disabled={isReadOnly}
                        onClick={() => void onToggleTodo(todo)}
                        className="group/check flex-1 min-w-0 flex items-start gap-3 text-left py-0.5 cursor-pointer disabled:cursor-default focus:outline-none"
                      >
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            todo.completed
                              ? 'bg-blue-700 dark:bg-blue-600 border-blue-700 dark:border-blue-600 text-white'
                              : 'border-zinc-300 dark:border-zinc-600 group-hover/check:border-blue-600 bg-white dark:bg-zinc-900 text-zinc-400'
                          }`}
                        >
                          <Check
                            className={`w-3.5 h-3.5 stroke-[2.5] transition-opacity ${
                              todo.completed
                                ? 'opacity-100'
                                : 'opacity-0 group-hover/check:opacity-40'
                            }`}
                          />
                        </span>

                        <span
                          className={`flex-1 min-w-0 text-sm leading-snug break-words transition-colors ${
                            todo.completed
                              ? 'line-through text-zinc-400 dark:text-zinc-500'
                              : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          {todo.title}
                          {isSharedRoom && todo.createdByName && (
                            <span className="ml-1.5 text-[11px] text-zinc-400 font-normal">
                              · {todo.createdByName}
                            </span>
                          )}
                        </span>
                      </button>
                    )}

                    {!isReadOnly && !isEditing && (
                      <div className="flex items-center gap-0.5 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(todo.id);
                            setEditingTitle(todo.title);
                          }}
                          title="Edit task"
                          aria-label="Edit task"
                          className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteTodo(todo.id)}
                          title="Delete task"
                          aria-label="Delete task"
                          className="p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Unobtrusive Guest Sync Prompt */}
        {!isSignedIn && onSignIn && (
          <div className="px-5 py-3 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span>Saved in this browser</span>
            <button
              type="button"
              onClick={onSignIn}
              className="font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Sign in to sync
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
