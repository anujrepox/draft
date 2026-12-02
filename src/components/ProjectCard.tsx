import React, { useEffect, useMemo, useState } from 'react';
import { Code2, Download, Check, Lock, Trash2 } from 'lucide-react';
import { ProjectItem } from '../types';
import { buildPreviewSrcDoc, formatPrice } from '../utils/zipDownload';

interface ProjectCardProps {
  project: ProjectItem;
  isOwned: boolean;
  canDelete?: boolean;
  onDelete?: (project: ProjectItem) => Promise<void> | void;
  onInspect: (project: ProjectItem, startInEditor?: boolean) => void;
  onOpenInWorkspace?: (project: ProjectItem) => void;
  onDownloadOrBuy: (project: ProjectItem) => void;
}

function formatCompactCount(count: number): string {
  const safe = Math.max(0, Math.floor(count));
  if (safe >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(safe >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  }
  if (safe >= 1_000) {
    return `${(safe / 1_000).toFixed(safe >= 10_000 ? 0 : 1).replace(/\.0$/, '')}k`;
  }
  return safe.toLocaleString();
}

function formatLastUpdated(tsMs: number): string {
  if (!tsMs || !Number.isFinite(tsMs)) return 'Recently';
  const diffMs = Math.max(0, Date.now() - tsMs);
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
  return new Date(tsMs).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const ProjectCard: React.FC<ProjectCardProps> = ({
  project,
  isOwned,
  canDelete = false,
  onDelete,
  onInspect,
  onOpenInWorkspace,
  onDownloadOrBuy,
}) => {
  const [imgError, setImgError] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [project.coverImage]);

  const miniatureDoc = useMemo(() => {
    if (project.coverImage && !imgError) return '';
    return buildPreviewSrcDoc(project.htmlCode, project.cssCode, '');
  }, [project.coverImage, project.htmlCode, project.cssCode, imgError]);

  const isFree = project.priceCents === 0;
  const canDownloadDirectly = isFree || isOwned;
  const viewsCount = typeof project.viewsCount === 'number' ? project.viewsCount : 0;
  const downloadsCount = typeof project.downloadsCount === 'number' ? project.downloadsCount : 0;
  const lastUpdatedLabel = formatLastUpdated(project.updatedAtMs);
  const exactUpdatedTitle = project.updatedAtMs
    ? `Last updated ${new Date(project.updatedAtMs).toLocaleString()}`
    : 'Last updated date unavailable';

  return (
    <article className="group flex flex-col bg-white dark:bg-zinc-900/90 border border-zinc-200/90 dark:border-zinc-800/90 rounded-xl overflow-hidden transition-colors duration-150 hover:border-zinc-300 dark:hover:border-zinc-700">
      <button
        type="button"
        onClick={() => onInspect(project, false)}
        className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-950 border-b border-zinc-100 dark:border-zinc-800/80 text-left focus-visible:outline-2 focus-visible:outline-blue-600 cursor-pointer"
        aria-label={`Preview ${project.title}`}
      >
        {project.coverImage && !imgError ? (
          <img
            src={project.coverImage}
            alt={`${project.title} preview`}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="relative h-full w-full overflow-hidden bg-white dark:bg-zinc-950">
            <iframe
              title={`${project.title} miniature preview`}
              srcDoc={miniatureDoc}
              sandbox=""
              tabIndex={-1}
              className="pointer-events-none origin-top-left border-0"
              style={{
                width: '1280px',
                height: '800px',
                transform: 'scale(0.32)',
              }}
            />
          </div>
        )}
      </button>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate font-medium text-zinc-600 dark:text-zinc-300">
              {project.category}
            </span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
              /
            </span>
            <span className="truncate">{project.stackLabel}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isOwned && !isFree && (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                <Check className="w-3 h-3" />
                Licensed
              </span>
            )}
            {canDelete && onDelete && (
              confirmingDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={async () => {
                      setDeleting(true);
                      try {
                        await onDelete(project);
                      } finally {
                        setDeleting(false);
                        setConfirmingDelete(false);
                      }
                    }}
                    className="px-2 py-0.5 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer disabled:opacity-50"
                  >
                    {deleting ? 'Removing...' : 'Delete'}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmingDelete(false)}
                    className="px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  aria-label={`Remove ${project.title}`}
                  title="Remove project from catalog"
                  className="p-1 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )
            )}
          </div>
        </div>

        <h3 className="font-display text-[17px] font-semibold text-zinc-950 dark:text-zinc-50 tracking-tight leading-snug mb-1.5">
          <button
            type="button"
            onClick={() => onInspect(project, false)}
            className="text-left hover:text-blue-700 dark:hover:text-blue-400 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 rounded cursor-pointer"
          >
            {project.title}
          </button>
        </h3>

        <p className="text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400 line-clamp-2 mb-4 flex-1">
          {project.summary}
        </p>

        {/* Unboxed Tabular Statistics Row */}
        <dl
          aria-label="Project statistics"
          className="grid grid-cols-3 gap-3 pt-3 pb-3.5 border-t border-zinc-100 dark:border-zinc-800/80"
        >
          <div className="min-w-0" title={`${viewsCount.toLocaleString()} views`}>
            <dt className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
              Views
            </dt>
            <dd className="mt-0.5 font-mono text-xs font-medium tabular-nums text-zinc-900 dark:text-zinc-200 truncate">
              {formatCompactCount(viewsCount)}
            </dd>
          </div>

          <div className="min-w-0" title={`${downloadsCount.toLocaleString()} downloads`}>
            <dt className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
              Downloads
            </dt>
            <dd className="mt-0.5 font-mono text-xs font-medium tabular-nums text-zinc-900 dark:text-zinc-200 truncate">
              {formatCompactCount(downloadsCount)}
            </dd>
          </div>

          <div className="min-w-0" title={exactUpdatedTitle}>
            <dt className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
              Last Updated
            </dt>
            <dd className="mt-0.5 font-mono text-xs font-medium tabular-nums text-zinc-900 dark:text-zinc-200 truncate">
              {lastUpdatedLabel}
            </dd>
          </div>
        </dl>

        <div className="pt-3.5 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-3">
          <span className="font-mono text-sm font-medium tabular-nums text-zinc-950 dark:text-zinc-100">
            {formatPrice(project.priceCents)}
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                canDownloadDirectly && onOpenInWorkspace
                  ? onOpenInWorkspace(project)
                  : onInspect(project, true)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
              <span>{canDownloadDirectly && onOpenInWorkspace ? 'Open in Workspace' : 'Inspect Code'}</span>
            </button>

            <button
              type="button"
              onClick={() => onDownloadOrBuy(project)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {canDownloadDirectly ? (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Buy</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
