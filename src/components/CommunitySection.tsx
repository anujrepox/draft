import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowBigUp,
  Check,
  Code2,
  Copy,
  ExternalLink,
  MessageSquare,
  Plus,
  Search,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  CommunityPostRecord,
  CommunityReplyRecord,
  CommunityTopic,
  ProjectItem,
} from '../types';

interface CommunitySectionProps {
  posts: CommunityPostRecord[];
  postsLoading: boolean;
  likedPostIds: Set<string>;
  projects: ProjectItem[];
  user: User | null;
  isAdmin: boolean;
  darkSurface: 'default' | 'black';
  selectedProjectForModify: ProjectItem | null;
  attachedCodeSnippet: string;
  onClearAttachedSnippet: () => void;
  onBackToHome?: () => void;
  onOpenProject: (project: ProjectItem) => void;
  onSignIn: () => Promise<void>;
  onCreatePost: (payload: {
    topic: CommunityTopic;
    title: string;
    body: string;
    projectId: string;
    projectTitle: string;
    codeSnippet: string;
  }) => Promise<void>;
  onToggleLike: (post: CommunityPostRecord) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onCreateReply: (postId: string, body: string) => Promise<void>;
  onDeleteReply: (postId: string, replyId: string) => Promise<void>;
  onNotify: (message: string) => void;
}

const TOPICS: ('All' | CommunityTopic)[] = [
  'All',
  'Showcase',
  'Snippet',
  'Question',
  'Feedback',
];

const COMPOSER_TOPICS: CommunityTopic[] = [
  'Showcase',
  'Snippet',
  'Question',
  'Feedback',
];

function formatRelativeTime(ms: number): string {
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ms).toLocaleDateString();
}

function AuthorAvatar({
  name,
  photo,
  size = 'md',
}: {
  name: string;
  photo: string;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'sm' ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs';
  if (photo) {
    return (
      <img
        src={photo}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${dim} rounded-full object-cover border border-zinc-200 dark:border-white/15 shrink-0`}
      />
    );
  }
  return (
    <span
      className={`${dim} rounded-full bg-zinc-900 dark:bg-white/10 border border-zinc-200 dark:border-white/15 text-white dark:text-zinc-100 font-semibold flex items-center justify-center shrink-0`}
    >
      {(name || 'C').charAt(0).toUpperCase()}
    </span>
  );
}

interface PostCardProps {
  post: CommunityPostRecord;
  isLiked: boolean;
  isBlackSurface: boolean;
  user: User | null;
  isAdmin: boolean;
  linkedProject: ProjectItem | null;
  onOpenProject: (project: ProjectItem) => void;
  onSignIn: () => Promise<void>;
  onToggleLike: (post: CommunityPostRecord) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onCreateReply: (postId: string, body: string) => Promise<void>;
  onDeleteReply: (postId: string, replyId: string) => Promise<void>;
  onNotify: (message: string) => void;
}

const CommunityPostCard: React.FC<PostCardProps> = ({
  post,
  isLiked,
  isBlackSurface,
  user,
  isAdmin,
  linkedProject,
  onOpenProject,
  onSignIn,
  onToggleLike,
  onDeletePost,
  onCreateReply,
  onDeleteReply,
  onNotify,
}) => {
  const [repliesOpen, setRepliesOpen] = useState(false);
  const [replies, setReplies] = useState<CommunityReplyRecord[]>([]);
  const [repliesLoading, setRepliesLoading] = useState(false);
  const [replyInput, setReplyInput] = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [likePending, setLikePending] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [expandedBody, setExpandedBody] = useState(false);

  useEffect(() => {
    if (!repliesOpen) return;
    setRepliesLoading(true);
    const repliesQuery = query(
      collection(db, 'communityPosts', post.id, 'replies'),
      orderBy('createdAt', 'asc'),
    );
    const unsub = onSnapshot(
      repliesQuery,
      (snapshot) => {
        const list: CommunityReplyRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            postId: data.postId || post.id,
            authorId: data.authorId || '',
            authorName: data.authorName || 'Member',
            authorPhoto: data.authorPhoto || '',
            body: data.body || '',
            createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
            updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
          };
        });
        setReplies(list);
        setRepliesLoading(false);
      },
      (err) => {
        setRepliesLoading(false);
        handleFirestoreError(err, OperationType.LIST, `communityPosts/${post.id}/replies`);
      },
    );
    return () => unsub();
  }, [repliesOpen, post.id]);

  const canDeletePost = Boolean(
    user && user.emailVerified && (isAdmin || user.uid === post.authorId),
  );

  const handleLikeClick = async () => {
    if (!user) {
      await onSignIn();
      return;
    }
    if (likePending) return;
    setLikePending(true);
    try {
      await onToggleLike(post);
    } finally {
      setLikePending(false);
    }
  };

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyInput.trim();
    if (!trimmed) return;
    if (!user) {
      await onSignIn();
      return;
    }
    setReplySubmitting(true);
    try {
      await onCreateReply(post.id, trimmed.slice(0, 1500));
      setReplyInput('');
    } finally {
      setReplySubmitting(false);
    }
  };

  const handleShare = async () => {
    const shareText = `${post.title}\n\n${post.body.slice(0, 180)}${post.body.length > 180 ? '...' : ''}\n${window.location.origin}/#/community`;
    try {
      await navigator.clipboard.writeText(shareText);
      onNotify('Post summary copied to clipboard');
    } catch {
      onNotify('Unable to copy post');
    }
  };

  const cardSurface = isBlackSurface
    ? 'bg-white dark:bg-[#070709] border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/[0.15]'
    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700';

  const isLongBody = post.body.length > 420;
  const displayBody =
    isLongBody && !expandedBody ? `${post.body.slice(0, 420).trimEnd()}...` : post.body;

  return (
    <article className={`border rounded-xl transition-colors ${cardSurface}`}>
      <div className="flex">
        {/* Reddit-style Left Vote Rail */}
        <div className="hidden sm:flex flex-col items-center w-13 shrink-0 pt-5 pb-5 border-r border-zinc-200/70 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={handleLikeClick}
            disabled={likePending}
            aria-pressed={isLiked}
            aria-label={isLiked ? 'Remove upvote' : 'Upvote post'}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
              isLiked
                ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10'
                : 'text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <ArrowBigUp className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
          </button>
          <span
            className={`mt-1 text-xs font-semibold tabular-nums ${
              isLiked
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-zinc-600 dark:text-zinc-300'
            }`}
          >
            {post.likesCount}
          </span>
        </div>

        {/* Post Content */}
        <div className="flex-1 min-w-0 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <AuthorAvatar name={post.authorName} photo={post.authorPhoto} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap text-xs">
                  <span className="font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                    {post.authorName}
                  </span>
                  <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {post.topic}
                  </span>
                  <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-zinc-400 dark:text-zinc-500 tabular-nums">
                    {formatRelativeTime(post.createdAtMs)}
                  </span>
                </div>
                {post.projectId !== 'none' && post.projectTitle && (
                  <div className="mt-0.5">
                    {linkedProject ? (
                      <button
                        type="button"
                        onClick={() => onOpenProject(linkedProject)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        <span>Template: {post.projectTitle}</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Template: {post.projectTitle}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {canDeletePost && (
              <button
                type="button"
                disabled={deletingPost}
                onClick={async () => {
                  setDeletingPost(true);
                  try {
                    await onDeletePost(post.id);
                  } finally {
                    setDeletingPost(false);
                  }
                }}
                aria-label="Delete post"
                title="Delete post"
                className="p-1.5 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <h3 className="mt-3 text-base font-semibold text-zinc-950 dark:text-zinc-50 leading-snug text-balance">
            {post.title}
          </h3>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">
            {displayBody}
          </p>
          {isLongBody && (
            <button
              type="button"
              onClick={() => setExpandedBody((v) => !v)}
              className="mt-1 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
            >
              {expandedBody ? 'Show less' : 'Read more'}
            </button>
          )}

          {post.codeSnippet && (
            <div className="mt-4 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-950 overflow-hidden">
              <div className="px-3.5 py-2 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-zinc-900/70">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-400">
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Code Snippet</span>
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(post.codeSnippet);
                      setCopiedSnippet(true);
                      onNotify('Snippet copied to clipboard');
                      window.setTimeout(() => setCopiedSnippet(false), 1800);
                    } catch {
                      onNotify('Clipboard copy blocked — press Ctrl/Cmd + C');
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 hover:text-white cursor-pointer"
                >
                  {copiedSnippet ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3.5 text-xs font-mono text-zinc-200 overflow-x-auto max-h-64 leading-relaxed scroll-smooth">
                <code>{post.codeSnippet}</code>
              </pre>
            </div>
          )}

          {/* Action Strip */}
          <div className="mt-4 pt-3 border-t border-zinc-200/70 dark:border-white/[0.06] flex items-center gap-4 text-xs">
            <button
              type="button"
              onClick={handleLikeClick}
              disabled={likePending}
              aria-pressed={isLiked}
              className={`sm:hidden inline-flex items-center gap-1.5 px-2 py-1 rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                isLiked
                  ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
              }`}
            >
              <ArrowBigUp className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              <span className="tabular-nums">{post.likesCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setRepliesOpen((v) => !v)}
              aria-expanded={repliesOpen}
              className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 sm:ml-0 rounded-md font-medium transition-colors cursor-pointer ${
                repliesOpen
                  ? 'text-zinc-950 dark:text-white bg-zinc-100 dark:bg-white/[0.06]'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                {post.repliesCount} {post.repliesCount === 1 ? 'Comment' : 'Comments'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
          </div>

          {/* Threaded Comments */}
          {repliesOpen && (
            <div className="mt-4 pt-4 border-t border-zinc-200/70 dark:border-white/[0.06] space-y-4">
              <form onSubmit={handleReplySubmit} className="flex items-center gap-2.5">
                <AuthorAvatar
                  name={user?.displayName || user?.email || 'G'}
                  photo={user?.photoURL || ''}
                  size="sm"
                />
                <input
                  type="text"
                  maxLength={1500}
                  value={replyInput}
                  onChange={(e) => setReplyInput(e.target.value)}
                  placeholder={user ? 'Write a comment...' : 'Sign in to comment...'}
                  className={`flex-1 px-3 py-2 text-xs rounded-lg border text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-500 dark:focus:border-white/30 ${
                    isBlackSurface
                      ? 'bg-zinc-50 dark:bg-black border-zinc-200 dark:border-white/[0.1]'
                      : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800'
                  }`}
                />
                <button
                  type="submit"
                  disabled={replySubmitting || (!replyInput.trim() && Boolean(user))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <Send className="w-3 h-3" />
                  <span>{user ? (replySubmitting ? 'Posting...' : 'Comment') : 'Sign in'}</span>
                </button>
              </form>

              {repliesLoading ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Loading comments...</p>
              ) : replies.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No comments yet. Be the first to reply.
                </p>
              ) : (
                <div className="space-y-3 pl-2.5 sm:pl-3.5 border-l border-zinc-200/80 dark:border-white/[0.08]">
                  {replies.map((reply) => {
                    const canDeleteReply = Boolean(
                      user &&
                        user.emailVerified &&
                        (isAdmin || user.uid === reply.authorId || user.uid === post.authorId),
                    );
                    return (
                      <div key={reply.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <AuthorAvatar
                              name={reply.authorName}
                              photo={reply.authorPhoto}
                              size="sm"
                            />
                            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {reply.authorName}
                            </span>
                            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                              · {formatRelativeTime(reply.createdAtMs)}
                            </span>
                          </div>
                          {canDeleteReply && (
                            <button
                              type="button"
                              onClick={() => onDeleteReply(post.id, reply.id)}
                              aria-label="Delete comment"
                              className="p-1 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <p className="pl-8 text-xs sm:text-[13px] text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">
                          {reply.body}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
};

export const CommunitySection: React.FC<CommunitySectionProps> = ({
  posts,
  postsLoading,
  likedPostIds,
  projects,
  user,
  isAdmin,
  darkSurface,
  selectedProjectForModify,
  attachedCodeSnippet,
  onClearAttachedSnippet,
  onOpenProject,
  onSignIn,
  onCreatePost,
  onToggleLike,
  onDeletePost,
  onCreateReply,
  onDeleteReply,
  onNotify,
}) => {
  const isBlackSurface = darkSurface === 'black';

  const [composerOpen, setComposerOpen] = useState(
    Boolean(selectedProjectForModify || attachedCodeSnippet),
  );
  const [topicFilter, setTopicFilter] = useState<'All' | CommunityTopic>('All');
  const [sortBy, setSortBy] = useState<'latest' | 'top'>('latest');
  const [searchQuery, setSearchQuery] = useState('');

  // Composer state
  const [topic, setTopic] = useState<CommunityTopic>(
    attachedCodeSnippet ? 'Snippet' : 'Showcase',
  );
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [projectId, setProjectId] = useState<string>(
    selectedProjectForModify?.id || 'none',
  );
  const [codeSnippet, setCodeSnippet] = useState(attachedCodeSnippet || '');
  const [showSnippetInput, setShowSnippetInput] = useState(Boolean(attachedCodeSnippet));
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (selectedProjectForModify || attachedCodeSnippet) {
      setComposerOpen(true);
      if (selectedProjectForModify) {
        setProjectId(selectedProjectForModify.id);
      }
      if (attachedCodeSnippet) {
        setCodeSnippet(attachedCodeSnippet.slice(0, 20000));
        setShowSnippetInput(true);
        setTopic('Snippet');
      }
    }
  }, [selectedProjectForModify, attachedCodeSnippet]);

  useEffect(() => {
    if (!composerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setComposerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [composerOpen]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = posts.filter((post) => {
      if (topicFilter !== 'All' && post.topic !== topicFilter) return false;
      if (
        q &&
        !post.title.toLowerCase().includes(q) &&
        !post.body.toLowerCase().includes(q) &&
        !post.authorName.toLowerCase().includes(q) &&
        !post.projectTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    if (sortBy === 'top') {
      return [...list].sort(
        (a, b) => b.likesCount - a.likesCount || b.createdAtMs - a.createdAtMs,
      );
    }
    return [...list].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [posts, topicFilter, sortBy, searchQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!user) {
      await onSignIn();
      return;
    }
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (cleanTitle.length < 3 || cleanTitle.length > 120) {
      setErrorMsg('Headline must be between 3 and 120 characters.');
      return;
    }
    if (cleanBody.length < 10 || cleanBody.length > 3000) {
      setErrorMsg('Message must be between 10 and 3,000 characters.');
      return;
    }

    const matched = projects.find((p) => p.id === projectId);
    const cleanProjectId = matched ? matched.id : 'none';
    const cleanProjectTitle = matched ? matched.title.slice(0, 100) : '';

    setSubmitting(true);
    try {
      await onCreatePost({
        topic,
        title: cleanTitle,
        body: cleanBody,
        projectId: cleanProjectId,
        projectTitle: cleanProjectTitle,
        codeSnippet: showSnippetInput ? codeSnippet.trim().slice(0, 20000) : '',
      });
      setTitle('');
      setBody('');
      setProjectId('none');
      setCodeSnippet('');
      setShowSnippetInput(false);
      setComposerOpen(false);
      onClearAttachedSnippet();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to publish post.');
    } finally {
      setSubmitting(false);
    }
  };

  const surfaceCard = isBlackSurface
    ? 'bg-white dark:bg-[#070709] border-zinc-200 dark:border-white/[0.08]'
    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800';

  const inputSurface = isBlackSurface
    ? 'bg-zinc-50 dark:bg-black border-zinc-200 dark:border-white/[0.1] text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500'
    : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500';

  return (
    <section id="community" className="max-w-4xl mx-auto px-6 py-10">
      {/* Header Row — Single Create Post CTA on Top Right */}
      <div className="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-robotic text-2xl sm:text-3xl font-extrabold tracking-[0.02em] text-zinc-950 dark:text-zinc-50">
            Community
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            Share builds, code snippets, questions, and feedback.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setComposerOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create Post</span>
        </button>
      </div>

      {/* Unified Filter, Search & Sort Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 border-b border-zinc-200/80 dark:border-white/[0.08] pb-3 mb-5">
        <div className="flex items-center gap-5 overflow-x-auto">
          {TOPICS.map((t) => {
            const active = topicFilter === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTopicFilter(t)}
                className={`pb-3 -mb-3.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                {t}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 md:w-56">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="community-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search posts..."
              className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-zinc-500 dark:focus:border-white/30 ${inputSurface}`}
            />
          </div>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-white/[0.05] border border-zinc-200/80 dark:border-white/[0.08] shrink-0">
            <button
              type="button"
              onClick={() => setSortBy('latest')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                sortBy === 'latest'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              Latest
            </button>
            <button
              type="button"
              onClick={() => setSortBy('top')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                sortBy === 'top'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              Top
            </button>
          </div>
        </div>
      </div>

      {/* Feed Stream */}
      <div className="space-y-3">
        {postsLoading ? (
          <div className={`border rounded-xl p-12 text-center text-xs text-zinc-500 dark:text-zinc-400 ${surfaceCard}`}>
            Loading community feed...
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className={`border rounded-xl p-12 text-center space-y-2 ${surfaceCard}`}>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {posts.length === 0 ? 'No posts yet' : 'No matching posts found'}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              {posts.length === 0
                ? 'Use Create Post in the top right to start the first discussion.'
                : 'Try another topic tab or clear your search query.'}
            </p>
          </div>
        ) : (
          filteredPosts.map((post) => {
            const linkedProject =
              post.projectId !== 'none'
                ? projects.find((p) => p.id === post.projectId) || null
                : null;
            return (
              <CommunityPostCard
                key={post.id}
                post={post}
                isLiked={likedPostIds.has(post.id)}
                isBlackSurface={isBlackSurface}
                user={user}
                isAdmin={isAdmin}
                linkedProject={linkedProject}
                onOpenProject={onOpenProject}
                onSignIn={onSignIn}
                onToggleLike={onToggleLike}
                onDeletePost={onDeletePost}
                onCreateReply={onCreateReply}
                onDeleteReply={onDeleteReply}
                onNotify={onNotify}
              />
            );
          })
        )}
      </div>

      {/* Clean Create Post Modal */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create post"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setComposerOpen(false);
            }
          }}
        >
          <form
            onSubmit={handleSubmit}
            className={`w-full max-w-xl border rounded-2xl shadow-2xl overflow-hidden animate-ui-pop ${surfaceCard}`}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AuthorAvatar
                  name={user?.displayName || user?.email || 'G'}
                  photo={user?.photoURL || ''}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                    {user ? user.displayName || user.email?.split('@')[0] : 'Sign in to post'}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    New Community Post
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close post composer"
                className="p-1.5 text-zinc-400 hover:text-zinc-950 dark:hover:text-white rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!user && (
              <div className="px-5 py-3 bg-zinc-50 dark:bg-white/[0.03] border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3">
                <span className="text-xs text-zinc-600 dark:text-zinc-300">
                  Sign in with Google to publish posts and comments.
                </span>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-3 py-1.5 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Sign in
                </button>
              </div>
            )}

            {/* Writing Area */}
            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
              {errorMsg && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200/80 dark:border-white/[0.07] w-fit max-w-full overflow-x-auto">
                {COMPOSER_TOPICS.map((t) => {
                  const active = topic === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTopic(t)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-xs'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Post title..."
                className="w-full bg-transparent border-0 border-b border-zinc-200/80 dark:border-white/[0.08] pb-2.5 text-base font-semibold text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-500 dark:focus:border-white/30"
              />

              <textarea
                rows={5}
                required
                minLength={10}
                maxLength={3000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write your post..."
                className="w-full bg-transparent border-0 resize-none text-sm text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none leading-relaxed"
              />

              {showSnippetInput && (
                <div className="rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-black overflow-hidden">
                  <div className="px-3.5 py-2 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Code Snippet</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSnippetInput(false);
                        setCodeSnippet('');
                        onClearAttachedSnippet();
                      }}
                      className="text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    maxLength={20000}
                    value={codeSnippet}
                    onChange={(e) => setCodeSnippet(e.target.value)}
                    placeholder="Paste HTML, CSS, or JavaScript..."
                    className="w-full p-3.5 bg-transparent text-xs font-mono text-zinc-900 dark:text-zinc-200 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none resize-y"
                  />
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-zinc-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-zinc-50/70 dark:bg-white/[0.02]">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowSnippetInput((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    showSnippetInput
                      ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-white/10 dark:text-white dark:border-white/20'
                      : 'text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-white/[0.1] hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Code</span>
                </button>

                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  aria-label="Link template (optional)"
                  className={`max-w-[190px] px-2.5 py-1.5 text-xs rounded-lg border focus:outline-none cursor-pointer ${inputSurface}`}
                >
                  <option value="none">No template linked</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="px-3.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !user}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Send className="w-3 h-3" />
                  <span>{submitting ? 'Posting...' : 'Publish'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
