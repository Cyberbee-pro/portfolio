"use client";

import { useEffect, useRef } from "react";
import { getStageStops, resolveStageIdAtScrollY } from "@/lib/stage-registry";

/**
 * Minimal flat bottom-edge `2px` hairline indicator:
 * - Continuous `0 -> 1` progress across the natively scrubbed `Hero -> Bio` range.
 * - Discrete stage step progress (`1/4 -> 4/4`) across `Bio -> Certificates`.
 * - Hidden on `#connect`, during initial loader, and under `prefers-reduced-motion: reduce`.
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
    if (reducedMotion) {
      trackEl.dataset.visible = "false";
      return;
    }

    const update = () => {
      const loader = document.querySelector<HTMLElement>("[data-loader-runner]");
      if (loader && loader.dataset.done !== "true") {
        trackEl.dataset.visible = "false";
        return;
      }

      const stops = getStageStops();
      const scrollY = Math.max(0, window.scrollY);
      const stage = resolveStageIdAtScrollY(scrollY, stops);

      if (stage === "connect") {
        trackEl.dataset.visible = "false";
        trackEl.dataset.stage = "connect";
        trackEl.dataset.progress = "1.0000";
        fillEl.style.transform = "scaleX(1)";
        return;
      }

      let progress = 0;
      if (stage === "start") {
        progress = Math.min(1, Math.max(0, scrollY / Math.max(1, stops.bio)));
      } else if (stage === "bio") {
        progress = 0.25;
      } else if (stage === "skills") {
        progress = 0.5;
      } else if (stage === "projects") {
        progress = 0.75;
      } else if (stage === "certificates") {
        progress = 1;
      }

      trackEl.dataset.visible = "true";
      trackEl.dataset.stage = stage;
      trackEl.dataset.progress = progress.toFixed(4);
      fillEl.style.transform = `scaleX(${progress.toFixed(4)})`;
    };

    const loaderEl = document.querySelector<HTMLElement>("[data-loader-runner]");
    const loaderObserver = loaderEl ? new MutationObserver(update) : null;
    if (loaderEl && loaderObserver) {
      loaderObserver.observe(loaderEl, {
        attributes: true,
        attributeFilter: ["data-done"],
      });
    }

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    window.addEventListener("portfolio:jump-sync", update);

    return () => {
      loaderObserver?.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("portfolio:jump-sync", update);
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
