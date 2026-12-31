import React, { useMemo, useRef, useState } from 'react';
import { Check, CheckSquare, Pencil, Plus, Trash2 } from 'lucide-react';
import { TodoItem, TodoPriority } from '../types';

type TodoFilter = 'all' | 'active' | 'done';

const PRIORITY_DOT_CLASS: Record<TodoPriority, string> = {
  high: 'bg-rose-500',
  medium: 'bg-amber-400',
  low: 'bg-zinc-400 dark:bg-zinc-500',
};

const PRIORITY_LABEL: Record<TodoPriority, string> = {
  high: 'High priority',
  medium: 'Medium priority',
  low: 'Low priority',
};

export interface CollabTodoViewProps {
  todos: TodoItem[];
  isReadOnly?: boolean;
  isBlackSurface?: boolean;
  onAddTodo: (title: string, priority: TodoPriority) => Promise<void> | void;
  onToggleTodo: (todo: TodoItem) => Promise<void> | void;
  onUpdateTodo: (
    todoId: string,
    patch: { title?: string; priority?: TodoPriority },
  ) => Promise<void> | void;
  onDeleteTodo: (todoId: string) => Promise<void> | void;
  onClearCompleted: (completedIds: string[]) => Promise<void> | void;
}

export const CollabTodoView: React.FC<CollabTodoViewProps> = ({
  todos,
  isReadOnly = false,
  isBlackSurface = false,
  onAddTodo,
  onToggleTodo,
  onUpdateTodo,
  onDeleteTodo,
  onClearCompleted,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<TodoPriority>('medium');
  const [filter, setFilter] = useState<TodoFilter>('all');
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const inputRef = useRef<HTMLInputElement | null>(null);

  const sortedTodos = useMemo(() => {
    const rank: Record<TodoPriority, number> = { high: 0, medium: 1, low: 2 };
    return [...todos].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (rank[a.priority] !== rank[b.priority]) return rank[a.priority] - rank[b.priority];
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed || submitting || isReadOnly) return;
    setSubmitting(true);
    try {
      await onAddTodo(trimmed, newPriority);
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
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Add Task Composer */}
      <form
        onSubmit={handleSubmit}
        className={`px-4 py-3 border-b shrink-0 space-y-2 ${
          isBlackSurface
            ? 'border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#08080b]'
            : 'border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/60 dark:bg-[#0A0B0E]/60'
        }`}
      >
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            disabled={isReadOnly || submitting}
            maxLength={200}
            placeholder={isReadOnly ? 'View-only access' : 'Add a shared task...'}
            aria-label="Add shared task"
            className="flex-1 min-w-0 h-8 px-2.5 text-xs bg-white dark:bg-[#0B0C10] border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-zinc-900 dark:focus:border-white/30 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isReadOnly || submitting || !newTitle.trim()}
            aria-label="Add task"
            className="h-8 inline-flex items-center justify-center gap-1 px-3 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 disabled:opacity-35 rounded-lg transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>

        {!isReadOnly && (
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
              <span>Priority:</span>
              {(['low', 'medium', 'high'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setNewPriority(level)}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md capitalize transition-colors cursor-pointer ${
                    newPriority === level
                      ? 'bg-zinc-200/80 dark:bg-white/[0.12] text-zinc-950 dark:text-zinc-100 font-medium'
                      : 'hover:bg-zinc-100 dark:hover:bg-white/[0.05] text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${PRIORITY_DOT_CLASS[level]}`} />
                  <span>{level}</span>
                </button>
              ))}
            </div>
            <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
              {counts.active} open
            </span>
          </div>
        )}
      </form>

      {/* Filter Row */}
      {counts.total > 0 && (
        <div className="px-4 py-2 border-b border-zinc-100 dark:border-white/[0.06] flex items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex items-center gap-3.5">
            {(
              [
                { id: 'all', label: `All (${counts.total})` },
                { id: 'active', label: `To do (${counts.active})` },
                { id: 'done', label: `Done (${counts.done})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`py-0.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  filter === item.id
                    ? 'text-zinc-950 dark:text-zinc-50'
                    : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
                }`}
              >
                {item.label}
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
              className="text-[11px] text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              Clear done
            </button>
          )}
        </div>
      )}

      {/* Checklist */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-2">
        {visibleTodos.length === 0 ? (
          <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center px-4">
            <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center mb-2.5">
              <CheckSquare className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
            </div>
            <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
              {filter === 'done'
                ? 'No completed tasks yet'
                : filter === 'active' && counts.total > 0
                  ? 'All tasks are done'
                  : 'No shared tasks yet'}
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 max-w-[230px]">
              {isReadOnly
                ? 'Tasks added by editors appear here in real time.'
                : 'Add tasks above to coordinate work across the room.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
            {visibleTodos.map((todo) => {
              const isEditing = editingId === todo.id;
              return (
                <li key={todo.id} className="group py-2.5 flex items-start gap-2">
                  {isEditing ? (
                    <div className="flex-1 flex items-center gap-2 py-0.5">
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
                        className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-zinc-50 dark:bg-[#0A0B0E] border border-zinc-900 dark:border-white/40 rounded-md text-zinc-950 dark:text-zinc-100 focus:outline-none"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={todo.completed}
                      disabled={isReadOnly}
                      onClick={() => void onToggleTodo(todo)}
                      className="group/check flex-1 min-w-0 flex items-start gap-2.5 text-left py-0.5 cursor-pointer disabled:cursor-default focus:outline-none"
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          todo.completed
                            ? 'bg-zinc-950 dark:bg-white border-zinc-950 dark:border-white text-white dark:text-zinc-950'
                            : 'border-zinc-300 dark:border-zinc-600 group-hover/check:border-zinc-900 dark:group-hover/check:border-zinc-300 bg-white dark:bg-transparent'
                        }`}
                      >
                        <Check
                          className={`w-3 h-3 stroke-[2.5] transition-opacity ${
                            todo.completed
                              ? 'opacity-100'
                              : 'opacity-0 group-hover/check:opacity-35'
                          }`}
                        />
                      </span>

                      <div className="flex-1 min-w-0">
                        <div
                          className={`text-xs leading-snug break-words transition-colors ${
                            todo.completed
                              ? 'line-through text-zinc-400 dark:text-zinc-500'
                              : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          {todo.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-zinc-400 dark:text-zinc-500">
                          <span
                            title={PRIORITY_LABEL[todo.priority]}
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              todo.completed
                                ? 'bg-zinc-300 dark:bg-zinc-600'
                                : PRIORITY_DOT_CLASS[todo.priority]
                            }`}
                          />
                          <span className="capitalize">{todo.priority}</span>
                          {todo.createdByName && (
                            <span className="truncate">· {todo.createdByName}</span>
                          )}
                        </div>
                      </div>
                    </button>
                  )}

                  {!isReadOnly && !isEditing && (
                    <div className="flex items-center gap-0.5 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(todo.id);
                          setEditingTitle(todo.title);
                        }}
                        title="Edit task"
                        aria-label="Edit task"
                        className="p-1 text-zinc-400 hover:text-zinc-950 dark:hover:text-white rounded cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteTodo(todo.id)}
                        title="Delete task"
                        aria-label="Delete task"
                        className="p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
