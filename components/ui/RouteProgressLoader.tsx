"use client";

import { useEffect, useRef, type RefObject } from "react";

export interface ProgressLoaderReadoutProps {
  initialPercent?: number;
  textRef?: RefObject<HTMLSpanElement | null>;
  fillRef?: RefObject<HTMLDivElement | null>;
}

/**
 * Shared `x%` + single-hairline progress track readout reused identically by the
 * initial 3D boot loader, the 2-shutter route transition, and route fallbacks.
 */
export function ProgressLoaderReadout({
  initialPercent = 0,
  textRef,
  fillRef,
}: ProgressLoaderReadoutProps) {
  const clamped = Math.min(100, Math.max(0, Math.round(initialPercent)));

  return (
    <>
      <span
        ref={textRef}
        className="font-pixel text-[length:var(--loader-size)] leading-none tracking-[-0.02em] text-[var(--ink-primary)] [font-variant-numeric:tabular-nums]"
      >
        {clamped}%
      </span>
      <div className="loader-track" aria-hidden="true">
        <div
          ref={fillRef}
          className="loader-fill"
          style={
            clamped > 0 ? { transform: `scaleX(${clamped / 100})` } : undefined
          }
        />
      </div>
    </>
  );
}

/**
 * Full-screen fallback loader matching the initial site `x%` + progress bar UI.
 * Used by Next.js `loading.tsx` / Suspense boundaries without locking root scroll.
 */
export function RouteProgressLoader({
  label = "Loading route",
}: {
  label?: string;
}) {
  const textRef = useRef<HTMLSpanElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (reduced) {
      if (textRef.current) textRef.current.textContent = "100%";
      if (fillRef.current) fillRef.current.style.transform = "scaleX(1)";
      return;
    }

    let rafId = 0;
    let display = 0;
    const startMs = performance.now();

    const tick = (nowMs: number) => {
      const elapsedSec = Math.max(0, (nowMs - startMs) / 1000);
      const target = 94 * (1 - Math.exp(-elapsedSec * 2.4));
      display = Math.min(94, display + Math.max(0.4, (target - display) * 0.18));
      const rounded = Math.round(display);

      if (textRef.current) {
        textRef.current.textContent = `${rounded}%`;
      }
      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${rounded / 100})`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <main
      aria-busy="true"
      aria-label={label}
      data-route-loader
      className="flex min-h-dvh w-full flex-col items-center justify-center gap-[var(--loader-gap)] bg-[var(--bg-canvas)]"
    >
      <ProgressLoaderReadout initialPercent={0} textRef={textRef} fillRef={fillRef} />
    </main>
  );
}

export default RouteProgressLoader;
