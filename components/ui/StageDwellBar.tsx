"use client";

import { useEffect, useRef } from "react";
import { readCssDurationMs } from "@/components/ui/PixelSkillsBanner";
import { getStageStops, resolveStageIdAtScrollY } from "@/lib/stage-registry";

const SETTLE_EPSILON = 0.0005;
const DT_MAX_SEC = 0.05;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function computeTargetState(): {
  loaderBlocking: boolean;
  stage: string;
  progress: number;
  visible: boolean;
} {
  const loader = document.querySelector<HTMLElement>("[data-loader-runner]");
  if (loader && loader.dataset.done !== "true") {
    return {
      loaderBlocking: true,
      stage: "start",
      progress: 0,
      visible: false,
    };
  }

  const stops = getStageStops();
  const scrollY = Math.max(0, window.scrollY);
  const stage = resolveStageIdAtScrollY(scrollY, stops);

  if (stage === "connect") {
    return {
      loaderBlocking: false,
      stage: "connect",
      progress: 1,
      visible: false,
    };
  }

  let progress = 0;
  if (stage === "start") {
    progress = clamp01(scrollY / Math.max(1, stops.bio)) * 0.25;
  } else if (stage === "bio") {
    progress = 0.25;
  } else if (stage === "skills") {
    progress = 0.5;
  } else if (stage === "projects") {
    progress = 0.75;
  } else if (stage === "certificates") {
    progress = 1;
  }

  return {
    loaderBlocking: false,
    stage,
    progress,
    visible: true,
  };
}

/**
 * Minimal flat top-edge `4px` hairline indicator:
 * - Continuous `0 -> 0.25` progress across the natively scrubbed `Hero -> Bio` range.
 * - Discrete stage step progress (`0.25 -> 1.0`) across `Bio -> Certificates` for monotonic flow.
 * - Driven directly on a DOM ref via compositor-only `scaleX(...)` with frame-rate-independent
 *   exponential damping (stops `rAF` once settled; zero overshoot, zero React state churn).
 * - Hidden on `#connect`, during initial loader, and under `prefers-reduced-motion: reduce`
 *   (still updates transform/data-progress instantaneously with zero damping frames).
 */
export function StageDwellBar() {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const trackEl = trackRef.current;
    const fillEl = fillRef.current;
    if (!trackEl || !fillEl) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const styles = getComputedStyle(document.documentElement);
    const tauSec = Math.max(
      0.02,
      readCssDurationMs(styles, "--dwell-bar-tau-ms", 100) / 1000,
    );

    let initialized = false;
    let current = 0;
    let target = 0;
    let rafId = 0;
    let prevTime = 0;

    const applyTransform = (value: number) => {
      const clamped = clamp01(value);
      const formatted = clamped.toFixed(4);
      trackEl.dataset.progress = formatted;
      fillEl.style.transform = `scaleX(${formatted})`;
    };

    const stopRaf = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      const dt = Math.min(DT_MAX_SEC, Math.max(0.001, (now - prevTime) * 0.001));
      prevTime = now;

      const delta = target - current;
      if (Math.abs(delta) <= SETTLE_EPSILON) {
        current = target;
        applyTransform(current);
        return;
      }

      const alpha = 1 - Math.exp(-dt / tauSec);
      current = clamp01(current + delta * alpha);
      if (Math.abs(target - current) <= SETTLE_EPSILON) {
        current = target;
        applyTransform(current);
        return;
      }

      applyTransform(current);
      rafId = window.requestAnimationFrame(tick);
    };

    const ensureLoop = () => {
      if (rafId) return;
      prevTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const syncTarget = () => {
      const next = computeTargetState();
      if (next.loaderBlocking) {
        stopRaf();
        trackEl.dataset.visible = "false";
        return;
      }

      trackEl.dataset.stage = next.stage;
      trackEl.dataset.visible = reducedMotion
        ? "false"
        : next.visible
          ? "true"
          : "false";
      target = clamp01(next.progress);

      if (reducedMotion || !initialized) {
        stopRaf();
        initialized = true;
        current = target;
        applyTransform(current);
        return;
      }

      if (Math.abs(target - current) <= SETTLE_EPSILON) {
        stopRaf();
        current = target;
        applyTransform(current);
        return;
      }

      ensureLoop();
    };

    const loaderEl = document.querySelector<HTMLElement>("[data-loader-runner]");
    const loaderObserver = loaderEl ? new MutationObserver(syncTarget) : null;
    if (loaderEl && loaderObserver) {
      loaderObserver.observe(loaderEl, {
        attributes: true,
        attributeFilter: ["data-done"],
      });
    }

    syncTarget();
    window.addEventListener("scroll", syncTarget, { passive: true });
    window.addEventListener("resize", syncTarget, { passive: true });
    window.addEventListener("portfolio:jump-sync", syncTarget);
    window.addEventListener("portfolio:shutter-idle", syncTarget);
    window.addEventListener("hashchange", syncTarget);
    window.addEventListener("popstate", syncTarget);

    return () => {
      stopRaf();
      loaderObserver?.disconnect();
      window.removeEventListener("scroll", syncTarget);
      window.removeEventListener("resize", syncTarget);
      window.removeEventListener("portfolio:jump-sync", syncTarget);
      window.removeEventListener("portfolio:shutter-idle", syncTarget);
      window.removeEventListener("hashchange", syncTarget);
      window.removeEventListener("popstate", syncTarget);
    };
  }, []);

  return (
    <div
      ref={trackRef}
      data-stage-dwell-bar
      data-visible="false"
      data-stage="start"
      data-progress="0"
      aria-hidden="true"
      className="stage-dwell-bar"
    >
      <div
        ref={fillRef}
        data-stage-dwell-fill
        className="stage-dwell-fill"
      />
    </div>
  );
}

export default StageDwellBar;
