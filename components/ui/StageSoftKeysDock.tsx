"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { readCssDurationMs } from "@/components/ui/PixelSkillsBanner";
import { useSideShutter } from "@/components/ui/SideShutterTransition";
import { SoftKeys, type SoftKeyItem } from "@/components/ui/soft-keys";
import {
  STAGE_IDS,
  jumpToStageInstant,
  parseStageHash,
  resolveStageIdAtScrollY,
  stageIndexOf,
  stepToStageWithShutter,
  type StageId,
} from "@/lib/stage-registry";

type DockState = "hidden" | "entering" | "visible" | "exiting";

const STAGE_LABELS: Record<StageId, string> = {
  start: "Start",
  bio: "Bio",
  skills: "Skills",
  projects: "Projects",
  certificates: "Certificates",
  connect: "Connect",
};

const KEY_COUNT = 4;

function isStageVisibleForDock(stage: StageId): boolean {
  return (
    stage === "bio" ||
    stage === "skills" ||
    stage === "projects" ||
    stage === "certificates" ||
    stage === "connect"
  );
}

/**
 * Desktop-only right-edge vertical SoftKeys navigation dock mounted from `#bio` onward.
 * Routes all 4 actions via `jumpToStageInstant()` with dynamic left-side destination labels,
 * staggered mechanical keyboard seating entrance, stateful press compression, and infinite-Z outro.
 */
export function StageSoftKeysDock() {
  const dockRef = useRef<HTMLDivElement | null>(null);
  const { navigateWithShutter, isTransitioning } = useSideShutter();
  const [stage, setStage] = useState<StageId>("start");
  const [dockState, setDockState] = useState<DockState>("hidden");
  const dockStateRef = useRef<DockState>("hidden");
  const timerRef = useRef<number | null>(null);
  const actionTimerRef = useRef<number | null>(null);
  const sweepRafRef = useRef<number | null>(null);

  const cancelSweep = useRef<() => void>(() => {});
  useEffect(() => {
    cancelSweep.current = () => {
      if (actionTimerRef.current !== null) {
        window.clearTimeout(actionTimerRef.current);
        actionTimerRef.current = null;
      }
      if (sweepRafRef.current !== null) {
        window.cancelAnimationFrame(sweepRafRef.current);
        sweepRafRef.current = null;
      }
    };

    const handleUserInterrupt = (event: Event) => {
      if (event.type === "keydown") {
        const key = (event as KeyboardEvent).key;
        if (
          (key === "Enter" || key === " ") &&
          event.target instanceof Element &&
          event.target.closest("[data-soft-keys-dock]")
        ) {
          return;
        }
      }
      if (sweepRafRef.current !== null || actionTimerRef.current !== null) {
        cancelSweep.current();
      }
    };

    window.addEventListener("wheel", handleUserInterrupt, { passive: true });
    window.addEventListener("touchstart", handleUserInterrupt, { passive: true });
    window.addEventListener("keydown", handleUserInterrupt);
    return () => {
      cancelSweep.current();
      window.removeEventListener("wheel", handleUserInterrupt);
      window.removeEventListener("touchstart", handleUserInterrupt);
      window.removeEventListener("keydown", handleUserInterrupt);
    };
  }, []);

  useEffect(() => {
    const dockEl = dockRef.current;
    if (!dockEl) return;

    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const styles = getComputedStyle(document.documentElement);
    const enterTotalMs =
      readCssDurationMs(styles, "--soft-keys-enter-ms", 390) +
      (KEY_COUNT - 1) * readCssDurationMs(styles, "--soft-keys-stagger-ms", 45);
    const outroTotalMs =
      readCssDurationMs(styles, "--soft-keys-outro-ms", 560) +
      (KEY_COUNT - 1) *
        readCssDurationMs(styles, "--soft-keys-outro-stagger-ms", 28);

    const setStateSynced = (next: DockState) => {
      dockStateRef.current = next;
      setDockState(next);
      dockEl.inert = next === "hidden" || next === "exiting";
    };

    const clearStaleShutterCovers = () => {
      const routeShutter = document.querySelector<HTMLElement>("[data-side-shutter]");
      if (routeShutter && routeShutter.dataset.shutterPhase !== "idle") return;
      const stale = document.querySelectorAll<HTMLElement>(
        '[data-stripe-shutter="stage"][data-shutter-cover="true"]',
      );
      for (const el of stale) {
        el.dataset.shutterCover = "false";
      }
    };

    const evaluate = () => {
      const heroRunway = document.querySelector<HTMLElement>(".hero-scroll-runway");
      if (!heroRunway || heroRunway.offsetHeight < window.innerHeight * 2) {
        return;
      }

      const loader = document.querySelector<HTMLElement>("[data-loader-runner]");
      const loaderBlocking = Boolean(loader && loader.dataset.done !== "true");
      const currentStage = resolveStageIdAtScrollY(window.scrollY);
      setStage(currentStage);

      const shouldShow = !loaderBlocking && isStageVisibleForDock(currentStage);
      const currentDock = dockStateRef.current;

      if (reducedMotion) {
        clearTimer();
        setStateSynced(shouldShow ? "visible" : "hidden");
        return;
      }

      const scheduleEnteringSettle = () => {
        if (timerRef.current !== null) return;
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          if (dockStateRef.current === "entering") {
            setStateSynced("visible");
          }
        }, enterTotalMs + 30);
      };

      const scheduleExitingSettle = () => {
        if (timerRef.current !== null) return;
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          if (dockStateRef.current === "exiting") {
            setStateSynced("hidden");
          }
        }, outroTotalMs + 30);
      };

      if (shouldShow) {
        if (currentDock === "hidden" || currentDock === "exiting") {
          clearTimer();
          setStateSynced("entering");
          scheduleEnteringSettle();
        } else {
          // Always re-sync inert flag so remounts / Activity restores never lock the dock,
          // and restore the settle timer if a reset event cleared it mid-entrance.
          dockEl.inert = false;
          if (currentDock === "entering") scheduleEnteringSettle();
        }
        return;
      }

      if (currentDock === "visible" || currentDock === "entering") {
        clearTimer();
        setStateSynced("exiting");
        scheduleExitingSettle();
      } else {
        dockEl.inert = true;
        if (currentDock === "exiting") scheduleExitingSettle();
      }
    };

    let settleRafId = 0;
    const forceResetAndEvaluate = (realignHash = false) => {
      cancelSweep.current();
      clearTimer();
      clearStaleShutterCovers();
      window.dispatchEvent(new Event("portfolio:soft-keys-reset"));
      evaluate();
      if (settleRafId) window.cancelAnimationFrame(settleRafId);
      settleRafId = window.requestAnimationFrame(() => {
        settleRafId = 0;
        clearStaleShutterCovers();
        if (realignHash) {
          const heroRunway = document.querySelector<HTMLElement>(".hero-scroll-runway");
          const hashStage = parseStageHash(window.location.hash);
          if (
            heroRunway &&
            heroRunway.offsetHeight >= window.innerHeight * 2 &&
            hashStage &&
            hashStage !== "start" &&
            window.scrollY < 10
          ) {
            jumpToStageInstant(hashStage);
            return;
          }
        }
        evaluate();
      });
    };

    const handleResetOnly = () => forceResetAndEvaluate(false);
    const handleResetAndRealign = () => forceResetAndEvaluate(true);

    const loaderEl = document.querySelector<HTMLElement>("[data-loader-runner]");
    const loaderObserver = loaderEl ? new MutationObserver(evaluate) : null;
    if (loaderEl && loaderObserver) {
      loaderObserver.observe(loaderEl, {
        attributes: true,
        attributeFilter: ["data-done"],
      });
    }

    forceResetAndEvaluate(true);
    window.addEventListener("scroll", evaluate, { passive: true });
    window.addEventListener("resize", evaluate, { passive: true });
    window.addEventListener("hashchange", handleResetOnly);
    window.addEventListener("popstate", handleResetAndRealign);
    window.addEventListener("pageshow", handleResetAndRealign);
    window.addEventListener("portfolio:shutter-idle", handleResetAndRealign);
    window.addEventListener("portfolio:jump-sync", handleResetOnly);

    return () => {
      if (settleRafId) window.cancelAnimationFrame(settleRafId);
      clearTimer();
      loaderObserver?.disconnect();
      window.removeEventListener("scroll", evaluate);
      window.removeEventListener("resize", evaluate);
      window.removeEventListener("hashchange", handleResetOnly);
      window.removeEventListener("popstate", handleResetAndRealign);
      window.removeEventListener("pageshow", handleResetAndRealign);
      window.removeEventListener("portfolio:shutter-idle", handleResetAndRealign);
      window.removeEventListener("portfolio:jump-sync", handleResetOnly);
    };
  }, []);

  const items = useMemo<SoftKeyItem[]>(() => {
    const idx = stageIndexOf(stage);
    const prevStage: StageId = idx > 0 ? STAGE_IDS[idx - 1] : "start";
    const nextStage: StageId | null =
      idx >= 0 && idx < STAGE_IDS.length - 1 ? STAGE_IDS[idx + 1] : null;
    const atConnect = stage === "connect";

    const runStageJump = (target: StageId, forceRouteShutter = false) => {
      cancelSweep.current();

      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) {
        jumpToStageInstant(target);
        return;
      }

      const currentStage = resolveStageIdAtScrollY(window.scrollY);
      const fromIdx = stageIndexOf(currentStage);
      const toIdx = stageIndexOf(target);
      const distance = Math.abs(toIdx - fromIdx);
      const dir = toIdx >= fromIdx ? "forward" : "reverse";

      // Multi-stage hops (or explicit Home button): reuse SideShutterTransition (z: 75 > 62)
      if (forceRouteShutter || distance > 1) {
        if (isTransitioning) return;
        if (target === "start") {
          const delayMs = readCssDurationMs(
            getComputedStyle(document.documentElement),
            "--soft-keys-start-delay-ms",
            130,
          );
          actionTimerRef.current = window.setTimeout(() => {
            actionTimerRef.current = null;
            navigateWithShutter("/#start", "reverse");
          }, delayMs);
          return;
        }
        navigateWithShutter(`/#${target}`, dir);
        return;
      }

      // Adjacent Bio -> Start: smooth cancellable scroll sweep back into Hero, then sk-outro-z
      if (currentStage === "bio" && target === "start") {
        const delayMs = readCssDurationMs(
          getComputedStyle(document.documentElement),
          "--soft-keys-start-delay-ms",
          130,
        );
        actionTimerRef.current = window.setTimeout(() => {
          actionTimerRef.current = null;
          const startY = window.scrollY;
          const startedAt = performance.now();
          const durationMs = 420;
          const tick = (now: number) => {
            const t = Math.min(1, (now - startedAt) / durationMs);
            const eased = 1 - Math.pow(1 - t, 3);
            const nextY = Math.round(startY * (1 - eased));
            window.scrollTo({ top: nextY, left: 0, behavior: "instant" });
            window.dispatchEvent(new Event("scroll"));
            if (t < 1) {
              sweepRafRef.current = window.requestAnimationFrame(tick);
            } else {
              sweepRafRef.current = null;
              window.dispatchEvent(new Event("portfolio:jump-sync"));
            }
          };
          sweepRafRef.current = window.requestAnimationFrame(tick);
        }, delayMs);
        return;
      }

      // Adjacent discrete stage hop (#bio <-> #skills <-> #projects <-> #certificates <-> #connect):
      // Trigger the real 10-stripe shutter sweep at z: 64 strictly above the stationary dock (z: 62)
      stepToStageWithShutter(target);
    };

    return [
      {
        id: "up",
        icon: "up",
        color: "white",
        caption: STAGE_LABELS[prevStage],
        label: `Go to ${STAGE_LABELS[prevStage]}`,
        onClick: () => runStageJump(prevStage),
      },
      {
        id: "down",
        icon: "down",
        color: "mint",
        caption: nextStage ? STAGE_LABELS[nextStage] : STAGE_LABELS.connect,
        label: nextStage
          ? `Go to ${STAGE_LABELS[nextStage]}`
          : "Already at Connect",
        disabled: !nextStage || atConnect,
        onClick: () => {
          if (nextStage) runStageJump(nextStage);
        },
      },
      {
        id: "home",
        icon: "home",
        color: "primrose",
        caption: STAGE_LABELS.start,
        label: "Go to Start",
        onClick: () => runStageJump("start", true),
      },
      {
        id: "contact",
        icon: "contact",
        color: "white",
        caption: STAGE_LABELS.connect,
        label: atConnect ? "Already at Connect" : "Go to Connect",
        disabled: atConnect,
        onClick: () => {
          if (!atConnect) runStageJump("connect");
        },
      },
    ];
  }, [stage, isTransitioning, navigateWithShutter]);

  const isInactive = dockState === "hidden" || dockState === "exiting";

  return (
    <div
      ref={dockRef}
      data-soft-keys-dock
      data-dock-state={dockState}
      data-stage={stage}
      aria-hidden={isInactive}
      inert={isInactive}
      className="stage-soft-keys-dock hidden lg:flex"
    >
      <SoftKeys
        aria-label="Stage navigation"
        orientation="vertical"
        size={64}
        gap={2}
        items={items}
      />
    </div>
  );
}

export default StageSoftKeysDock;
