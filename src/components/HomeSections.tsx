import React from 'react';
import { ArrowRight } from 'lucide-react';

export type AppRoutePage = 'home' | 'workspace' | 'community' | 'linux';

interface HomeSectionsProps {
  darkSurface: 'default' | 'black';
  wordmark?: React.ReactNode;
  onNavigate: (page: AppRoutePage) => void;
}

interface PillarItem {
  number: string;
  title: string;
  description: string;
  actionLabel: string;
  targetPage: AppRoutePage;
}

const CORE_PILLARS: PillarItem[] = [
  {
    number: '01',
    title: 'Multi-file editor & live preview',
    description:
      'Edit HTML, stylesheets, TypeScript, and React components side by side with instant bundling, responsive viewports, and console logs.',
    actionLabel: 'Open editor',
    targetPage: 'workspace',
  },
  {
    number: '02',
    title: 'Visual tree map & auto-linking',
    description:
      'Inspect how pages, scripts, and assets connect across folders. Move or rename files and keep every relative path intact automatically.',
    actionLabel: 'Open workspace',
    targetPage: 'workspace',
  },
  {
    number: '03',
    title: 'Online Linux (WSL) environment',
    description:
      'Boot an isolated Linux kernel directly in your browser tab with a full bash shell, shared /mnt file bridge, and VM snapshots.',
    actionLabel: 'Launch Linux',
    targetPage: 'linux',
  },
];

export const HomeSections: React.FC<HomeSectionsProps> = ({
  darkSurface,
  wordmark,
  onNavigate,
}) => {
  const surfaceBg = darkSurface === 'black' ? 'dark:bg-black' : 'dark:bg-[#050507]';

  const capabilityRows: Array<{
    label: string;
    detail: string;
    page: AppRoutePage;
  }> = [
    {
      label: 'Multi-File Preview',
      detail: 'HTML, CSS, JS, React & Vite',
      page: 'workspace',
    },
    {
      label: 'Local Server & Shell',
      detail: 'Built-in HTTP runtime & terminal',
      page: 'workspace',
    },
    {
      label: 'Developer Community',
      detail: 'Share builds, snippets & Q&A discussions',
      page: 'community',
    },
    {
      label: 'Online Linux (WSL)',
      detail: 'Isolated x86 Linux 6.8 shell & VGA VM in browser',
      page: 'linux',
    },
  ];

  return (
    <div
      className={`relative z-10 w-full font-[Arial,Helvetica,sans-serif] [&_h2]:font-[Arial,Helvetica,sans-serif] bg-[#F8FAFC] ${surfaceBg} text-black dark:text-white min-h-[calc(100dvh-68px)] flex flex-col`}
    >
      {/* Boxed Editorial Introduction */}
      <section
        id="about"
        aria-labelledby="about-heading"
        className="scroll-mt-16 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-4 sm:pt-10"
      >
        <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.14] bg-white dark:bg-[#050507] p-6 sm:p-10">
          <div className="inline-flex items-center h-7 px-3 rounded-lg border border-zinc-200 dark:border-white/[0.14] bg-zinc-50 dark:bg-black text-[12px] font-medium text-zinc-600 dark:text-zinc-300 mb-5">
            About
          </div>

          <h1
            id="about-heading"
            className="font-robotic text-[clamp(1.9rem,4vw,3.15rem)] font-bold tracking-[0.015em] leading-[1.12] text-black dark:text-white max-w-4xl text-balance"
          >
            Write Code. Link Files. Ship Anywhere.
          </h1>

          <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-6 lg:gap-10 items-end">
            <p className="text-[15.5px] leading-[1.65] text-zinc-600 dark:text-zinc-400 max-w-2xl">
              LostAtom brings multi-file code editing, live previewing, visual file linking, offline
              JavaScript modules, and shared workspace rooms together in one place.
            </p>

            <div className="flex flex-wrap items-center gap-3 lg:justify-end">
              <button
                type="button"
                onClick={() => onNavigate('workspace')}
                className="h-10 px-5 rounded-xl bg-black hover:bg-zinc-800 border border-black dark:bg-[#141417] dark:hover:bg-[#1e1e23] dark:border-white/[0.45] text-white text-[13px] font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('community')}
                className="h-10 px-5 rounded-xl border border-zinc-200 dark:border-white/[0.16] bg-zinc-50 dark:bg-black hover:bg-zinc-100 dark:hover:bg-[#0d0d10] hover:border-zinc-300 dark:hover:border-white/[0.34] text-black dark:text-white text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Join Community
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Boxed 3-Column Core Pillars */}
      <section aria-label="Core workflow" className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {CORE_PILLARS.map((pillar) => (
            <div
              key={pillar.number}
              className="rounded-2xl border border-zinc-200 dark:border-white/[0.14] bg-white dark:bg-[#050507] hover:border-zinc-300 dark:hover:border-white/[0.28] p-6 sm:p-7 flex flex-col justify-between gap-7 transition-colors"
            >
              <div>
                <span className="inline-flex items-center h-6 px-2.5 rounded-md border border-zinc-200 dark:border-white/[0.12] bg-zinc-50 dark:bg-black text-[11.5px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  {pillar.number}
                </span>
                <h2 className="text-[17px] font-bold tracking-[-0.015em] text-black dark:text-white mt-4">
                  {pillar.title}
                </h2>
                <p className="text-[14px] leading-[1.6] text-zinc-600 dark:text-zinc-400 mt-2.5">
                  {pillar.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onNavigate(pillar.targetPage)}
                className="group self-start h-9 px-3.5 rounded-xl border border-zinc-200 dark:border-white/[0.14] bg-zinc-50 dark:bg-black hover:border-zinc-400 dark:hover:border-white/[0.34] inline-flex items-center gap-1.5 text-[12.5px] font-medium text-black dark:text-white transition-colors cursor-pointer"
              >
                <span>{pillar.actionLabel}</span>
                <ArrowRight
                  className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                  strokeWidth={1.75}
                />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Boxed Platform Capabilities */}
      <section
        aria-label="Platform capabilities"
        className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 flex-1"
      >
        <div className="grid grid-cols-1 lg:grid-cols-[0.42fr_0.58fr] gap-4 items-stretch">
          <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.14] bg-white dark:bg-[#050507] p-6 sm:p-8 flex flex-col justify-center">
            <h2 className="text-[24px] sm:text-[28px] font-bold tracking-[-0.02em] leading-[1.15] text-black dark:text-white">
              Built to stay out of your way.
            </h2>
            <p className="text-[14.5px] leading-[1.65] text-zinc-600 dark:text-zinc-400 mt-3 max-w-sm">
              Everything required to go from an empty folder to a live, shareable deployment runs
              directly in the browser.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {capabilityRows.map((row) => (
              <button
                key={row.label}
                type="button"
                onClick={() => onNavigate(row.page)}
                className="group w-full px-5 py-4 rounded-xl border border-zinc-200 dark:border-white/[0.14] bg-white dark:bg-[#050507] hover:bg-zinc-50 dark:hover:bg-[#0d0d10] hover:border-zinc-300 dark:hover:border-white/[0.32] flex items-center justify-between gap-4 text-left cursor-pointer transition-colors"
              >
                <span className="text-[14px] font-bold text-black dark:text-white">
                  {row.label}
                </span>

                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-[13px] text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                    {row.detail}
                  </span>
                  <ArrowRight
                    className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-black dark:group-hover:text-white group-hover:translate-x-0.5 transition-all duration-150 shrink-0"
                    strokeWidth={1.75}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Boxed Monochrome Footer */}
      <footer className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8">
        <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.14] bg-white dark:bg-[#050507] px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="font-bold tracking-[-0.015em] text-[15px] text-black dark:text-white hover:opacity-75 transition-opacity self-start cursor-pointer"
          >
            {wordmark ?? 'LostAtom'}
          </button>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-2 text-[12.5px] text-zinc-600 dark:text-zinc-300"
          >
            <a
              href="/workspace"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onNavigate('workspace');
                }
              }}
              className="h-8 px-3 inline-flex items-center rounded-lg border border-zinc-200 dark:border-white/[0.12] bg-zinc-50 dark:bg-black hover:text-black dark:hover:text-white hover:border-zinc-300 dark:hover:border-white/[0.3] transition-colors whitespace-nowrap cursor-pointer"
            >
              Workspace
            </a>
            <a
              href="/community"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onNavigate('community');
                }
              }}
              className="h-8 px-3 inline-flex items-center rounded-lg border border-zinc-200 dark:border-white/[0.12] bg-zinc-50 dark:bg-black hover:text-black dark:hover:text-white hover:border-zinc-300 dark:hover:border-white/[0.3] transition-colors whitespace-nowrap cursor-pointer"
            >
              Community
            </a>
            <a
              href="/linux"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onNavigate('linux');
                }
              }}
              className="h-8 px-3 inline-flex items-center rounded-lg border border-zinc-200 dark:border-white/[0.12] bg-zinc-50 dark:bg-black hover:text-black dark:hover:text-white hover:border-zinc-300 dark:hover:border-white/[0.3] transition-colors whitespace-nowrap cursor-pointer"
            >
              Linux
            </a>
            <span className="h-8 px-3 rounded-lg border border-zinc-200/70 dark:border-white/[0.08] bg-transparent inline-flex items-center text-zinc-400 dark:text-zinc-500 whitespace-nowrap">
              © 2026 LostAtom
            </span>
          </nav>
        </div>
      </footer>
    </div>
  );
};
