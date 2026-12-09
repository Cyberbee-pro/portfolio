"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { readCssFloat } from "@/components/ui/PixelSkillsBanner";

export interface ProjectsToCertificatesShutterProps {
  children: ReactNode;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp01(t);
  return 1 - inv * inv * inv;
}

/**
 * Scroll-driven dual-layer pink-then-black boundary shutter between `ProjectsSection`
 * (`<AsciiAquarium />`) and `CertificatesSection` (`<GridPulse />`).
 * Scrubs cleanly with damped rAF interpolation both down and back up, never locks
 * wheel/touch/keyboard scroll, and collapses to a static boundary under reduced motion.
 */
export function ProjectsToCertificatesShutter({
  children,
}: ProjectsToCertificatesShutterProps) {
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  const shutterRef = useRef<HTMLDivElement | null>(null);
  const pinkRef = useRef<HTMLDivElement | null>(null);
  const blackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const runwayEl = runwayRef.current;
    const stickyEl = stickyRef.current;
    const shutterEl = shutterRef.current;
    const pinkEl = pinkRef.current;
    const blackEl = blackRef.current;
    if (!runwayEl || !stickyEl || !shutterEl || !pinkEl || !blackEl) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (reducedMotion) {
      runwayEl.style.minHeight = "";
      shutterEl.dataset.active = "false";
      stickyEl.dataset.boundaryRevealed = "true";
      return;
    }

    const styles = getComputedStyle(document.documentElement);
    const stagger = Math.min(
      0.4,
      Math.max(0.05, readCssFloat(styles, "--cert-shutter-stagger", 0.18)),
    );
    const damping = Math.min(
      0.5,
      Math.max(0.06, readCssFloat(styles, "--cert-shutter-damping", 0.18)),
    );
    const openSpanRatio = Math.min(
      0.8,
      Math.max(0.25, readCssFloat(styles, "--cert-shutter-open-span", 0.45)),
    );

    const getOpenSpanPx = () => Math.round(window.innerHeight * openSpanRatio);

    const syncRunwayHeight = () => {
      const openSpanPx = getOpenSpanPx();
      const contentHeight = stickyEl.offsetHeight;
      if (contentHeight > 0) {
        runwayEl.style.minHeight = `${contentHeight + openSpanPx}px`;
      }
    };

    const computeRawProgress = () => {
      const vh = Math.max(1, window.innerHeight);
      const openSpanPx = Math.max(1, getOpenSpanPx());
      const rect = runwayEl.getBoundingClientRect();
      // rect.top goes: vh (start of boundary) -> 0 (sticky locks) -> -openSpanPx (shutter opens)
      const enteredPx = vh - rect.top;
      const totalSpanPx = vh + openSpanPx;
      return clamp01(enteredPx / totalSpanPx);
    };

    let targetP = computeRawProgress();
    let smoothedP = targetP;
    let rafId: number | null = null;
    let isNearBoundary = true;

    const applyProgress = (p: number) => {
      const vh = Math.max(1, window.innerHeight);
      const openSpanPx = Math.max(1, getOpenSpanPx());
      const totalSpanPx = vh + openSpanPx;
      const closeEnd = (vh * 0.72) / totalSpanPx;
      const openStart = vh / totalSpanPx;

      const isShutterVisible = p > 0.002 && p < 0.998;
      shutterEl.dataset.active = isShutterVisible ? "true" : "false";
      shutterEl.dataset.progress = p.toFixed(4);

      const isRevealed = p >= openStart + (1 - openStart) * 0.12;
      if (stickyEl.dataset.boundaryRevealed !== String(isRevealed)) {
        stickyEl.dataset.boundaryRevealed = isRevealed ? "true" : "false";
      }

      if (!isShutterVisible) {
        if (p <= 0.002) {
          pinkEl.style.transform = "translate3d(0, 102%, 0)";
          blackEl.style.transform = "translate3d(0, 102%, 0)";
        } else {
          pinkEl.style.transform = "translate3d(0, -102%, 0)";
          blackEl.style.transform = "translate3d(0, -102%, 0)";
        }
        return;
      }

      if (p <= openStart) {
        // Closing phase (bottom -> top) with pink leading edge followed by black
        const closeT = clamp01(p / Math.max(0.01, closeEnd));
        const pinkClose = easeOutCubic(clamp01(closeT / (1 - stagger)));
        const blackClose = easeOutCubic(
          clamp01((closeT - stagger) / (1 - stagger)),
        );
        pinkEl.style.transform = `translate3d(0, ${((1 - pinkClose) * 102).toFixed(2)}%, 0)`;
        blackEl.style.transform = `translate3d(0, ${((1 - blackClose) * 102).toFixed(2)}%, 0)`;
      } else {
        // Opening phase (sweeps upward) with black leading and pink trailing edge
        const openT = clamp01((p - openStart) / Math.max(0.01, 1 - openStart));
        const blackOpen = easeOutCubic(clamp01(openT / (1 - stagger)));
        const pinkOpen = easeOutCubic(
          clamp01((openT - stagger) / (1 - stagger)),
        );
        blackEl.style.transform = `translate3d(0, ${(-blackOpen * 102).toFixed(2)}%, 0)`;
        pinkEl.style.transform = `translate3d(0, ${(-pinkOpen * 102).toFixed(2)}%, 0)`;
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = () => {
      if (document.hidden || !isNearBoundary) {
        rafId = null;
        return;
      }

      const diff = targetP - smoothedP;
      if (Math.abs(diff) < 0.0005) {
        smoothedP = targetP;
        applyProgress(smoothedP);
        rafId = null;
        return;
      }

      smoothedP += diff * damping;
      applyProgress(smoothedP);
      rafId = window.requestAnimationFrame(tick);
    };

    const syncScroll = () => {
      targetP = computeRawProgress();
      if (!document.hidden && isNearBoundary && rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      syncRunwayHeight();
      syncScroll();
    });
    resizeObserver.observe(stickyEl);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isNearBoundary = entries.some((entry) => entry.isIntersecting);
        if (!isNearBoundary) {
          stopLoop();
          targetP = computeRawProgress();
          smoothedP = targetP;
          applyProgress(smoothedP);
        } else {
          syncScroll();
        }
      },
      { rootMargin: "120% 0px 120% 0px", threshold: 0.01 },
    );
    intersectionObserver.observe(runwayEl);

    const handleVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else syncScroll();
    };

    syncRunwayHeight();
    targetP = computeRawProgress();
    smoothedP = targetP;
    applyProgress(smoothedP);

    window.addEventListener("scroll", syncScroll, { passive: true });
    window.addEventListener("resize", syncRunwayHeight, { passive: true });
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      stopLoop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      window.removeEventListener("scroll", syncScroll);
      window.removeEventListener("resize", syncRunwayHeight);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      runwayEl.style.minHeight = "";
    };
  }, []);

  return (
    <div
      ref={runwayRef}
      data-cert-boundary-runway
      className="cert-boundary-runway"
    >
      <div
        ref={stickyRef}
        data-cert-boundary-sticky
        data-boundary-revealed="false"
        className="cert-boundary-sticky"
      >
        {children}
      </div>

      <div
        ref={shutterRef}
        data-cert-boundary-shutter
        data-active="false"
        data-progress="0"
        aria-hidden="true"
        className="cert-boundary-shutter"
      >
        <div
          ref={pinkRef}
          className="cert-boundary-shutter-layer cert-boundary-shutter-pink"
        />
        <div
          ref={blackRef}
          className="cert-boundary-shutter-layer cert-boundary-shutter-black"
        />
      </div>
    </div>
  );
}

export default ProjectsToCertificatesShutter;
