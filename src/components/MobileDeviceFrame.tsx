import React, { useEffect, useLayoutEffect, useState } from 'react';

interface MobileDeviceFrameProps {
  children: React.ReactNode;
  zoom?: number;
  stageRef: React.RefObject<HTMLDivElement | null>;
}

const SCREEN_WIDTH = 375;
const SCREEN_HEIGHT = 812;
const INNER_BEZEL_PX = 11;
const OUTER_RIM_PX = 3;
const DEVICE_WIDTH = SCREEN_WIDTH + (INNER_BEZEL_PX + OUTER_RIM_PX) * 2; // 403px
const DEVICE_HEIGHT = SCREEN_HEIGHT + (INNER_BEZEL_PX + OUTER_RIM_PX) * 2; // 840px
const SIDE_BUTTON_OVERHANG = 6; // 3px left + 3px right

function formatDeviceClock(date: Date): string {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const h12 = hours % 12 || 12;
  return `${h12}:${minutes.toString().padStart(2, '0')}`;
}

export const MobileDeviceFrame: React.FC<MobileDeviceFrameProps> = ({
  children,
  zoom = 100,
  stageRef,
}) => {
  const [clock, setClock] = useState<string>(() => formatDeviceClock(new Date()));
  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    const tick = () => setClock(formatDeviceClock(new Date()));
    const interval = window.setInterval(tick, 15000);
    return () => window.clearInterval(interval);
  }, []);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const measure = () => {
      setStageSize({
        width: el.clientWidth,
        height: el.clientHeight,
      });
    };

    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [stageRef]);

  const availW = stageSize ? Math.max(180, stageSize.width - 44) : 420;
  const availH = stageSize ? Math.max(240, stageSize.height - 44) : 860;

  const scale = (() => {
    if (zoom !== 100) {
      return zoom / 100;
    }
    if (!stageSize || stageSize.width <= 0 || stageSize.height <= 0) {
      return 0.85;
    }
    const fit = Math.min(
      1,
      availW / (DEVICE_WIDTH + SIDE_BUTTON_OVERHANG),
      availH / DEVICE_HEIGHT,
    );
    return Math.max(0.35, Math.round(fit * 1000) / 1000);
  })();

  const scaledWidth = Math.ceil((DEVICE_WIDTH + SIDE_BUTTON_OVERHANG) * scale);
  const scaledHeight = Math.ceil(DEVICE_HEIGHT * scale);
  const fitsVertically = !stageSize || scaledHeight <= availH;
  const fitsHorizontally = !stageSize || scaledWidth <= availW;

  return (
    <div
      className={`relative shrink-0 select-none ${fitsHorizontally ? 'mx-auto' : 'ml-0'} ${
        fitsVertically ? 'my-auto' : 'mt-0'
      }`}
      style={{
        width: `${scaledWidth}px`,
        height: `${scaledHeight}px`,
      }}
    >
      <div
        className="absolute top-0 origin-top-left"
        style={{
          left: `${Math.round((SIDE_BUTTON_OVERHANG / 2) * scale)}px`,
          width: `${DEVICE_WIDTH}px`,
          height: `${DEVICE_HEIGHT}px`,
          transform: scale !== 1 ? `scale(${scale})` : undefined,
        }}
      >
        {/* Physical Side Hardware Buttons (Left: Action + Volume) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-[3px] top-[106px] w-[3px] h-[22px] rounded-l-[2px] bg-gradient-to-b from-zinc-400 via-zinc-500 to-zinc-600 dark:from-zinc-500 dark:via-zinc-600 dark:to-zinc-700 shadow-xs"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-[3px] top-[148px] w-[3px] h-[44px] rounded-l-[2px] bg-gradient-to-b from-zinc-400 via-zinc-500 to-zinc-600 dark:from-zinc-500 dark:via-zinc-600 dark:to-zinc-700 shadow-xs"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-[3px] top-[204px] w-[3px] h-[44px] rounded-l-[2px] bg-gradient-to-b from-zinc-400 via-zinc-500 to-zinc-600 dark:from-zinc-500 dark:via-zinc-600 dark:to-zinc-700 shadow-xs"
        />

        {/* Physical Side Power Button (Right) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-[3px] top-[168px] w-[3px] h-[64px] rounded-r-[2px] bg-gradient-to-b from-zinc-400 via-zinc-500 to-zinc-600 dark:from-zinc-500 dark:via-zinc-600 dark:to-zinc-700 shadow-xs"
        />

        {/* Outer Titanium Chassis */}
        <div className="w-full h-full rounded-[54px] p-[3px] bg-gradient-to-br from-zinc-500 via-zinc-700 to-zinc-800 dark:from-zinc-500/80 dark:via-zinc-700 dark:to-zinc-800 ring-1 ring-black/25 dark:ring-white/15 shadow-[0_28px_60px_-15px_rgba(0,0,0,0.45),0_10px_24px_-8px_rgba(0,0,0,0.28)] relative">
          {/* Subtle Metallic Antenna Breaks */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-[74px] w-[3px] h-[2px] bg-zinc-900/45 dark:bg-black/60"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-[74px] w-[3px] h-[2px] bg-zinc-900/45 dark:bg-black/60"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 bottom-[74px] w-[3px] h-[2px] bg-zinc-900/45 dark:bg-black/60"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-[74px] w-[3px] h-[2px] bg-zinc-900/45 dark:bg-black/60"
          />

          {/* Inner Matte-Black OLED Glass Bezel */}
          <div className="w-full h-full rounded-[51px] bg-[#070709] p-[11px] ring-1 ring-inset ring-white/[0.08] relative">
            {/* Top Earpiece Speaker Grille */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-[3.5px] w-[46px] h-[2.5px] rounded-full bg-zinc-800/95 ring-1 ring-white/[0.04]"
            />

            {/* Real 375x812 OLED Display Surface */}
            <div
              className="relative flex flex-col overflow-hidden rounded-[40px] bg-white dark:bg-[#09090c]"
              style={{ width: `${SCREEN_WIDTH}px`, height: `${SCREEN_HEIGHT}px` }}
            >
              {/* Status Bar & Dynamic Island */}
              <div className="pointer-events-none relative h-[46px] shrink-0 px-6 flex items-center justify-between bg-white dark:bg-[#09090c] text-zinc-950 dark:text-white border-b border-zinc-200/70 dark:border-white/[0.07]">
                {/* Left: Live Local Time */}
                <div className="w-[62px] flex items-center justify-start">
                  <span className="text-[13px] font-semibold tracking-[-0.02em] tabular-nums leading-none">
                    {clock}
                  </span>
                </div>

                {/* Center: Dynamic Island + Front Camera Optical Lens */}
                <div className="w-[112px] h-[28px] rounded-full bg-black ring-1 ring-black/10 dark:ring-white/[0.14] flex items-center justify-end px-2.5 shadow-inner">
                  <div className="w-[12px] h-[12px] rounded-full bg-[#11131b] ring-1 ring-white/[0.08] flex items-center justify-center">
                    <div className="w-[5px] h-[5px] rounded-full bg-gradient-to-tr from-[#1d4ed8] via-[#60a5fa]/70 to-[#0f172a] opacity-85" />
                  </div>
                </div>

                {/* Right: Cellular Signal, Wi-Fi, Battery */}
                <div className="w-[62px] flex items-center justify-end gap-1.5">
                  <svg
                    width="15"
                    height="10"
                    viewBox="0 0 15 10"
                    fill="currentColor"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <rect x="0" y="6.5" width="2.5" height="3.5" rx="0.7" />
                    <rect x="4" y="4.5" width="2.5" height="5.5" rx="0.7" />
                    <rect x="8" y="2.5" width="2.5" height="7.5" rx="0.7" />
                    <rect x="12" y="0.5" width="2.5" height="9.5" rx="0.7" />
                  </svg>

                  <svg
                    width="14"
                    height="10"
                    viewBox="0 0 16 12"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path
                      d="M8 9.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z"
                      fill="currentColor"
                    />
                    <path
                      d="M4.6 7.4a4.9 4.9 0 0 1 6.8 0"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M2 4.7a8.6 8.6 0 0 1 12 0"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>

                  <svg
                    width="23"
                    height="11"
                    viewBox="0 0 25 12"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <rect
                      x="0.75"
                      y="0.75"
                      width="20.5"
                      height="10.5"
                      rx="3"
                      stroke="currentColor"
                      strokeOpacity="0.45"
                      strokeWidth="1.2"
                    />
                    <rect x="2.5" y="2.5" width="15.5" height="7" rx="1.6" fill="currentColor" />
                    <path
                      d="M22.8 4.2v3.6a1.5 1.5 0 0 0 0-3.6Z"
                      fill="currentColor"
                      fillOpacity="0.45"
                    />
                  </svg>
                </div>
              </div>

              {/* Interactive Live Preview Screen */}
              <div className="flex-1 min-h-0 w-full relative bg-white overflow-hidden">
                {children}
              </div>

              {/* Bottom Gesture Home Indicator Bar */}
              <div className="pointer-events-none h-[22px] shrink-0 flex items-center justify-center bg-white dark:bg-[#09090c] border-t border-zinc-200/70 dark:border-white/[0.07]">
                <div className="w-[126px] h-[4.5px] rounded-full bg-zinc-900/80 dark:bg-white/80" />
              </div>

              {/* Crisp OLED Glass Perimeter Ring */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[40px] ring-1 ring-inset ring-black/[0.08] dark:ring-white/[0.07]"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
