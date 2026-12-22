"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { readCssDurationMs } from "@/components/ui/PixelSkillsBanner";
import { SoftKeys, type SoftKeyItem } from "@/components/ui/soft-keys";
import {
  STAGE_IDS,
  jumpToStageInstant,
  resolveStageIdAtScrollY,
  stageIndexOf,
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
  const [stage, setStage] = useState<StageId>("start");
  const [dockState, setDockState] = useState<DockState>("hidden");
  const dockStateRef = useRef<DockState>("hidden");
  const timerRef = useRef<number | null>(null);
  const actionTimerRef = useRef<number | null>(null);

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

    const evaluate = () => {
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

      if (shouldShow) {
        if (currentDock === "hidden" || currentDock === "exiting") {
          clearTimer();
          setStateSynced("entering");
          timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            if (dockStateRef.current === "entering") {
              setStateSynced("visible");
            }
          }, enterTotalMs + 30);
        }
        return;
      }

      if (currentDock === "visible" || currentDock === "entering") {
        clearTimer();
        setStateSynced("exiting");
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          if (dockStateRef.current === "exiting") {
            setStateSynced("hidden");
          }
        }, outroTotalMs + 30);
      }
    };

    // Start inert until first evaluation resolves
    dockEl.inert = true;
    const loaderEl = document.querySelector<HTMLElement>("[data-loader-runner]");
    const loaderObserver = loaderEl ? new MutationObserver(evaluate) : null;
    if (loaderEl && loaderObserver) {
      loaderObserver.observe(loaderEl, {
        attributes: true,
        attributeFilter: ["data-done"],
      });
    }

    evaluate();
    window.addEventListener("scroll", evaluate, { passive: true });
    window.addEventListener("resize", evaluate, { passive: true });
    window.addEventListener("hashchange", evaluate);
    window.addEventListener("portfolio:jump-sync", evaluate);

    return () => {
      clearTimer();
      if (actionTimerRef.current !== null) {
        window.clearTimeout(actionTimerRef.current);
        actionTimerRef.current = null;
      }
      loaderObserver?.disconnect();
      window.removeEventListener("scroll", evaluate);
      window.removeEventListener("resize", evaluate);
      window.removeEventListener("hashchange", evaluate);
      window.removeEventListener("portfolio:jump-sync", evaluate);
    };
  }, []);

  const items = useMemo<SoftKeyItem[]>(() => {
    const idx = stageIndexOf(stage);
    const prevStage: StageId = idx > 0 ? STAGE_IDS[idx - 1] : "start";
    const nextStage: StageId | null =
      idx >= 0 && idx < STAGE_IDS.length - 1 ? STAGE_IDS[idx + 1] : null;
    const atConnect = stage === "connect";

    const runStageJump = (target: StageId) => {
      if (actionTimerRef.current !== null) {
        window.clearTimeout(actionTimerRef.current);
        actionTimerRef.current = null;
      }
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // Let the physical keycap depression play clearly before triggering #start outro
      if (target === "start" && !reduced) {
        const delayMs = readCssDurationMs(
          getComputedStyle(document.documentElement),
          "--soft-keys-start-delay-ms",
          130,
        );
        actionTimerRef.current = window.setTimeout(() => {
          actionTimerRef.current = null;
          jumpToStageInstant(target);
        }, delayMs);
        return;
      }
      jumpToStageInstant(target);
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
        onClick: () => runStageJump("start"),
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
  }, [stage]);

  return (
    <div
      ref={dockRef}
      data-soft-keys-dock
      data-dock-state={dockState}
      data-stage={stage}
      aria-hidden={dockState === "hidden" || dockState === "exiting"}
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
