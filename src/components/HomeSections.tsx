import React, { useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Code2,
  FolderTree,
  Terminal,
} from 'lucide-react';

export type AppRoutePage = 'home' | 'workspace' | 'projects' | 'community' | 'publish';

interface HomeSectionsProps {
  darkSurface: 'default' | 'black';
  projectCount: number;
  wordmark?: React.ReactNode;
  onNavigate: (page: AppRoutePage) => void;
}

type FeatureCategory = 'all' | 'build' | 'collaborate' | 'ship';

interface FeatureDirectoryItem {
  id: string;
  category: Exclude<FeatureCategory, 'all'>;
  categoryLabel: string;
  title: string;
  description: string;
  actionLabel: string;
  targetPage: AppRoutePage;
}

const FEATURE_DIRECTORY: FeatureDirectoryItem[] = [
  {
    id: 'code-editor',
    category: 'build',
    categoryLabel: 'Editor & Files',
    title: 'Multi-Language Code Editor',
    description:
      'Edit HTML, CSS, JavaScript, TypeScript, Python, C++, JSON, and .env files in tabs with syntax highlighting, Find & Replace, and file filtering.',
    actionLabel: 'Open Workspace',
    targetPage: 'workspace',
  },
  {
    id: 'tree-map',
    category: 'build',
    categoryLabel: 'Editor & Files',
    title: 'Visual Tree Map',
    description:
      'View folders and files as an interactive node map, move or swap items directly, and keep relative HTML, CSS, and JS links updated.',
    actionLabel: 'Open Workspace',
    targetPage: 'workspace',
  },
  {
    id: 'bulk-structure',
    category: 'build',
    categoryLabel: 'Editor & Files',
    title: 'Bulk Create Structure',
    description:
      'Paste file paths or an indented directory outline, verify the preview tree, and create nested folders and files in one pass.',
    actionLabel: 'Open Workspace',
    targetPage: 'workspace',
  },
  {
    id: 'live-preview',
    category: 'build',
    categoryLabel: 'Editor & Files',
    title: 'Live Preview, Local Server & 3D Viewport',
    description:
      'Switch between Preview, Code, and Split views with desktop/phone framing, built-in terminal, local server, and .glb 3D inspection.',
    actionLabel: 'Open Workspace',
    targetPage: 'workspace',
  },
  {
    id: 'site-audit',
    category: 'build',
    categoryLabel: 'Testing & Security',
    title: 'Full-Site Test & Gemini AI Audit',
    description:
      'Scan all workspace files for syntax errors, broken asset links, exposed secrets, XSS sinks, and bugs with an itemized AI summary.',
    actionLabel: 'Open Workspace',
    targetPage: 'workspace',
  },
  {
    id: 'collab-rooms',
    category: 'collaborate',
    categoryLabel: 'Collaboration',
    title: 'Shared Rooms & Invite Codes',
    description:
      'Start a room with an invite URL or short code, require admin approval when needed, see who is viewing each file, and save local copies.',
    actionLabel: 'Open Workspace',
    targetPage: 'workspace',
  },
  {
    id: 'code-swap-community',
    category: 'collaborate',
    categoryLabel: 'Collaboration',
    title: 'Code Swap & Community Hub',
    description:
      'Compare code diffs cleanly during reviews or share project snippets in the Community section for feedback and custom edits.',
    actionLabel: 'Visit Community',
    targetPage: 'community',
  },
  {
    id: 'github-deploy',
    category: 'ship',
    categoryLabel: 'Shipping',
    title: 'Push to GitHub & Cloud Hosting',
    description:
      'Commit workspace files straight to an existing repository, initialize a new repo with GitHub Pages, or deploy to Cloudflare, Vercel, and Netlify.',
    actionLabel: 'Publish Project',
    targetPage: 'publish',
  },
  {
    id: 'catalog-workbench',
    category: 'ship',
    categoryLabel: 'Shipping',
    title: 'Project Catalog, History & ZIP Export',
    description:
      'Inspect projects in the Workbench before opening, publish templates to the catalog, revert saved revisions, or export clean .zip bundles.',
    actionLabel: 'Browse Projects',
    targetPage: 'projects',
  },
];

interface ScreenshotFrameProps {
  src: string;
  alt: string;
  fallbackLabel: string;
  fallbackIcon: React.ReactNode;
  className?: string;
  imgClassName?: string;
}

const ScreenshotFrame: React.FC<ScreenshotFrameProps> = ({
  src,
  alt,
  fallbackLabel,
  fallbackIcon,
  className = '',
  imgClassName = 'w-full h-auto block select-none',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`w-full aspect-[16/9] rounded-xl border border-slate-200 dark:border-white/[0.1] bg-[#070709] flex flex-col items-center justify-center gap-3 text-zinc-400 p-6 ${className}`}
      >
        <div className="w-10 h-10 rounded-lg border border-white/[0.12] bg-white/[0.04] flex items-center justify-center text-sky-400">
          {fallbackIcon}
        </div>
        <span className="text-xs font-medium text-zinc-300">{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl overflow-hidden border border-slate-200/90 dark:border-white/[0.11] bg-[#050507] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.65)] ${className}`}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className={imgClassName}
      />
    </div>
  );
};

export const HomeSections: React.FC<HomeSectionsProps> = ({
  darkSurface,
  projectCount,
  wordmark,
  onNavigate,
}) => {
  const [activeCategory, setActiveCategory] = useState<FeatureCategory>('all');

  const panelSurface =
    darkSurface === 'black'
      ? 'bg-white dark:bg-[#050507] border-slate-200/90 dark:border-white/[0.09]'
      : 'bg-white dark:bg-[#08090D] border-slate-200/90 dark:border-white/[0.09]';

  const visibleFeatures =
    activeCategory === 'all'
      ? FEATURE_DIRECTORY
      : FEATURE_DIRECTORY.filter((item) => item.category === activeCategory);

  return (
    <div className="relative z-10 w-full bg-[#F8FAFC] dark:bg-black border-t border-slate-200/80 dark:border-white/[0.07]">
      {/* About Section */}
      <section
        id="about"
        aria-labelledby="about-heading"
        className="scroll-mt-14 max-w-6xl mx-auto px-6 py-20 sm:py-24"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-end mb-10">
          <div className="lg:col-span-7">
            <p className="text-xs font-medium text-blue-700 dark:text-sky-400 mb-3">
              About LostAtom
            </p>
            <h2
              id="about-heading"
              className="font-display text-3xl sm:text-[38px] font-semibold tracking-tight leading-[1.12] text-slate-950 dark:text-white text-balance"
            >
              From source files to live deployment in one browser workspace.
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="text-[15px] leading-[1.68] text-slate-600 dark:text-zinc-400">
              LostAtom brings multi-file code editing, live responsive preview, a working shell
              terminal, team collaboration rooms, and GitHub publishing together so you can build
              and ship web projects directly in your browser.
            </p>
          </div>
        </div>

        {/* Full-Width Workspace Screenshot */}
        <ScreenshotFrame
          src="/assets/aistudio/image_35758817.png"
          alt="LostAtom workspace showing the multi-file explorer, Preview/Code/Split switcher, Local Server toggle, Terminal trigger, Collaboration, Export, and Publish controls"
          fallbackLabel="LostAtom Workspace Preview"
          fallbackIcon={<Code2 className="w-5 h-5" />}
        />

        {/* Four Core Pillars */}
        <div className="mt-10 pt-8 border-t border-slate-200/90 dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
          <div>
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              Multi-File Explorer
            </h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
              Manage HTML, CSS, JavaScript, Python, C++, JSON, .env, and static assets inside one
              filterable project tree.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              Live Preview &amp; Local Server
            </h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
              Check desktop, tablet, and phone viewports side by side with zoom controls, code
              splitting, and a local runtime server.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              Shared Team Rooms
            </h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
              Open live collaboration sessions with invite links or short room codes, admin
              approval controls, and local snapshot saving.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              {projectCount > 0 ? `${projectCount} Catalog Templates` : 'Catalog, GitHub & Export'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
              Push updates to GitHub, deploy to Cloudflare Pages or Vercel, publish to the catalog,
              or download clean .zip bundles.
            </p>
          </div>
        </div>
      </section>

      {/* Workspace Walkthroughs */}
      <section
        id="features"
        aria-labelledby="features-heading"
        className="scroll-mt-14 border-t border-slate-200/80 dark:border-white/[0.07] py-20 sm:py-24"
      >
        <div className="max-w-6xl mx-auto px-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-16">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-blue-700 dark:text-sky-400 mb-3">
                Workspace Tools
              </p>
              <h2
                id="features-heading"
                className="font-display text-3xl sm:text-4xl font-semibold tracking-tight leading-[1.14] text-slate-950 dark:text-white text-balance"
              >
                Inside every part of the studio.
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-sm leading-relaxed">
              Each view below comes straight from the working editor—code tabs, tree mapping, bulk
              scaffolding, live rooms, and repository pushes.
            </p>
          </div>

          <div className="space-y-16 sm:space-y-20">
            {/* Code Editor */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-5 space-y-4">
                <p className="text-xs font-medium text-blue-700 dark:text-sky-400">
                  Code &amp; Terminal
                </p>
                <h3 className="font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
                  Tabbed editing across languages
                </h3>
                <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                  Edit HTML, CSS, JavaScript, Python, C++, JSON, and environment files in open tabs
                  with automatic language detection, file search, line and character telemetry, and
                  one-click access to the built-in shell terminal.
                </p>
                <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                  Switch immediately between Preview, Code, and Split layouts while active
                  collaborators see your room status and changes live.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('workspace')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    <span>Open Code Editor</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7">
                <ScreenshotFrame
                  src="/assets/aistudio/image_79790d8d.png"
                  alt="LostAtom code editor view with multi-file tabs, syntax highlighting, live collaboration indicator, and terminal button"
                  fallbackLabel="Multi-Language Code Editor"
                  fallbackIcon={<Terminal className="w-5 h-5" />}
                />
              </div>
            </div>

            {/* Interactive Tree Map */}
            <div className="pt-16 border-t border-slate-200/80 dark:border-white/[0.07] grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-7 order-2 lg:order-1">
                <ScreenshotFrame
                  src="/assets/aistudio/image_09ffd75b.png"
                  alt="LostAtom interactive Tree Map modal showing connected project nodes, search bar, Move/Swap modes, and link updating"
                  fallbackLabel="Interactive Tree Map"
                  fallbackIcon={<FolderTree className="w-5 h-5" />}
                />
              </div>

              <div className="lg:col-span-5 order-1 lg:order-2 space-y-4">
                <p className="text-xs font-medium text-blue-700 dark:text-sky-400">
                  Project Structure
                </p>
                <h3 className="font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
                  Interactive Tree Map
                </h3>
                <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                  Inspect folders and files on a zoomable node canvas. Search files directly, toggle
                  between Move and Swap modes, add new files or folders in place, and update
                  relative HTML, CSS, and script references automatically when paths change.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('workspace')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    <span>Explore Tree Map</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Bulk Create Structure */}
            <div className="pt-16 border-t border-slate-200/80 dark:border-white/[0.07] grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-5 space-y-4">
                <p className="text-xs font-medium text-blue-700 dark:text-sky-400">Scaffolding</p>
                <h3 className="font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
                  Create full folder trees at once
                </h3>
                <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                  Paste file paths or an indented directory outline on the left, target the project
                  root or a nested folder, and verify the live tree preview on the right before
                  generating every folder and file together.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('workspace')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    <span>Scaffold in Workspace</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7">
                <ScreenshotFrame
                  src="/assets/aistudio/image_d788129e.png"
                  alt="LostAtom Bulk Create Structure modal with path paste editor on the left and live folder tree preview on the right"
                  fallbackLabel="Bulk Create Structure"
                  fallbackIcon={<FolderTree className="w-5 h-5" />}
                />
              </div>
            </div>

            {/* Side-by-Side Collaboration & Push to GitHub */}
            <div className="pt-16 border-t border-slate-200/80 dark:border-white/[0.07] grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <article
                className={`lg:col-span-6 rounded-xl border p-6 sm:p-7 flex flex-col justify-between gap-6 ${panelSurface}`}
              >
                <div className="space-y-3">
                  <p className="text-xs font-medium text-blue-700 dark:text-sky-400">
                    Team Sessions
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
                    Live collaboration rooms
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                    Share an invite link or short room code, require admin approval for guests,
                    monitor who is viewing which file, and save a local snapshot or end the session
                    anytime.
                  </p>
                </div>

                <div className="flex flex-col gap-5">
                  <ScreenshotFrame
                    src="/assets/aistudio/image_1a9a5dd2.png"
                    alt="LostAtom Collaboration modal displaying invite code MQW-HJ7, copy link control, admin approval toggle, and active team roster"
                    fallbackLabel="Live Collaboration Room"
                    fallbackIcon={<Code2 className="w-5 h-5" />}
                    className="bg-[#09090B] flex justify-center p-4 sm:p-5 shadow-none"
                    imgClassName="w-full max-w-[390px] h-auto rounded-lg border border-white/[0.08] block select-none"
                  />
                  <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-zinc-400">
                      Team roster · Change history · Join code
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('workspace')}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Start Room</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>

              <article
                className={`lg:col-span-6 rounded-xl border p-6 sm:p-7 flex flex-col justify-between gap-6 ${panelSurface}`}
              >
                <div className="space-y-3">
                  <p className="text-xs font-medium text-blue-700 dark:text-sky-400">
                    Repositories &amp; Hosting
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
                    Push to GitHub or deploy to the edge
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                    Connect GitHub to commit workspace files directly to an existing repo or create
                    a new repository with GitHub Pages, or ship builds to Cloudflare Pages, Vercel,
                    and Netlify.
                  </p>
                </div>

                <div className="flex flex-col gap-5">
                  <ScreenshotFrame
                    src="/assets/aistudio/image_313915cb.png"
                    alt="LostAtom Push to GitHub dialog showing repository commit and GitHub Pages initialization options"
                    fallbackLabel="Push to GitHub"
                    fallbackIcon={<BookmarkPlus className="w-5 h-5" />}
                    className="bg-[#09090B] flex items-center justify-center p-4 sm:p-6 min-h-[260px] shadow-none"
                    imgClassName="w-full max-w-[440px] h-auto rounded-lg border border-white/[0.08] block select-none"
                  />
                  <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-zinc-400">
                      GitHub · Cloudflare · Vercel · Netlify
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('publish')}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Publish Project</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            </div>
          </div>

          {/* Complete Feature Directory */}
          <div className="mt-20 pt-14 border-t border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
              <div>
                <h3 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
                  All features
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-1">
                  Everything included across the workspace, catalog, community, and publishing flow.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Filter platform features"
                className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.05] border border-slate-200/90 dark:border-white/[0.08] self-start sm:self-auto"
              >
                {(
                  [
                    { id: 'all', label: 'All Features' },
                    { id: 'build', label: 'Editor & Files' },
                    { id: 'collaborate', label: 'Collaboration' },
                    { id: 'ship', label: 'Shipping' },
                  ] as const
                ).map((tab) => {
                  const active = activeCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveCategory(tab.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-white/[0.12] text-slate-950 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-0 border-t border-slate-200/80 dark:border-white/[0.08]">
              {visibleFeatures.map((feat) => (
                <div
                  key={feat.id}
                  className="py-6 border-b border-slate-200/80 dark:border-white/[0.08] flex flex-col justify-between"
                >
                  <div>
                    <div className="text-xs text-slate-500 dark:text-zinc-500 mb-1.5">
                      {feat.categoryLabel}
                    </div>
                    <h4 className="text-sm font-semibold text-slate-950 dark:text-white mb-2">
                      {feat.title}
                    </h4>
                    <p className="text-[13px] text-slate-600 dark:text-zinc-400 leading-relaxed">
                      {feat.description}
                    </p>
                  </div>

                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() => onNavigate(feat.targetPage)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-zinc-200 hover:text-blue-700 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>{feat.actionLabel}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Closing Call to Action */}
      <section className="border-t border-slate-200/80 dark:border-white/[0.07] py-16 sm:py-20">
        <div className="max-w-6xl mx-auto px-6 flex flex-col md:flex-row md:items-center justify-between gap-8">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 dark:text-white text-balance">
              Open a workspace or publish your next project.
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400 mt-2 leading-relaxed">
              Start with an empty directory, upload existing files, or fork any build from the
              catalog.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="inline-flex items-center gap-2 h-10 px-5 text-[13px] font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg border border-blue-400/25 shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Open Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('publish')}
              className="inline-flex items-center gap-2 h-10 px-5 text-[13px] font-medium text-slate-900 dark:text-zinc-200 bg-white dark:bg-white/[0.05] hover:bg-slate-50 dark:hover:bg-white/[0.1] border border-slate-300 dark:border-white/[0.14] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
              <span>Publish Project</span>
            </button>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200/80 dark:border-white/[0.07] py-10">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center self-start cursor-pointer"
            >
              {wordmark || (
                <span className="font-robotic font-extrabold tracking-[0.02em] text-[17px] text-slate-950 dark:text-white">
                  LostAtom
                </span>
              )}
            </button>
            <span className="text-xs text-slate-500 dark:text-zinc-500">
              Browser code editor, collaboration rooms, and direct publishing.
            </span>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-zinc-400"
          >
            <a
              href="#about"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
            >
              About
            </a>
            <a
              href="#features"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap"
            >
              Features
            </a>
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Open Workspace
            </button>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Projects
            </button>
            <button
              type="button"
              onClick={() => onNavigate('community')}
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Community
            </button>
            <span className="text-slate-400 dark:text-zinc-600 whitespace-nowrap">
              © 2026 LostAtom
            </span>
          </nav>
        </div>
      </footer>
    </div>
  );
};
