import React, { useMemo, useState } from 'react';
import { Code2, Download, Check, Lock } from 'lucide-react';
import { ProjectItem } from '../types';
import { buildPreviewSrcDoc, formatPrice } from '../utils/zipDownload';

interface ProjectCardProps {
  project: ProjectItem;
  isOwned: boolean;
  onInspect: (project: ProjectItem, startInEditor?: boolean) => void;
  onOpenInWorkspace?: (project: ProjectItem) => void;
  onDownloadOrBuy: (project: ProjectItem) => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({
  project,
  isOwned,
  onInspect,
  onOpenInWorkspace,
  onDownloadOrBuy,
}) => {
  const [imgError, setImgError] = useState(false);

  const miniatureDoc = useMemo(() => {
    if (project.coverImage && !imgError) return '';
    return buildPreviewSrcDoc(project.htmlCode, project.cssCode, '');
  }, [project.coverImage, project.htmlCode, project.cssCode, imgError]);

  const isFree = project.priceCents === 0;
  const canDownloadDirectly = isFree || isOwned;

  return (
    <article className="group flex flex-col bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden transition-transform duration-150 hover:-translate-y-0.5">
      <button
        type="button"
        onClick={() => onInspect(project, false)}
        className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-950 text-left focus-visible:outline-2 focus-visible:outline-blue-600"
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
                height: '960px',
                transform: 'scale(0.32)',
              }}
            />
          </div>
        )}
      </button>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-2">
          <span>{project.category}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{project.stackLabel}</span>
          {isOwned && !isFree && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                <Check className="w-3 h-3" />
                Licensed
              </span>
            </>
          )}
        </div>

        <h3 className="text-lg font-semibold text-zinc-950 dark:text-zinc-100 tracking-tight mb-1.5">
          <button
            type="button"
            onClick={() => onInspect(project, false)}
            className="text-left hover:text-blue-700 dark:hover:text-blue-400 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
          >
            {project.title}
          </button>
        </h3>

        <p className="text-sm text-zinc-600 dark:text-zinc-400 line-clamp-2 mb-5 flex-1">
          {project.summary}
        </p>

        <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>{canDownloadDirectly && onOpenInWorkspace ? 'Open in Workspace' : 'Preview & Code'}</span>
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
                  <span>Buy {formatPrice(project.priceCents)}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
