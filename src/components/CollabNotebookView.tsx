import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { WorkspaceNote } from '../types';

function formatNoteTime(ms: number): string {
  try {
    const diffMs = Date.now() - ms;
    if (diffMs < 60_000) return 'Just now';
    if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m ago`;
    if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)}h ago`;
    return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export interface CollabNotebookViewProps {
  notes: WorkspaceNote[];
  isReadOnly?: boolean;
  isBlackSurface?: boolean;
  onCreateNote: (title: string, body?: string) => Promise<string | void>;
  onUpdateNote: (
    noteId: string,
    patch: { title?: string; body?: string; pinned?: boolean },
  ) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onNotify?: (message: string) => void;
}

export const CollabNotebookView: React.FC<CollabNotebookViewProps> = ({
  notes,
  isReadOnly = false,
  isBlackSurface = false,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onNotify,
}) => {
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isDirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const lastSavedRef = useRef<{ id: string; title: string; body: string } | null>(null);

  const selectedNote = useMemo(
    () => (selectedNoteId ? notes.find((n) => n.id === selectedNoteId) || null : null),
    [notes, selectedNoteId],
  );

  // Sync editor draft when opening a note or receiving clean remote edits
  useEffect(() => {
    if (!selectedNote) {
      if (selectedNoteId && !notes.some((n) => n.id === selectedNoteId)) {
        setSelectedNoteId(null);
      }
      return;
    }
    const switchedNote = lastSavedRef.current?.id !== selectedNote.id;
    if (switchedNote || !isDirtyRef.current) {
      setDraftTitle(selectedNote.title);
      setDraftBody(selectedNote.body);
      lastSavedRef.current = {
        id: selectedNote.id,
        title: selectedNote.title,
        body: selectedNote.body,
      };
      isDirtyRef.current = false;
      setSaveError(null);
      setConfirmDeleteId(null);
    }
  }, [selectedNote, selectedNoteId, notes]);

  const flushSave = useCallback(
    async (noteId: string, title: string, body: string) => {
      if (isReadOnly) return;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const normalizedTitle = (title.trim() || 'Untitled note').slice(0, 120);
      const normalizedBody = body.slice(0, 20000);
      const prev = lastSavedRef.current;
      if (
        prev &&
        prev.id === noteId &&
        prev.title === normalizedTitle &&
        prev.body === normalizedBody
      ) {
        isDirtyRef.current = false;
        return;
      }
      setSaving(true);
      setSaveError(null);
      try {
        await onUpdateNote(noteId, { title: normalizedTitle, body: normalizedBody });
        lastSavedRef.current = { id: noteId, title: normalizedTitle, body: normalizedBody };
        isDirtyRef.current = false;
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Failed to save note.');
      } finally {
        setSaving(false);
      }
    },
    [isReadOnly, onUpdateNote],
  );

  // Clean up debounce timer on unmount
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const scheduleSave = (noteId: string, nextTitle: string, nextBody: string) => {
    if (isReadOnly) return;
    isDirtyRef.current = true;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void flushSave(noteId, nextTitle, nextBody);
    }, 1200);
  };

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? notes.filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.body.toLowerCase().includes(q) ||
            n.updatedByName.toLowerCase().includes(q),
        )
      : notes;
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAtMs - a.updatedAtMs;
    });
  }, [notes, searchQuery]);

  const handleNewNote = async () => {
    if (creating || isReadOnly) return;
    setCreating(true);
    setSaveError(null);
    try {
      const createdId = await onCreateNote('Untitled note', '');
      if (typeof createdId === 'string' && createdId) {
        lastSavedRef.current = null;
        isDirtyRef.current = false;
        setSelectedNoteId(createdId);
        setDraftTitle('Untitled note');
        setDraftBody('');
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not create note.');
    } finally {
      setCreating(false);
    }
  };

  const handleBackToList = async () => {
    if (selectedNote && isDirtyRef.current && !isReadOnly) {
      await flushSave(selectedNote.id, draftTitle, draftBody);
    }
    setConfirmDeleteId(null);
    setSelectedNoteId(null);
  };

  const handleCopyNote = async (note: WorkspaceNote, title: string, body: string) => {
    const text = body.trim() ? `${title}\n\n${body}` : title;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(note.id);
      onNotify?.('Note copied to clipboard.');
      window.setTimeout(() => setCopiedId((prev) => (prev === note.id ? null : prev)), 1800);
    } catch {
      onNotify?.('Copy failed — please select and copy manually.');
    }
  };

  if (selectedNote) {
    const isDirty =
      !lastSavedRef.current ||
      lastSavedRef.current.title !== (draftTitle.trim() || 'Untitled note') ||
      lastSavedRef.current.body !== draftBody;

    return (
      <div className="flex-1 min-h-0 flex flex-col">
        {/* Editor Toolbar */}
        <div
          className={`px-3.5 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${
            isBlackSurface
              ? 'border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#08080b]'
              : 'border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/60 dark:bg-[#0A0B0E]/60'
          }`}
        >
          <button
            type="button"
            onClick={() => void handleBackToList()}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Notes</span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {!isReadOnly && (
              <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500 mr-1 whitespace-nowrap">
                {saving ? 'Saving...' : isDirty ? 'Unsaved' : 'Saved'}
              </span>
            )}
            {!isReadOnly && isDirty && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void flushSave(selectedNote.id, draftTitle, draftBody)}
                className="h-6 px-2 text-[11px] font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-md cursor-pointer disabled:opacity-45"
              >
                Save
              </button>
            )}
            {!isReadOnly && (
              <button
                type="button"
                onClick={() =>
                  void onUpdateNote(selectedNote.id, { pinned: !selectedNote.pinned })
                }
                title={selectedNote.pinned ? 'Unpin note' : 'Pin note'}
                aria-label={selectedNote.pinned ? 'Unpin note' : 'Pin note'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  selectedNote.pinned
                    ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40'
                    : 'text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyNote(selectedNote, draftTitle, draftBody)}
              title="Copy note"
              aria-label="Copy note"
              className="p-1.5 text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer"
            >
              {copiedId === selectedNote.id ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
            {!isReadOnly &&
              (confirmDeleteId === selectedNote.id ? (
                <div className="inline-flex items-center gap-1 pl-1">
                  <button
                    type="button"
                    onClick={async () => {
                      if (saveTimerRef.current) {
                        window.clearTimeout(saveTimerRef.current);
                        saveTimerRef.current = null;
                      }
                      await onDeleteNote(selectedNote.id);
                      setConfirmDeleteId(null);
                      setSelectedNoteId(null);
                    }}
                    className="h-6 px-2 text-[11px] font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="h-6 px-1.5 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selectedNote.id)}
                  title="Delete note"
                  aria-label="Delete note"
                  className="p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-md transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              ))}
          </div>
        </div>

        {saveError && (
          <div
            role="alert"
            className="mx-4 mt-2.5 px-2.5 py-1.5 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-[11px] text-red-700 dark:text-red-300"
          >
            {saveError}
          </div>
        )}

        {/* Title & Body Editor */}
        <div className="flex-1 min-h-0 flex flex-col px-4 py-3 gap-2">
          <input
            type="text"
            value={draftTitle}
            readOnly={isReadOnly}
            maxLength={120}
            onChange={(e) => {
              const next = e.target.value;
              setDraftTitle(next);
              scheduleSave(selectedNote.id, next, draftBody);
            }}
            onBlur={() => {
              if (isDirtyRef.current) {
                void flushSave(selectedNote.id, draftTitle, draftBody);
              }
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                void flushSave(selectedNote.id, draftTitle, draftBody);
              }
            }}
            placeholder="Note title..."
            aria-label="Note title"
            className="w-full bg-transparent text-sm font-semibold text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none border-b border-transparent focus:border-zinc-200 dark:focus:border-white/[0.1] pb-1.5"
          />

          <textarea
            value={draftBody}
            readOnly={isReadOnly}
            maxLength={20000}
            onChange={(e) => {
              const next = e.target.value;
              setDraftBody(next);
              scheduleSave(selectedNote.id, draftTitle, next);
            }}
            onBlur={() => {
              if (isDirtyRef.current) {
                void flushSave(selectedNote.id, draftTitle, draftBody);
              }
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                void flushSave(selectedNote.id, draftTitle, draftBody);
              }
            }}
            placeholder={
              isReadOnly
                ? 'Empty note'
                : 'Write specs, meeting notes, decisions, links, or scratchpad snippets for your team...'
            }
            aria-label="Note content"
            className="flex-1 min-h-[180px] w-full bg-transparent text-xs leading-relaxed text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 resize-none focus:outline-none"
          />
        </div>

        {/* Footer Meta */}
        <div className="px-4 py-2 border-t border-zinc-100 dark:border-white/[0.06] flex items-center justify-between gap-2 text-[10.5px] text-zinc-400 dark:text-zinc-500 shrink-0">
          <span className="truncate">
            Edited by {selectedNote.updatedByName} · {formatNoteTime(selectedNote.updatedAtMs)}
          </span>
          <span className="font-mono tabular-nums shrink-0">
            {draftBody.length.toLocaleString()} / 20,000
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Header Bar */}
      <div
        className={`px-4 py-3 border-b flex items-center gap-2 shrink-0 ${
          isBlackSurface
            ? 'border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#08080b]'
            : 'border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/60 dark:bg-[#0A0B0E]/60'
        }`}
      >
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notes..."
            aria-label="Search notebook"
            className="w-full h-8 pl-8 pr-2.5 text-xs bg-white dark:bg-[#0B0C10] border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-zinc-900 dark:focus:border-white/30"
          />
        </div>
        {!isReadOnly && (
          <button
            type="button"
            disabled={creating}
            onClick={() => void handleNewNote()}
            className="h-8 inline-flex items-center justify-center gap-1 px-3 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 disabled:opacity-45 rounded-lg transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{creating ? 'Adding...' : 'New Note'}</span>
          </button>
        )}
      </div>

      {saveError && (
        <div
          role="alert"
          className="mx-4 mt-2.5 px-2.5 py-1.5 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-[11px] text-red-700 dark:text-red-300"
        >
          {saveError}
        </div>
      )}

      {/* Notes List */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {filteredNotes.length === 0 ? (
          <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center px-4">
            <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center mb-2.5">
              <BookOpen className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
            </div>
            <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
              {searchQuery.trim() ? 'No matching notes' : 'Shared notebook is empty'}
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 max-w-[230px]">
              {searchQuery.trim()
                ? 'Try a different keyword or clear the search.'
                : isReadOnly
                  ? 'Notes created by editors appear here in real time.'
                  : 'Capture specs, ideas, and meeting notes synced across your team.'}
            </p>
            {!searchQuery.trim() && !isReadOnly && (
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleNewNote()}
                className="mt-3 h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create first note</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
            {filteredNotes.map((note) => {
              const snippet = note.body.trim().replace(/\s+/g, ' ').slice(0, 96);
              return (
                <div
                  key={note.id}
                  className="group px-4 py-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03] flex items-start justify-between gap-2 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      lastSavedRef.current = null;
                      isDirtyRef.current = false;
                      setSelectedNoteId(note.id);
                    }}
                    className="flex-1 min-w-0 text-left space-y-1 cursor-pointer focus:outline-none"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {note.pinned && (
                        <Pin className="w-3 h-3 text-amber-500 shrink-0" />
                      )}
                      <span className="text-xs font-medium text-zinc-950 dark:text-zinc-100 truncate">
                        {note.title}
                      </span>
                    </div>
                    {snippet && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {snippet}
                      </p>
                    )}
                    <div className="text-[10.5px] text-zinc-400 dark:text-zinc-500 truncate">
                      {note.updatedByName} · {formatNoteTime(note.updatedAtMs)}
                    </div>
                  </button>

                  {!isReadOnly && (
                    <div className="flex items-center gap-0.5 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity pt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateNote(note.id, { pinned: !note.pinned })
                        }
                        title={note.pinned ? 'Unpin note' : 'Pin note'}
                        aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                        className={`p-1 rounded cursor-pointer ${
                          note.pinned
                            ? 'text-amber-500'
                            : 'text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteNote(note.id)}
                        title="Delete note"
                        aria-label="Delete note"
                        className="p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
