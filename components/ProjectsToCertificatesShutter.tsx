"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { readCssFloat } from "@/components/ui/PixelSkillsBanner";
import {
  StripeShutter,
  getStripeShutterTotalMs,
} from "@/components/ui/StripeShutter";

export interface ProjectsToCertificatesShutterProps {
  children: ReactNode;
}

/**
 * Overlapping boundary 10-stripe bottom-up shutter between `ProjectsSection`
 * and `CertificatesSection`. Pins `CertificatesSection` for a full uniform
 * `--stage-dwell` span with normalized hysteresis and interruptible reversal.
 */
export function ProjectsToCertificatesShutter({
  children,
}: ProjectsToCertificatesShutterProps) {
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const wipeRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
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
    const wipeTotalMs = getStripeShutterTotalMs(styles);
    const anchorRatio =
      Math.max(10, readCssFloat(styles, "--stage-anchor-vh", 25)) / 100;
    const hysteresis = Math.min(
      0.25,
      Math.max(0.02, readCssFloat(styles, "--stage-shutter-hysteresis", 0.08)),
    );

    const getUpThresholdPx = () =>
      Math.max(
        14,
        Math.round(Math.max(1, window.innerHeight) * anchorRatio * hysteresis),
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
      const rect = runwayEl.getBoundingClientRect();
      const upThresholdPx = getUpThresholdPx();
      const enteredBoundary = rect.top <= 2;

      if (immediate) {
        clearRevealTimer();
        isWipeTriggered = enteredBoundary;
        wipeEl.dataset.wipeActive = enteredBoundary ? "true" : "false";
        wipeEl.dataset.shutterCover = "false";
        applyShell(enteredBoundary, enteredBoundary);
        return;
      }

      if (!isWipeTriggered) {
        if (enteredBoundary) {
          isWipeTriggered = true;
          wipeEl.dataset.wipeActive = "true";
          clearRevealTimer();

          if (wipeTotalMs <= 0) {
            wipeEl.dataset.shutterCover = "false";
            applyShell(true);
          } else {
            wipeEl.dataset.shutterCover = "true";
            revealTimerId = window.setTimeout(() => {
              revealTimerId = null;
              if (!isWipeTriggered) return;
              applyShell(true);
              wipeEl.dataset.shutterCover = "false";
            }, wipeTotalMs);
          }
        }
        return;
      }

      if (!isShellActive) {
        if (rect.top > upThresholdPx) {
          clearRevealTimer();
          isWipeTriggered = false;
          wipeEl.dataset.wipeActive = "false";
          applyShell(false);
          revealTimerId = window.setTimeout(() => {
            revealTimerId = null;
            if (isWipeTriggered) return;
            wipeEl.dataset.shutterCover = "false";
          }, wipeTotalMs);
        }
        return;
      }

      if (rect.top > upThresholdPx) {
        clearRevealTimer();
        isWipeTriggered = false;
        applyShell(false);
        wipeEl.dataset.shutterCover = "true";
        wipeEl.dataset.wipeActive = "false";
        revealTimerId = window.setTimeout(() => {
          revealTimerId = null;
          if (isWipeTriggered) return;
          wipeEl.dataset.shutterCover = "false";
        }, wipeTotalMs);
      }
    };

    const handleViewportChange = () => syncBoundary(false);
    const handleJumpSync = () => syncBoundary(true);

    const resizeObserver = new ResizeObserver(handleViewportChange);
    resizeObserver.observe(runwayEl);

    syncBoundary(true);

    window.addEventListener("scroll", handleViewportChange, { passive: true });
    window.addEventListener("resize", handleViewportChange, { passive: true });
    window.addEventListener("portfolio:jump-sync", handleJumpSync);

    return () => {
      clearRevealTimer();
      resizeObserver.disconnect();
      window.removeEventListener("scroll", handleViewportChange);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("portfolio:jump-sync", handleJumpSync);
    };
  }, []);

  return (
    <div
      ref={runwayRef}
      data-cert-boundary-runway
      className="cert-boundary-runway"
    >
      <StripeShutter
        ref={wipeRef}
        mode="stage"
        data-page-wipe-stage
        data-cert-boundary-shutter
        className="cert-boundary-shutter"
      />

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
