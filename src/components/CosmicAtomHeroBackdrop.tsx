import React, { useEffect, useRef } from 'react';

interface CosmicAtomHeroBackdropProps {
  darkSurface?: 'default' | 'black';
}

export const CosmicAtomHeroBackdrop: React.FC<CosmicAtomHeroBackdropProps> = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;

    const flush = () => {
      rafId = 0;
      el.style.setProperty('--px', targetX.toFixed(3));
      el.style.setProperty('--py', targetY.toFixed(3));
    };

    const handlePointerMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetX = Math.max(-1, Math.min(1, (e.clientX / w - 0.5) * 2));
      targetY = Math.max(-1, Math.min(1, (e.clientY / h - 0.5) * 2));
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const handlePointerLeave = () => {
      targetX = 0;
      targetY = 0;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0 bg-[#F8FAFC] dark:bg-black"
    >
      {/* Subtle deep-space ambient bloom */}
      <div
        className="hidden dark:block absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 56% at 74% 48%, rgba(37, 99, 235, 0.16) 0%, rgba(15, 23, 42, 0.08) 44%, rgba(0, 0, 0, 0) 76%)',
        }}
      />
      <div
        className="dark:hidden absolute inset-0"
        style={{
          background:
            'radial-gradient(58% 54% at 74% 48%, rgba(37, 99, 235, 0.11) 0%, rgba(226, 232, 240, 0.4) 50%, rgba(248, 250, 252, 0) 80%)',
        }}
      />

      {/* Full-viewport orbital hairlines & lower-left planetary horizon */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full transition-transform duration-300 ease-out will-change-transform"
        style={{
          transform:
            'translate3d(calc(var(--px, 0) * -6px), calc(var(--py, 0) * -4px), 0)',
        }}
        fill="none"
      >
        <defs>
          <radialGradient id="planetCoreDark" cx="32%" cy="18%" r="72%">
            <stop offset="0%" stopColor="#1e293b" stopOpacity="0.96" />
            <stop offset="28%" stopColor="#0b1324" stopOpacity="0.98" />
            <stop offset="68%" stopColor="#02050c" stopOpacity="1" />
            <stop offset="100%" stopColor="#000000" stopOpacity="1" />
          </radialGradient>

          <linearGradient id="planetRimStroke" x1="0%" y1="68%" x2="72%" y2="100%">
            <stop offset="0%" stopColor="#93c5fd" stopOpacity="0.94" />
            <stop offset="38%" stopColor="#60a5fa" stopOpacity="0.72" />
            <stop offset="72%" stopColor="#1d4ed8" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="planetGlowOuter" x1="0%" y1="68%" x2="75%" y2="100%">
            <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.46" />
            <stop offset="45%" stopColor="#2563eb" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </linearGradient>

          <radialGradient id="planetTerminator" cx="28%" cy="64%" r="54%">
            <stop offset="0%" stopColor="#cbd5e1" stopOpacity="0.16" />
            <stop offset="42%" stopColor="#38bdf8" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>

          <filter id="horizonBlur" x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="14" />
          </filter>

          <filter id="rimSoftBlur" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="3.2" />
          </filter>

          <linearGradient id="orbitHairline" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#94a3b8" stopOpacity="0" />
            <stop offset="35%" stopColor="#94a3b8" stopOpacity="0.24" />
            <stop offset="70%" stopColor="#60a5fa" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#94a3b8" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Sweeping orbital hairlines across background */}
        <circle
          cx="1135"
          cy="420"
          r="465"
          stroke="url(#orbitHairline)"
          strokeWidth="1"
          className="opacity-60 dark:opacity-100"
        />
        <ellipse
          cx="1160"
          cy="435"
          rx="620"
          ry="490"
          transform="rotate(-14 1160 435)"
          stroke="url(#orbitHairline)"
          strokeWidth="0.9"
          className="opacity-45 dark:opacity-80"
        />

        {/* Lower-left planetary horizon (dark theme) */}
        <g className="hidden dark:block">
          <path
            d="M -120 695 Q 430 615 990 940"
            stroke="url(#planetGlowOuter)"
            strokeWidth="36"
            strokeLinecap="round"
            filter="url(#horizonBlur)"
          />
          <circle cx="215" cy="1585" r="950" fill="url(#planetCoreDark)" />
          <circle cx="215" cy="1585" r="948" fill="url(#planetTerminator)" />
          <path
            d="M -60 725 C 190 672 470 708 770 865 C 530 825 220 822 -60 885 Z"
            fill="url(#planetTerminator)"
            opacity="0.7"
          />
          <path
            d="M 40 760 C 260 718 460 742 660 845"
            stroke="#94a3b8"
            strokeOpacity="0.14"
            strokeWidth="18"
            filter="url(#horizonBlur)"
          />
          <circle
            cx="215"
            cy="1585"
            r="950"
            stroke="url(#planetRimStroke)"
            strokeWidth="2.5"
            filter="url(#rimSoftBlur)"
          />
          <circle
            cx="215"
            cy="1585"
            r="950"
            stroke="url(#planetRimStroke)"
            strokeWidth="1.2"
          />
        </g>

        {/* Lower-left clean atmospheric horizon arc (light theme) */}
        <g className="dark:hidden">
          <circle
            cx="215"
            cy="1585"
            r="950"
            fill="#e2e8f0"
            fillOpacity="0.52"
            stroke="#3b82f6"
            strokeOpacity="0.28"
            strokeWidth="1.5"
          />
          <circle
            cx="215"
            cy="1585"
            r="952"
            stroke="#93c5fd"
            strokeOpacity="0.45"
            strokeWidth="8"
            filter="url(#horizonBlur)"
          />
        </g>
      </svg>

      {/* Suspended 3D Metallic Orbital Atom with GPU Parallax Tilt + Orbital Electrons */}
      <div className="flex items-center justify-center absolute -right-12 sm:right-[2%] lg:right-[6%] xl:right-[8%] top-[22%] md:top-[42%] -translate-y-1/2 w-[250px] sm:w-[340px] md:w-[380px] lg:w-[450px] xl:w-[500px] aspect-square opacity-35 md:opacity-100">
        <div
          className="relative w-full h-full flex items-center justify-center transition-transform duration-200 ease-out will-change-transform"
          style={{
            transform:
              'perspective(1100px) rotateX(calc(var(--py, 0) * -6.5deg)) rotateY(calc(var(--px, 0) * 8.5deg)) translate3d(calc(var(--px, 0) * 12px), calc(var(--py, 0) * 9px), 0)',
          }}
        >
          {/* Ambient breathing cobalt core halo */}
          <div
            className="absolute inset-[18%] rounded-full blur-3xl animate-atom-core"
            style={{
              background:
                'radial-gradient(circle, rgba(37, 99, 235, 0.38) 0%, rgba(56, 189, 248, 0.14) 45%, rgba(0, 0, 0, 0) 75%)',
            }}
          />

          {/* Floating GPU layer housing the 3D SVG atom + CSS 3D orbiting electron specks */}
          <div className="relative w-full h-full animate-atom-float">
          <svg
            viewBox="0 0 520 520"
            className="relative w-full h-full drop-shadow-[0_24px_48px_rgba(0,0,0,0.65)]"
            fill="none"
          >
            <defs>
              <radialGradient id="atomSphereShade" cx="44%" cy="38%" r="64%">
                <stop offset="0%" stopColor="#0f172a" />
                <stop offset="48%" stopColor="#030712" />
                <stop offset="78%" stopColor="#0c2654" />
                <stop offset="93%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#60a5fa" />
              </radialGradient>

              <radialGradient id="atomSphereSpecular" cx="35%" cy="28%" r="48%">
                <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.18" />
                <stop offset="60%" stopColor="#1e293b" stopOpacity="0.04" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0" />
              </radialGradient>

              <linearGradient id="metalRingA" x1="0%" y1="10%" x2="100%" y2="90%">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="18%" stopColor="#e2e8f0" />
                <stop offset="36%" stopColor="#1e293b" />
                <stop offset="56%" stopColor="#090d16" />
                <stop offset="78%" stopColor="#94a3b8" />
                <stop offset="100%" stopColor="#1e293b" />
              </linearGradient>

              <linearGradient id="metalRingB" x1="100%" y1="12%" x2="0%" y2="88%">
                <stop offset="0%" stopColor="#cbd5e1" />
                <stop offset="22%" stopColor="#1e293b" />
                <stop offset="50%" stopColor="#0b101b" />
                <stop offset="74%" stopColor="#64748b" />
                <stop offset="92%" stopColor="#e2e8f0" />
                <stop offset="100%" stopColor="#1e293b" />
              </linearGradient>

              <linearGradient id="metalRingC" x1="20%" y1="0%" x2="80%" y2="100%">
                <stop offset="0%" stopColor="#0f172a" />
                <stop offset="28%" stopColor="#cbd5e1" />
                <stop offset="52%" stopColor="#0f172a" />
                <stop offset="76%" stopColor="#475569" />
                <stop offset="100%" stopColor="#f1f5f9" />
              </linearGradient>

              <linearGradient id="ringEdgeHighlight" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#f8fafc" stopOpacity="0.68" />
                <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.3" />
                <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.55" />
              </linearGradient>

              <filter id="coreBloom" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="8" />
              </filter>

              <clipPath id="backHalfClip">
                <rect x="-300" y="-300" width="600" height="300" />
              </clipPath>
              <clipPath id="frontHalfClip">
                <rect x="-300" y="0" width="600" height="300" />
              </clipPath>
            </defs>

            {/* Back halves of orbital rings */}
            <g transform="translate(260, 260)">
              <g transform="rotate(-34)" clipPath="url(#backHalfClip)">
                <ellipse cx="0" cy="0" rx="224" ry="74" stroke="#020617" strokeWidth="15" opacity="0.7" />
                <ellipse cx="0" cy="0" rx="224" ry="74" stroke="url(#metalRingA)" strokeWidth="11.5" opacity="0.82" />
                <ellipse cx="0" cy="0" rx="224" ry="74" stroke="url(#ringEdgeHighlight)" strokeWidth="1.1" opacity="0.7" />
              </g>

              <g transform="rotate(30)" clipPath="url(#backHalfClip)">
                <ellipse cx="0" cy="0" rx="218" ry="68" stroke="#020617" strokeWidth="14" opacity="0.7" />
                <ellipse cx="0" cy="0" rx="218" ry="68" stroke="url(#metalRingB)" strokeWidth="10.5" opacity="0.82" />
                <ellipse cx="0" cy="0" rx="218" ry="68" stroke="url(#ringEdgeHighlight)" strokeWidth="1" opacity="0.65" />
              </g>

              <g transform="rotate(78)" clipPath="url(#backHalfClip)">
                <ellipse cx="0" cy="0" rx="188" ry="68" stroke="#020617" strokeWidth="13" opacity="0.7" />
                <ellipse cx="0" cy="0" rx="188" ry="68" stroke="url(#metalRingC)" strokeWidth="9.5" opacity="0.78" />
                <ellipse cx="0" cy="0" rx="188" ry="68" stroke="url(#ringEdgeHighlight)" strokeWidth="1" opacity="0.6" />
              </g>
            </g>

            {/* Central glowing nucleus sphere */}
            <g>
              <circle cx="260" cy="260" r="76" fill="#2563eb" fillOpacity="0.3" filter="url(#coreBloom)" />
              <circle cx="260" cy="260" r="72" fill="url(#atomSphereShade)" />
              <circle cx="260" cy="260" r="72" fill="url(#atomSphereSpecular)" />
              <circle cx="260" cy="260" r="71.5" stroke="#60a5fa" strokeOpacity="0.48" strokeWidth="1.2" />
            </g>

            {/* Front halves of orbital rings */}
            <g transform="translate(260, 260)">
              <g transform="rotate(-34)" clipPath="url(#frontHalfClip)">
                <ellipse cx="0" cy="0" rx="224" ry="74" stroke="#020617" strokeWidth="16" opacity="0.85" />
                <ellipse cx="0" cy="0" rx="224" ry="74" stroke="url(#metalRingA)" strokeWidth="12.5" />
                <ellipse cx="0" cy="0" rx="224" ry="74" stroke="url(#ringEdgeHighlight)" strokeWidth="1.35" />
              </g>

              <g transform="rotate(30)" clipPath="url(#frontHalfClip)">
                <ellipse cx="0" cy="0" rx="218" ry="68" stroke="#020617" strokeWidth="14.5" opacity="0.85" />
                <ellipse cx="0" cy="0" rx="218" ry="68" stroke="url(#metalRingB)" strokeWidth="11" />
                <ellipse cx="0" cy="0" rx="218" ry="68" stroke="url(#ringEdgeHighlight)" strokeWidth="1.2" />
              </g>

              <g transform="rotate(78)" clipPath="url(#frontHalfClip)">
                <ellipse cx="0" cy="0" rx="188" ry="68" stroke="#020617" strokeWidth="13.5" opacity="0.85" />
                <ellipse cx="0" cy="0" rx="188" ry="68" stroke="url(#metalRingC)" strokeWidth="10" />
                <ellipse cx="0" cy="0" rx="188" ry="68" stroke="url(#ringEdgeHighlight)" strokeWidth="1.15" />
              </g>
            </g>
          </svg>

          {/* True CSS 3D orbiting light nodes aligned to each metallic ring */}
          <div
            className="absolute inset-0 flex items-center justify-center"
            style={{ transformStyle: 'preserve-3d' }}
          >
            {/* Orbit 1 (-34deg, rx=224, ry=74 -> 86.15%, 70.7deg tilt) */}
            <div
              className="absolute w-[86.15%] h-[86.15%]"
              style={{
                transform: 'rotateZ(-34deg) rotateX(70.7deg)',
                transformStyle: 'preserve-3d',
              }}
            >
              <div className="w-full h-full animate-atom-orbit-fast">
                <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#93C5FD] shadow-[0_0_12px_rgba(96,165,250,0.95)] animate-atom-spark-11" />
              </div>
            </div>

            {/* Orbit 2 (30deg, rx=218, ry=68 -> 83.85%, 71.8deg tilt) */}
            <div
              className="absolute w-[83.85%] h-[83.85%]"
              style={{
                transform: 'rotateZ(30deg) rotateX(71.8deg)',
                transformStyle: 'preserve-3d',
              }}
            >
              <div className="w-full h-full animate-atom-orbit-med">
                <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#E0F2FE] shadow-[0_0_10px_rgba(56,189,248,0.9)] animate-atom-spark-15" />
              </div>
            </div>

            {/* Orbit 3 (78deg, rx=188, ry=68 -> 72.3%, 68.8deg tilt) */}
            <div
              className="absolute w-[72.3%] h-[72.3%]"
              style={{
                transform: 'rotateZ(78deg) rotateX(68.8deg)',
                transformStyle: 'preserve-3d',
              }}
            >
              <div className="w-full h-full animate-atom-orbit-slow">
                <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-[#60A5FA] shadow-[0_0_10px_rgba(37,99,235,0.95)] animate-atom-spark-19" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  );
};
