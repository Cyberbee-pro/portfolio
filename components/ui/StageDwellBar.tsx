"use client";

import { useEffect, useRef } from "react";

/**
 * Minimal flat bottom-edge `2px` hairline indicator tracking scroll progress
 * (`0 -> 1`) through the current home-page stage runway before the next
 * 10-stripe shutter fires. Hidden on `#connect` and under reduced motion.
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

      const heroRunway =
        document.querySelector<HTMLElement>(".hero-scroll-runway");
      const certRunway = document.querySelector<HTMLElement>(
        "[data-cert-boundary-runway]",
      );
      const connectRunway = document.querySelector<HTMLElement>(
        "[data-connect-boundary-runway]",
      );

      if (!heroRunway) {
        trackEl.dataset.visible = "false";
        return;
      }

      const scrollY = Math.max(0, window.scrollY);
      const vh = Math.max(1, window.innerHeight);
      const heroMaxScroll = Math.max(1, heroRunway.offsetHeight - vh);
      const stageDwellPx = heroMaxScroll / 4;

      const certTop = certRunway
        ? Math.round(certRunway.getBoundingClientRect().top + scrollY)
        : heroMaxScroll;
      const connectTop = connectRunway
        ? Math.round(connectRunway.getBoundingClientRect().top + scrollY)
        : certTop + stageDwellPx;

      // Hide on #connect (final stop)
      if (scrollY >= connectTop - 2) {
        trackEl.dataset.visible = "false";
        fillEl.style.transform = "scaleX(1)";
        trackEl.dataset.stage = "connect";
        trackEl.dataset.progress = "1.0000";
        return;
      }

      let stage = "hero";
      let progress = 0;

      if (scrollY >= certTop - 2) {
        stage = "certificates";
        const certSpan = Math.max(1, connectTop - certTop);
        progress = Math.min(1, Math.max(0, (scrollY - certTop) / certSpan));
      } else {
        const clampedY = Math.min(heroMaxScroll, Math.max(0, scrollY));
        const stageIdx = Math.min(
          3,
          Math.floor(clampedY / Math.max(1, stageDwellPx)),
        );
        const stageNames = ["hero", "bio", "skills", "projects"] as const;
        stage = stageNames[stageIdx] ?? "hero";
        progress = Math.min(
          1,
          Math.max(
            0,
            (clampedY - stageIdx * stageDwellPx) / Math.max(1, stageDwellPx),
          ),
        );
      }

      trackEl.dataset.visible = "true";
      trackEl.dataset.stage = stage;
      trackEl.dataset.progress = progress.toFixed(4);
      fillEl.style.transform = `scaleX(${progress.toFixed(4)})`;
    };

    const loaderEl = document.querySelector<HTMLElement>("[data-loader-runner]");
    const loaderObserver = loaderEl
      ? new MutationObserver(update)
      : null;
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
      data-stage="hero"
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
