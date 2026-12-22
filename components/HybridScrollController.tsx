"use client";

import { useEffect } from "react";
import { getStripeShutterTotalMs } from "@/components/ui/StripeShutter";
import {
  STAGE_IDS,
  getStageScrollY,
  getStageStops,
  jumpToStageInstant,
  parseStageHash,
  replaceStageHash,
  resolveStageIdAtScrollY,
  stageIndexOf,
  type StageId,
} from "@/lib/stage-registry";

const QUIET_GAP_MS = 180;
const BIO_SETTLE_LOCK_MS = 380;
const TOUCH_SWIPE_THRESHOLD_PX = 40;
const MIN_WHEEL_DELTA_PX = 4;

function normalizeWheelDeltaY(event: WheelEvent): number {
  if (event.deltaMode === 1) return event.deltaY * 16;
  if (event.deltaMode === 2) return event.deltaY * window.innerHeight;
  return event.deltaY;
}

function isEditableOrModalTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], [data-visitor-recon-modal], [role="dialog"]',
    )
  ) {
    return true;
  }
  return false;
}

function isRootScrollLocked(): boolean {
  return document.documentElement.style.overflow === "hidden";
}

function isLoaderBlockingPage(): boolean {
  const loader = document.querySelector<HTMLElement>("[data-loader-runner]");
  return Boolean(loader && loader.dataset.done !== "true");
}

function canNestedContainerScroll(
  target: EventTarget | null,
  direction: 1 | -1,
): boolean {
  if (!(target instanceof Element)) return false;
  let el: HTMLElement | null = target as HTMLElement;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = getComputedStyle(el);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      el.scrollHeight > el.clientHeight + 2
    ) {
      if (direction > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 2) {
        return true;
      }
      if (direction < 0 && el.scrollTop > 2) {
        return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * Option 5 Hybrid Scroll Controller:
 * - `Hero (#start) <-> Bio (#bio)` remains natively scroll-scrubbed (zero interception).
 * - `Bio <-> Skills <-> Projects <-> Certificates <-> Connect` steps discretely:
 *   1 intentional gesture (wheel, touch swipe >= 40px, or keyboard) triggers
 *   strictly 1 ten-stripe bottom-up shutter transition with inertia tail filtering.
 * - Passively syncs URL `#hash` via `history.replaceState` and handles `hashchange`.
 * - Completely disables gesture interception under `prefers-reduced-motion: reduce`.
 */
export function HybridScrollController() {
  useEffect(() => {
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let lastReportedStage: StageId = resolveStageIdAtScrollY(window.scrollY);

    const syncHashPassive = () => {
      const stage = resolveStageIdAtScrollY(window.scrollY);
      if (stage !== lastReportedStage) {
        lastReportedStage = stage;
        replaceStageHash(stage);
      }
    };

    let hashAlignRaf = 0;
    const handleHashChange = () => {
      const target = parseStageHash(window.location.hash);
      if (!target) return;
      jumpToStageInstant(target);
      lastReportedStage = target;
      if (hashAlignRaf) window.cancelAnimationFrame(hashAlignRaf);
      // Re-align after browser finishes any same-document native anchor scroll
      hashAlignRaf = window.requestAnimationFrame(() => {
        hashAlignRaf = 0;
        jumpToStageInstant(target);
        lastReportedStage = target;
      });
    };

    window.addEventListener("hashchange", handleHashChange);

    if (reducedMotion) {
      window.addEventListener("scroll", syncHashPassive, { passive: true });
      return () => {
        window.removeEventListener("hashchange", handleHashChange);
        window.removeEventListener("scroll", syncHashPassive);
      };
    }

    const styles = getComputedStyle(document.documentElement);
    const shutterMs = getStripeShutterTotalMs(styles);

    let lockedUntilMs = 0;
    let lastJumpTs = 0;
    let lastWheelTs = 0;
    let lastAbsDelta = 0;
    let tailPeak = 0;
    let lastScrollY = window.scrollY;
    let activeTouch: {
      startX: number;
      startY: number;
      target: EventTarget | null;
      consumed: boolean;
    } | null = null;

    const armCooldown = (now: number, absDelta: number, durationMs: number) => {
      lastJumpTs = now;
      lockedUntilMs = now + durationMs;
      lastWheelTs = now;
      lastAbsDelta = absDelta;
      tailPeak = Math.max(tailPeak * 0.5, absDelta);
    };

    const canAcceptImpulse = (now: number, absDelta: number): boolean => {
      const quietGap = now - lastWheelTs;
      if (now < lockedUntilMs) {
        lastWheelTs = now;
        lastAbsDelta = absDelta;
        if (absDelta > tailPeak) tailPeak = absDelta;
        return false;
      }

      if (quietGap >= QUIET_GAP_MS) {
        tailPeak = absDelta;
        return true;
      }

      const isRisingImpulse =
        absDelta > Math.max(45, lastAbsDelta * 1.45, tailPeak * 0.9) &&
        now - lastJumpTs >= shutterMs + 60;

      lastWheelTs = now;
      lastAbsDelta = absDelta;
      if (isRisingImpulse) {
        tailPeak = absDelta;
        return true;
      }
      if (absDelta > tailPeak) tailPeak = absDelta;
      return false;
    };

    const stepToStage = (
      targetId: StageId,
      now: number,
      absDelta: number,
    ) => {
      const stops = getStageStops();
      const top = getStageScrollY(targetId, stops);
      armCooldown(now, absDelta, shutterMs);
      lastReportedStage = targetId;
      window.scrollTo({ top, left: 0, behavior: "instant" });
      replaceStageHash(targetId);
      window.dispatchEvent(new Event("scroll"));
    };

    const handleScroll = () => {
      const stops = getStageStops();
      const y = window.scrollY;
      const now = performance.now();

      // Detect native downward arrival crossing into #bio and lock briefly so bursts settle on #bio
      if (lastScrollY < stops.bio - 16 && y >= stops.bio - 2) {
        if (y > stops.bio + 2) {
          window.scrollTo({ top: stops.bio, left: 0, behavior: "instant" });
        }
        armCooldown(now, lastAbsDelta, BIO_SETTLE_LOCK_MS);
        lastReportedStage = "bio";
        replaceStageHash("bio");
        lastScrollY = window.scrollY;
        return;
      }

      // Detect upward arrival crossing from #skills into #bio and arm settle lock
      if (lastScrollY >= stops.skills - 2 && y < stops.skills - 2 && y >= stops.bio - 2) {
        armCooldown(now, lastAbsDelta, Math.max(shutterMs, BIO_SETTLE_LOCK_MS));
      }

      lastScrollY = window.scrollY;
      syncHashPassive();
    };

    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      if (isRootScrollLocked() || isLoaderBlockingPage()) return;
      if (isEditableOrModalTarget(event.target)) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;

      const deltaY = normalizeWheelDeltaY(event);
      const absDelta = Math.abs(deltaY);
      if (absDelta < MIN_WHEEL_DELTA_PX) return;

      const dir: 1 | -1 = deltaY > 0 ? 1 : -1;
      const now = performance.now();
      const stops = getStageStops();
      const y = window.scrollY;

      // Inside Hero -> Bio native scrub zone
      if (y < stops.bio - 2) {
        // Prevent a single massive flick inside Hero from blowing past #bio into #skills
        if (dir > 0 && y + deltaY >= stops.bio) {
          event.preventDefault();
          window.scrollTo({ top: stops.bio, left: 0, behavior: "instant" });
          lastReportedStage = "bio";
          lastScrollY = stops.bio;
          replaceStageHash("bio");
          window.dispatchEvent(new Event("scroll"));
          armCooldown(now, absDelta, BIO_SETTLE_LOCK_MS);
          return;
        }
        lastWheelTs = now;
        lastAbsDelta = absDelta;
        return;
      }

      // Nested scrollable containers still have travel in this direction
      if (canNestedContainerScroll(event.target, dir)) return;

      const currentId = resolveStageIdAtScrollY(y, stops);
      const currentIdx = stageIndexOf(currentId);

      // Tall #connect document-flow travel safety
      if (currentId === "connect") {
        if (dir > 0 && y < stops.maxScroll - 2) return;
        if (dir < 0 && y > stops.connect + 2) return;
      }

      // Bio seam: scrolling upward hands back to native scrubbing into Hero once inertia clears
      if (currentId === "bio" && dir < 0) {
        if (
          now < lockedUntilMs ||
          (now - lastWheelTs < QUIET_GAP_MS &&
            absDelta <= Math.max(45, lastAbsDelta * 1.45, tailPeak * 0.9))
        ) {
          event.preventDefault();
          lastWheelTs = now;
          lastAbsDelta = absDelta;
          return;
        }
        lastWheelTs = now;
        lastAbsDelta = absDelta;
        return;
      }

      // Boundary clamps
      const nextIdx = currentIdx + dir;
      if (nextIdx < 1 || nextIdx >= STAGE_IDS.length) {
        event.preventDefault();
        lastWheelTs = now;
        lastAbsDelta = absDelta;
        return;
      }

      event.preventDefault();
      if (!canAcceptImpulse(now, absDelta)) return;

      stepToStage(STAGE_IDS[nextIdx], now, absDelta);
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        activeTouch = null;
        return;
      }
      if (isRootScrollLocked() || isLoaderBlockingPage()) return;
      if (isEditableOrModalTarget(event.target)) return;
      const touch = event.touches[0];
      activeTouch = {
        startX: touch.clientX,
        startY: touch.clientY,
        target: event.target,
        consumed: false,
      };
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (!activeTouch || event.touches.length !== 1) return;
      if (isRootScrollLocked() || isLoaderBlockingPage()) return;

      const touch = event.touches[0];
      const dx = activeTouch.startX - touch.clientX;
      const dy = activeTouch.startY - touch.clientY;
      if (Math.abs(dx) > Math.abs(dy)) return;
      if (Math.abs(dy) < 4) return;

      const dir: 1 | -1 = dy > 0 ? 1 : -1;
      const stops = getStageStops();
      const y = window.scrollY;

      // Native scrub inside Hero <-> Bio (unless swiping down from Bio to Skills)
      if (y < stops.bio - 2) return;
      if (canNestedContainerScroll(activeTouch.target, dir)) return;

      const currentId = resolveStageIdAtScrollY(y, stops);
      if (currentId === "bio" && dir < 0) return;
      if (currentId === "connect") {
        if (dir > 0 && y < stops.maxScroll - 2) return;
        if (dir < 0 && y > stops.connect + 2) return;
      }

      event.preventDefault();
      if (activeTouch.consumed || Math.abs(dy) < TOUCH_SWIPE_THRESHOLD_PX) return;

      const now = performance.now();
      if (now < lockedUntilMs) return;

      const nextIdx = stageIndexOf(currentId) + dir;
      if (nextIdx < 1 || nextIdx >= STAGE_IDS.length) return;

      activeTouch.consumed = true;
      stepToStage(STAGE_IDS[nextIdx], now, Math.abs(dy));
    };

    const handleTouchEnd = () => {
      activeTouch = null;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isRootScrollLocked() || isLoaderBlockingPage()) return;

      const key = event.key;
      if (isEditableOrModalTarget(event.target)) {
        // Prevent non-scrolling inputs/textareas from bubbling PageUp/PageDown to window scroll
        if (
          (key === "PageUp" || key === "PageDown") &&
          !canNestedContainerScroll(event.target, key === "PageDown" ? 1 : -1)
        ) {
          event.preventDefault();
        }
        return;
      }
      if (
        key === " " &&
        event.target instanceof Element &&
        event.target.closest("button, a, summary")
      ) {
        return;
      }

      const stops = getStageStops();
      const y = window.scrollY;

      if (key === "Home") {
        event.preventDefault();
        jumpToStageInstant("start");
        lastReportedStage = "start";
        return;
      }

      if (key === "End") {
        event.preventDefault();
        jumpToStageInstant("connect");
        lastReportedStage = "connect";
        return;
      }

      let dir: 1 | -1 | 0 = 0;
      if (key === "ArrowDown" || key === "PageDown" || (key === " " && !event.shiftKey)) {
        dir = 1;
      } else if (key === "ArrowUp" || key === "PageUp" || (key === " " && event.shiftKey)) {
        dir = -1;
      }
      if (dir === 0) return;

      const currentId = resolveStageIdAtScrollY(y, stops);
      const currentIdx = stageIndexOf(currentId);

      // Keep Hero <-> Bio native for upward keys on Bio, but clamp downward keys that would skip #bio
      if (currentId === "start") {
        if (dir > 0 && (key === "PageDown" || key === " ")) {
          const stepPx = window.innerHeight * 0.875;
          if (y + stepPx >= stops.bio) {
            event.preventDefault();
            stepToStage("bio", performance.now(), 120);
          }
        }
        return;
      }
      if (currentId === "bio" && dir < 0) {
        if (performance.now() < lockedUntilMs) {
          event.preventDefault();
        }
        return;
      }
      if (canNestedContainerScroll(event.target, dir)) return;
      if (currentId === "connect") {
        if (dir > 0 && y < stops.maxScroll - 2) return;
        if (dir < 0 && y > stops.connect + 2) return;
      }

      const nextIdx = currentIdx + dir;
      if (nextIdx < 1 || nextIdx >= STAGE_IDS.length) return;

      const now = performance.now();
      event.preventDefault();
      if (now < lockedUntilMs) return;

      stepToStage(STAGE_IDS[nextIdx], now, 120);
    };

    const handleJumpSync = () => {
      const stage = resolveStageIdAtScrollY(window.scrollY);
      lastReportedStage = stage;
      lastScrollY = window.scrollY;
      lockedUntilMs = 0;
      tailPeak = 0;
      lastAbsDelta = 0;
    };

    const handleResize = () => {
      if (isLoaderBlockingPage() || isRootScrollLocked()) return;
      if (lastReportedStage === "start") return;
      const stops = getStageStops();
      const targetTop = getStageScrollY(lastReportedStage, stops);
      if (lastReportedStage === "connect" && window.scrollY > stops.connect + 2) {
        return;
      }
      if (Math.abs(window.scrollY - targetTop) > 4) {
        window.scrollTo({ top: targetTop, left: 0, behavior: "instant" });
        lastScrollY = targetTop;
        window.dispatchEvent(new Event("portfolio:jump-sync"));
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    window.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("portfolio:jump-sync", handleJumpSync);

    return () => {
      if (hashAlignRaf) window.cancelAnimationFrame(hashAlignRaf);
      window.removeEventListener("hashchange", handleHashChange);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("touchcancel", handleTouchEnd);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("portfolio:jump-sync", handleJumpSync);
    };
  }, []);

  return null;
}

export default HybridScrollController;
