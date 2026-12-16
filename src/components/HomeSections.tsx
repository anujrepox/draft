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
      className={`relative z-10 w-full font-[Arial,Helvetica,sans-serif] [&_h2]:font-[Arial,Helvetica,sans-serif] bg-white ${surfaceBg} text-black dark:text-white border-t border-zinc-200 dark:border-white/[0.08]`}
    >
      {/* Editorial Introduction */}
      <section
        id="about"
        aria-labelledby="about-heading"
        className="scroll-mt-16 max-w-6xl mx-auto px-5 sm:px-8 pt-16 pb-14 sm:pt-24 sm:pb-20"
      >
        <p className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400 mb-3.5">
          About
        </p>

        <h1
          id="about-heading"
          className="font-robotic text-[clamp(2rem,4.2vw,3.35rem)] font-bold tracking-[0.015em] leading-[1.12] text-black dark:text-white max-w-4xl text-balance"
        >
          Write Code. Link Files. Ship Anywhere.
        </h1>

        <div className="mt-7 grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-6 lg:gap-10 items-end">
          <p className="text-[16px] leading-[1.65] text-zinc-600 dark:text-zinc-400 max-w-2xl">
            LostAtom brings multi-file code editing, live previewing, visual file linking, offline
            JavaScript modules, and shared workspace rooms together in one place.
          </p>

          <div className="flex flex-wrap items-center gap-3 lg:justify-end">
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="h-10 px-5 rounded-lg bg-black hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 text-white dark:text-black text-[13px] font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Open Workspace</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('community')}
              className="h-10 px-5 rounded-lg border border-zinc-300 dark:border-white/[0.18] bg-transparent hover:bg-zinc-100 dark:hover:bg-white/[0.06] text-black dark:text-white text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Join Community
            </button>
          </div>
        </div>
      </section>

      {/* Clean Hairline 3-Column Architecture Grid */}
      <section aria-label="Core workflow" className="max-w-6xl mx-auto px-5 sm:px-8">
        <div className="border-y border-zinc-200 dark:border-white/[0.1] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-zinc-200 dark:divide-white/[0.1]">
          {CORE_PILLARS.map((pillar) => (
            <div
              key={pillar.number}
              className="py-8 md:py-10 md:px-8 first:md:pl-0 last:md:pr-0 flex flex-col justify-between gap-7"
            >
              <div>
                <span className="text-[12px] font-medium tabular-nums text-zinc-400 dark:text-zinc-500">
                  {pillar.number}.
                </span>
                <h2 className="text-[17px] font-bold tracking-[-0.015em] text-black dark:text-white mt-2">
                  {pillar.title}
                </h2>
                <p className="text-[14px] leading-[1.6] text-zinc-600 dark:text-zinc-400 mt-2.5">
                  {pillar.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onNavigate(pillar.targetPage)}
                className="group self-start inline-flex items-center gap-1.5 text-[13px] font-medium text-black dark:text-white hover:opacity-75 transition-opacity cursor-pointer"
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

      {/* Clean Editorial Platform Scope */}
      <section
        aria-label="Platform capabilities"
        className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20"
      >
        <div className="grid grid-cols-1 lg:grid-cols-[0.42fr_0.58fr] gap-10 lg:gap-16 items-start">
          <div>
            <h2 className="text-[24px] sm:text-[28px] font-bold tracking-[-0.02em] leading-[1.15] text-black dark:text-white">
              Built to stay out of your way.
            </h2>
            <p className="text-[14.5px] leading-[1.65] text-zinc-600 dark:text-zinc-400 mt-3 max-w-sm">
              Everything required to go from an empty folder to a live, shareable deployment runs
              directly in the browser.
            </p>
          </div>

          <div className="border-y border-zinc-200 dark:border-white/[0.1] divide-y divide-zinc-200 dark:divide-white/[0.1]">
            {capabilityRows.map((row) => (
              <button
                key={row.label}
                type="button"
                onClick={() => onNavigate(row.page)}
                className="group w-full py-4.5 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-zinc-50 dark:hover:bg-white/[0.02] transition-colors px-2 -mx-2 rounded-md"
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

      {/* Quiet Monochrome Footer */}
      <footer className="border-t border-zinc-200 dark:border-white/[0.08] py-8">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="font-bold tracking-[-0.015em] text-[15px] text-black dark:text-white hover:opacity-75 transition-opacity self-start cursor-pointer"
          >
            {wordmark ?? 'LostAtom'}
          </button>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px] text-zinc-500 dark:text-zinc-400"
          >
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="hover:text-black dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => onNavigate('community')}
              className="hover:text-black dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Community
            </button>
            <button
              type="button"
              onClick={() => onNavigate('linux')}
              className="hover:text-black dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Linux
            </button>
            <span className="text-zinc-400 dark:text-zinc-600 whitespace-nowrap">
              © 2026 LostAtom
            </span>
          </nav>
        </div>
      </footer>
    </div>
  );
};
