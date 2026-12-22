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

const GESTURE_QUIET_GAP_MS = 210;
const STAGE_SETTLE_LOCK_FLOOR_MS = 760;
const BIO_SETTLE_LOCK_MS = 760;
const REDUCED_SETTLE_LOCK_MS = 220;
const REVERSAL_GRACE_MS = 90;
const WHEEL_STEP_THRESHOLD_PX = 28;
const MIN_WHEEL_DELTA_PX = 2;
const TOUCH_SWIPE_THRESHOLD_PX = 52;
const PROGRAMMATIC_GRACE_MS = 140;

function normalizeWheelDeltaY(event: WheelEvent): number {
  if (event.deltaMode === 1) return event.deltaY * 16;
  if (event.deltaMode === 2) return event.deltaY * window.innerHeight;
  return event.deltaY;
}

function isEditableOrModalTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], [data-visitor-recon-modal], [role="dialog"]',
    ),
  );
}

function isRootScrollLocked(): boolean {
  return document.documentElement.style.overflow === "hidden";
}

function isLoaderBlockingPage(): boolean {
  const loader = document.querySelector<HTMLElement>("[data-loader-runner]");
  return Boolean(loader && loader.dataset.done !== "true");
}

function isRouteShutterActive(): boolean {
  const routeShutter = document.querySelector<HTMLElement>("[data-side-shutter]");
  return Boolean(routeShutter && routeShutter.dataset.shutterPhase !== "idle");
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
 * Option 5 Hybrid Scroll Controller with strict one-stage-per-gesture gating:
 * - `Hero (#start) <-> Bio (#bio)` remains natively scroll-scrubbed, clamped so strong
 *   flicks/swipes/keys cannot blow past `#bio` into `#skills`.
 * - Every stage boundary (`#start <-> #bio <-> #skills <-> #projects <-> #certificates <-> #connect`)
 *   consumes inertia tails via real gesture segmentation (settle cooldown + quiet gap)
 *   so 1 deliberate gesture advances strictly 1 stage.
 * - Native `scroll` runaway clamping prevents scrollbar-drag or OS bounce from skipping stages,
 *   while leaving programmatic `StageSoftKeysDock` / `SideShutterTransition` jumps unobstructed.
 * - Under `prefers-reduced-motion: reduce`, enforces the same one-stage-per-gesture cap
 *   with instantaneous jumps and zero animated shutter delay.
 */
export function HybridScrollController() {
  useEffect(() => {
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const styles = getComputedStyle(document.documentElement);
    const shutterMs = getStripeShutterTotalMs(styles);
    const settleLockMs = reducedMotion
      ? REDUCED_SETTLE_LOCK_MS
      : Math.max(shutterMs + 140, STAGE_SETTLE_LOCK_FLOOR_MS);
    const bioSettleLockMs = reducedMotion
      ? REDUCED_SETTLE_LOCK_MS
      : Math.max(settleLockMs, BIO_SETTLE_LOCK_MS);

    let lastReportedStage: StageId = resolveStageIdAtScrollY(window.scrollY);
    let lastScrollY = window.scrollY;
    let lockedUntilMs = 0;
    let programmaticGraceUntilMs = 0;
    let lastWheelTs = 0;
    let gestureConsumed = false;
    let lastGestureDir: 1 | -1 | 0 = 0;
    let wheelAccumY = 0;
    let hashAlignRaf = 0;
    let isSelfJumpSync = false;
    let activeTouch: {
      startX: number;
      startY: number;
      target: EventTarget | null;
      consumed: boolean;
    } | null = null;

    const resetGestureState = () => {
      gestureConsumed = false;
      wheelAccumY = 0;
      lastGestureDir = 0;
    };

    const syncHashPassive = () => {
      const stage = resolveStageIdAtScrollY(window.scrollY);
      if (stage !== lastReportedStage) {
        lastReportedStage = stage;
        replaceStageHash(stage);
      }
    };

    const armLock = (
      now: number,
      dir: 1 | -1 | 0,
      durationMs: number,
      consumeGesture: boolean,
    ) => {
      lockedUntilMs = Math.max(lockedUntilMs, now + durationMs);
      lastWheelTs = now;
      wheelAccumY = 0;
      if (dir !== 0) lastGestureDir = dir;
      if (consumeGesture) gestureConsumed = true;
    };

    const commitStageJump = (
      targetId: StageId,
      now: number,
      dir: 1 | -1 | 0,
      durationMs = settleLockMs,
    ) => {
      armLock(now, dir, durationMs, true);
      lastReportedStage = targetId;
      if (reducedMotion) {
        programmaticGraceUntilMs = now + PROGRAMMATIC_GRACE_MS;
        isSelfJumpSync = true;
        try {
          jumpToStageInstant(targetId);
        } finally {
          isSelfJumpSync = false;
        }
        lastScrollY = window.scrollY;
        return;
      }
      const stops = getStageStops();
      const top = getStageScrollY(targetId, stops);
      window.scrollTo({ top, left: 0, behavior: "instant" });
      lastScrollY = top;
      replaceStageHash(targetId);
      window.dispatchEvent(new Event("scroll"));
    };

    const canStartNewWheelGesture = (now: number, dir: 1 | -1): boolean => {
      const quietGap = now - lastWheelTs;
      const isReversal = lastGestureDir !== 0 && dir !== lastGestureDir;

      // Always wait out the active settle cooldown
      if (now < lockedUntilMs) {
        lastWheelTs = now;
        wheelAccumY = 0;
        return false;
      }

      // Previous gesture's tail is still streaming — require real quiet gap
      // (or clear opposite-direction reversal after brief grace)
      if (gestureConsumed) {
        if (quietGap >= GESTURE_QUIET_GAP_MS) {
          gestureConsumed = false;
          wheelAccumY = 0;
          return true;
        }
        if (isReversal && quietGap >= REVERSAL_GRACE_MS) {
          gestureConsumed = false;
          wheelAccumY = 0;
          return true;
        }
        lastWheelTs = now;
        wheelAccumY = 0;
        return false;
      }

      // New idle gesture or direction change clears stale accumulator
      if (quietGap >= GESTURE_QUIET_GAP_MS || isReversal) {
        wheelAccumY = 0;
      }
      return true;
    };

    const handleHashChange = () => {
      const target = parseStageHash(window.location.hash);
      if (!target) return;
      programmaticGraceUntilMs = performance.now() + PROGRAMMATIC_GRACE_MS;
      jumpToStageInstant(target);
      lastReportedStage = target;
      lastScrollY = window.scrollY;
      if (hashAlignRaf) window.cancelAnimationFrame(hashAlignRaf);
      // Re-align after browser finishes any same-document native anchor scroll
      hashAlignRaf = window.requestAnimationFrame(() => {
        hashAlignRaf = 0;
        programmaticGraceUntilMs = performance.now() + PROGRAMMATIC_GRACE_MS;
        jumpToStageInstant(target);
        lastReportedStage = target;
        lastScrollY = window.scrollY;
      });
    };

    const handleScroll = () => {
      if (isLoaderBlockingPage() || isRootScrollLocked()) {
        lastScrollY = window.scrollY;
        return;
      }

      const now = performance.now();
      const stops = getStageStops();
      const y = window.scrollY;
      const nextStage = resolveStageIdAtScrollY(y, stops);

      // Leave programmatic jumps (dock multi-stage hops, hash jumps, route shutters) unobstructed
      if (now < programmaticGraceUntilMs || isRouteShutterActive()) {
        lastReportedStage = nextStage;
        lastScrollY = y;
        replaceStageHash(nextStage);
        return;
      }

      const prevIdx = stageIndexOf(lastReportedStage);
      const nextIdx = stageIndexOf(nextStage);

      // Clamp any native scroll runaway (scrollbar drag, OS bounce, momentum) to at most 1 stage
      if (prevIdx >= 0 && nextIdx >= 0 && Math.abs(nextIdx - prevIdx) > 1) {
        const clampedDir: 1 | -1 = nextIdx > prevIdx ? 1 : -1;
        const clampedStage = STAGE_IDS[prevIdx + clampedDir];
        const clampedTop = getStageScrollY(clampedStage, stops);
        programmaticGraceUntilMs = now + PROGRAMMATIC_GRACE_MS;
        window.scrollTo({ top: clampedTop, left: 0, behavior: "instant" });
        armLock(
          now,
          clampedDir,
          clampedStage === "bio" ? bioSettleLockMs : settleLockMs,
          true,
        );
        lastReportedStage = clampedStage;
        lastScrollY = clampedTop;
        replaceStageHash(clampedStage);
        if (reducedMotion) {
          window.dispatchEvent(new Event("portfolio:jump-sync"));
        }
        return;
      }

      // Detect native downward arrival crossing into #bio and lock so bursts settle on #bio
      if (lastScrollY < stops.bio - 16 && y >= stops.bio - 2) {
        if (y > stops.bio + 2) {
          programmaticGraceUntilMs = now + PROGRAMMATIC_GRACE_MS;
          window.scrollTo({ top: stops.bio, left: 0, behavior: "instant" });
        }
        armLock(now, 1, bioSettleLockMs, true);
        lastReportedStage = "bio";
        lastScrollY = stops.bio;
        replaceStageHash("bio");
        return;
      }

      // Detect upward arrival crossing from #skills into #bio and arm settle lock
      if (lastScrollY >= stops.skills - 2 && y < stops.skills - 2 && y >= stops.bio - 2) {
        armLock(now, -1, bioSettleLockMs, true);
      }

      lastScrollY = window.scrollY;
      syncHashPassive();
    };

    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      if (isRootScrollLocked() || isLoaderBlockingPage() || isRouteShutterActive()) {
        return;
      }
      if (isEditableOrModalTarget(event.target)) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;

      const deltaY = normalizeWheelDeltaY(event);
      const absDelta = Math.abs(deltaY);
      if (absDelta === 0) return;

      const dir: 1 | -1 = deltaY > 0 ? 1 : -1;
      const now = performance.now();
      const stops = getStageStops();
      const y = window.scrollY;

      // Inside Hero -> Bio native scrub zone
      if (y < stops.bio - 2) {
        // Keep consuming momentum if a previous gesture just landed or locked
        if (gestureConsumed && now < lockedUntilMs) {
          event.preventDefault();
          lastWheelTs = now;
          return;
        }
        // Prevent a strong downward flick inside Hero from blowing past #bio into #skills
        if (dir > 0 && y + deltaY >= stops.bio - 2) {
          event.preventDefault();
          commitStageJump("bio", now, 1, bioSettleLockMs);
          return;
        }
        // Clear consumed state once quiet gap elapsed inside Hero scrub zone
        if (gestureConsumed && now - lastWheelTs >= GESTURE_QUIET_GAP_MS) {
          gestureConsumed = false;
        }
        lastWheelTs = now;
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

      // Bio seam: scrolling upward hands back to native scrubbing into Hero only once gesture resets
      if (currentId === "bio" && dir < 0) {
        if (!canStartNewWheelGesture(now, dir)) {
          event.preventDefault();
          return;
        }
        // Hold sub-threshold ticks while checking intentional pull-back into Hero
        wheelAccumY += deltaY;
        lastWheelTs = now;
        lastGestureDir = dir;
        if (absDelta < MIN_WHEEL_DELTA_PX && Math.abs(wheelAccumY) < WHEEL_STEP_THRESHOLD_PX) {
          event.preventDefault();
          return;
        }
        if (reducedMotion) {
          event.preventDefault();
          commitStageJump("start", now, -1, settleLockMs);
          return;
        }
        wheelAccumY = 0;
        return;
      }

      // Discrete stage boundary (always prevent native runaway scroll)
      event.preventDefault();

      const nextIdx = currentIdx + dir;
      if (nextIdx < 1 || nextIdx >= STAGE_IDS.length) {
        lastWheelTs = now;
        return;
      }

      if (!canStartNewWheelGesture(now, dir)) return;

      wheelAccumY += deltaY;
      lastWheelTs = now;
      lastGestureDir = dir;

      if (Math.abs(wheelAccumY) < WHEEL_STEP_THRESHOLD_PX) return;

      commitStageJump(STAGE_IDS[nextIdx], now, dir, settleLockMs);
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        activeTouch = null;
        return;
      }
      if (isRootScrollLocked() || isLoaderBlockingPage() || isRouteShutterActive()) {
        return;
      }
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
      if (isRootScrollLocked() || isLoaderBlockingPage() || isRouteShutterActive()) {
        return;
      }

      const touch = event.touches[0];
      const dx = activeTouch.startX - touch.clientX;
      const dy = activeTouch.startY - touch.clientY;
      if (Math.abs(dx) > Math.abs(dy)) return;
      if (Math.abs(dy) < 4) return;

      const dir: 1 | -1 = dy > 0 ? 1 : -1;
      const now = performance.now();
      const stops = getStageStops();
      const y = window.scrollY;

      // Inside Hero <-> Bio scrub zone: cap hard downward flicks at #bio
      if (y < stops.bio - 2) {
        if (activeTouch.consumed || now < lockedUntilMs) {
          event.preventDefault();
          return;
        }
        if (dir > 0 && (y + dy >= stops.bio - 2 || (Math.abs(dy) >= TOUCH_SWIPE_THRESHOLD_PX && y >= stops.bio * 0.45))) {
          event.preventDefault();
          activeTouch.consumed = true;
          commitStageJump("bio", now, 1, bioSettleLockMs);
          return;
        }
        return;
      }

      if (canNestedContainerScroll(activeTouch.target, dir)) return;

      const currentId = resolveStageIdAtScrollY(y, stops);
      if (currentId === "connect") {
        if (dir > 0 && y < stops.maxScroll - 2) return;
        if (dir < 0 && y > stops.connect + 2) return;
      }

      // Bio upward seam: wait for settle lock before handing back to Hero scrub
      if (currentId === "bio" && dir < 0) {
        if (activeTouch.consumed || now < lockedUntilMs) {
          event.preventDefault();
          return;
        }
        if (reducedMotion && Math.abs(dy) >= TOUCH_SWIPE_THRESHOLD_PX) {
          event.preventDefault();
          activeTouch.consumed = true;
          commitStageJump("start", now, -1, settleLockMs);
        }
        return;
      }

      event.preventDefault();
      if (activeTouch.consumed || Math.abs(dy) < TOUCH_SWIPE_THRESHOLD_PX) return;
      if (now < lockedUntilMs) return;

      const nextIdx = stageIndexOf(currentId) + dir;
      if (nextIdx < 1 || nextIdx >= STAGE_IDS.length) return;

      activeTouch.consumed = true;
      commitStageJump(STAGE_IDS[nextIdx], now, dir, settleLockMs);
    };

    const handleTouchEnd = () => {
      activeTouch = null;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isRootScrollLocked() || isLoaderBlockingPage() || isRouteShutterActive()) {
        return;
      }

      const key = event.key;
      if (isEditableOrModalTarget(event.target)) {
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
      const now = performance.now();

      if (key === "Home") {
        event.preventDefault();
        if (event.repeat) return;
        programmaticGraceUntilMs = now + PROGRAMMATIC_GRACE_MS;
        jumpToStageInstant("start");
        lastReportedStage = "start";
        lastScrollY = window.scrollY;
        resetGestureState();
        return;
      }

      if (key === "End") {
        event.preventDefault();
        if (event.repeat) return;
        programmaticGraceUntilMs = now + PROGRAMMATIC_GRACE_MS;
        jumpToStageInstant("connect");
        lastReportedStage = "connect";
        lastScrollY = window.scrollY;
        resetGestureState();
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

      // Inside #start: downward PageDown/Space/ArrowDown clamps at #bio, never skipping past it
      if (currentId === "start") {
        if (dir > 0) {
          if (event.repeat && now < lockedUntilMs) {
            event.preventDefault();
            return;
          }
          const stepPx = key === "ArrowDown" ? 100 : window.innerHeight * 0.875;
          if (reducedMotion || y + stepPx >= stops.bio - 2) {
            event.preventDefault();
            if (event.repeat || now < lockedUntilMs) return;
            commitStageJump("bio", now, 1, bioSettleLockMs);
          }
        }
        return;
      }

      if (canNestedContainerScroll(event.target, dir)) return;
      if (currentId === "connect") {
        if (dir > 0 && y < stops.maxScroll - 2) return;
        if (dir < 0 && y > stops.connect + 2) return;
      }

      // Upward from #bio: block auto-repeat/settle bursts; reduced-motion snaps to #start
      if (currentId === "bio" && dir < 0) {
        if (event.repeat || now < lockedUntilMs) {
          event.preventDefault();
          return;
        }
        if (reducedMotion) {
          event.preventDefault();
          commitStageJump("start", now, -1, settleLockMs);
        }
        return;
      }

      event.preventDefault();
      if (event.repeat || now < lockedUntilMs) return;

      const nextIdx = currentIdx + dir;
      if (nextIdx < 1 || nextIdx >= STAGE_IDS.length) return;

      commitStageJump(STAGE_IDS[nextIdx], now, dir, settleLockMs);
    };

    const handleJumpSync = () => {
      const now = performance.now();
      const stage = resolveStageIdAtScrollY(window.scrollY);
      programmaticGraceUntilMs = now + PROGRAMMATIC_GRACE_MS;
      lastReportedStage = stage;
      lastScrollY = window.scrollY;
      if (isSelfJumpSync) return;
      lockedUntilMs = 0;
      resetGestureState();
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
        programmaticGraceUntilMs = performance.now() + PROGRAMMATIC_GRACE_MS;
        window.scrollTo({ top: targetTop, left: 0, behavior: "instant" });
        lastScrollY = targetTop;
        window.dispatchEvent(new Event("portfolio:jump-sync"));
      }
    };

    window.addEventListener("hashchange", handleHashChange);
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
