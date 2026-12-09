"use client";

import { useEffect, useRef, type ReactNode } from "react";
import {
  readCssDurationMs,
  readCssFloat,
} from "@/components/ui/PixelSkillsBanner";

export interface ProjectsToCertificatesShutterProps {
  children: ReactNode;
}

/**
 * Threshold-triggered dual-layer pink-then-black stage shutter between
 * `ProjectsSection` (`<AsciiAquarium />`) and `CertificatesSection` (`<GridPulse />`).
 * Mirrors `HeroRevealStage.tsx`'s exact `.page-wipe-stage` timing, mechanical easing,
 * and bidirectional threshold snap while keeping scroll unlocked at rest and collapsing
 * to a static boundary under `prefers-reduced-motion: reduce`.
 */
export function ProjectsToCertificatesShutter({
  children,
}: ProjectsToCertificatesShutterProps) {
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const wipeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const runwayEl = runwayRef.current;
    const shellEl = shellRef.current;
    const wipeEl = wipeRef.current;
    if (!runwayEl || !shellEl || !wipeEl) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const setShellState = (revealed: boolean, instant = false) => {
      shellEl.dataset.active = revealed ? "true" : "false";
      shellEl.dataset.boundaryRevealed = revealed ? "true" : "false";
      shellEl.style.pointerEvents = revealed ? "auto" : "none";
      shellEl.inert = !revealed;
      if (revealed && instant) {
        shellEl.dataset.instantReveal = "true";
      } else {
        delete shellEl.dataset.instantReveal;
      }
    };

    if (reducedMotion) {
      wipeEl.dataset.wipeActive = "false";
      setShellState(true, true);
      return;
    }

    const styles = getComputedStyle(document.documentElement);
    const wipeTotalMs =
      readCssDurationMs(styles, "--page-wipe-lead-delay-ms", 90) +
      readCssDurationMs(styles, "--page-wipe-delay-ms", 90) +
      readCssDurationMs(styles, "--page-wipe-ms", 380);
    const thresholdRatio = Math.min(
      0.25,
      Math.max(0.01, readCssFloat(styles, "--cert-shutter-threshold", 0.08)),
    );

    const getDownThresholdPx = () =>
      Math.max(40, Math.round(Math.max(1, window.innerHeight) * thresholdRatio));

    const getUpThresholdPx = () =>
      Math.max(
        24,
        Math.round(Math.max(1, window.innerHeight) * thresholdRatio * 0.6),
      );

    const getRunwayPageTop = () =>
      Math.max(
        0,
        Math.round(runwayEl.getBoundingClientRect().top + window.scrollY),
      );

    let isWipeTriggered = false;
    let isShellActive = false;
    let revealTimerId: number | null = null;

    const clearRevealTimer = () => {
      if (revealTimerId !== null) {
        window.clearTimeout(revealTimerId);
        revealTimerId = null;
      }
    };

    const applyShell = (revealed: boolean, instant = false) => {
      isShellActive = revealed;
      setShellState(revealed, instant);
    };

    const syncBoundary = (immediate = false) => {
      const vh = Math.max(1, window.innerHeight);
      const rect = runwayEl.getBoundingClientRect();
      const downThresholdPx = getDownThresholdPx();
      const upThresholdPx = getUpThresholdPx();
      const enteredPx = vh - rect.top;

      if (immediate) {
        clearRevealTimer();
        const inCerts = rect.top <= upThresholdPx;
        isWipeTriggered = inCerts;
        wipeEl.dataset.wipeActive = inCerts ? "true" : "false";
        applyShell(inCerts, inCerts);
        return;
      }

      if (!isWipeTriggered) {
        if (enteredPx >= downThresholdPx) {
          isWipeTriggered = true;
          wipeEl.dataset.wipeActive = "true";
          clearRevealTimer();

          if (wipeTotalMs <= 0) {
            if (runwayEl.getBoundingClientRect().top > 0) {
              window.scrollTo({ top: getRunwayPageTop(), behavior: "instant" });
            }
            applyShell(true);
          } else {
            revealTimerId = window.setTimeout(() => {
              revealTimerId = null;
              if (!isWipeTriggered) return;
              if (runwayEl.getBoundingClientRect().top > 0) {
                window.scrollTo({ top: getRunwayPageTop(), behavior: "instant" });
              }
              applyShell(true);
            }, wipeTotalMs);
          }
        }
        return;
      }

      if (!isShellActive) {
        if (enteredPx < downThresholdPx) {
          clearRevealTimer();
          isWipeTriggered = false;
          wipeEl.dataset.wipeActive = "false";
          applyShell(false);
        }
        return;
      }

      if (rect.top >= upThresholdPx) {
        clearRevealTimer();
        isWipeTriggered = false;
        applyShell(false);
        if (rect.top < vh) {
          const projectsEndTop = Math.max(0, getRunwayPageTop() - vh);
          window.scrollTo({ top: projectsEndTop, behavior: "instant" });
        }
        wipeEl.dataset.wipeActive = "false";
      }
    };

    const handleViewportChange = () => {
      syncBoundary(false);
    };

    const resizeObserver = new ResizeObserver(handleViewportChange);
    resizeObserver.observe(runwayEl);

    syncBoundary(true);

    window.addEventListener("scroll", handleViewportChange, { passive: true });
    window.addEventListener("resize", handleViewportChange, { passive: true });

    return () => {
      clearRevealTimer();
      resizeObserver.disconnect();
      window.removeEventListener("scroll", handleViewportChange);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, []);

  return (
    <div
      ref={runwayRef}
      data-cert-boundary-runway
      className="cert-boundary-runway"
    >
      <div
        ref={wipeRef}
        data-page-wipe-stage
        data-cert-boundary-shutter
        data-wipe-active="false"
        aria-hidden="true"
        className="page-wipe-stage cert-boundary-shutter"
      >
        <div data-page-wipe-pink className="page-wipe-layer page-wipe-pink" />
        <div data-page-wipe-black className="page-wipe-layer page-wipe-black" />
      </div>

      <div
        ref={shellRef}
        data-cert-boundary-shell
        data-boundary-revealed="false"
        data-active="false"
        className="cert-boundary-shell"
      >
        {children}
      </div>
    </div>
  );
}

export default ProjectsToCertificatesShutter;
