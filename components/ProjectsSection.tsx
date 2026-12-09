"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { ProjectItem } from "@/lib/about-core";
import { AsciiAquarium } from "@/components/ui/ascii-aquarium";
import { readCssFloat } from "@/components/ui/PixelSkillsBanner";
import { ProjectCard } from "@/components/ui/ProjectCard";
import { useSideShutter } from "@/components/ui/SideShutterTransition";
import { cn } from "@/lib/utils";

export interface ProjectsSectionProps {
  projects: ProjectItem[];
  isActive: boolean;
  className?: string;
}

function resolveBatchSize(viewportWidth: number): 1 | 2 | 3 {
  if (viewportWidth >= 1024) return 3;
  if (viewportWidth >= 640) return 2;
  return 1;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Post-Skills Page 3 sticky 100svh Projects stage rendered inside `[data-projects-page-shell]`.
 * Paginates projects via scroll runway (`3` desktop / `2` tablet / `1` mobile)
 * with fast exit/staggered-entry batch transitions over `<AsciiAquarium />`.
 */
export function ProjectsSection({
  projects,
  isActive,
  className,
}: ProjectsSectionProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const revealTlRef = useRef<Timeline | null>(null);
  const batchTlRef = useRef<Timeline | null>(null);
  const exitTlRef = useRef<Timeline | null>(null);
  const hasEnteredRef = useRef(false);
  const isExitingRef = useRef(false);
  const prevBatchRef = useRef(0);
  const swapDirectionRef = useRef<1 | -1>(1);
  const isSwappingBatchRef = useRef(false);
  const skipNextBatchSwapAnimRef = useRef(false);
  const { navigateWithShutter, isTransitioning } = useSideShutter();

  const [batchSize, setBatchSize] = useState<1 | 2 | 3>(3);
  const [activeBatch, setActiveBatch] = useState(0);

  const totalBatches = Math.max(1, Math.ceil(projects.length / batchSize));
  const clampedBatch = Math.min(activeBatch, totalBatches - 1);

  const visibleProjects = useMemo(() => {
    const start = clampedBatch * batchSize;
    return projects.slice(start, start + batchSize);
  }, [projects, clampedBatch, batchSize]);

  // Sync responsive breakpoint batch size (`>=1024: 3`, `640-1023: 2`, `<640: 1`)
  useEffect(() => {
    const syncSize = () => {
      setBatchSize(resolveBatchSize(window.innerWidth));
    };
    syncSize();
    window.addEventListener("resize", syncSize, { passive: true });
    return () => window.removeEventListener("resize", syncSize);
  }, []);

  // Scale outer scroll runway height dynamically with Math.ceil(projects.length / batchSize)
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--projects-batch-count",
      String(totalBatches),
    );
    return () => {
      document.documentElement.style.setProperty("--projects-batch-count", "1");
    };
  }, [totalBatches]);

  const computeScrollBatch = useCallback(() => {
    const runwayEl = stageRef.current?.closest<HTMLElement>(
      ".hero-scroll-runway",
    );
    if (!runwayEl) return 0;
    const rect = runwayEl.getBoundingClientRect();
    const maxScroll = Math.max(1, runwayEl.offsetHeight - window.innerHeight);
    const p = clamp01(-rect.top / maxScroll);
    const projectsWindowP = clamp01((p - 0.88) / 0.12);
    return Math.min(
      totalBatches - 1,
      Math.floor(projectsWindowP * totalBatches * 0.9999),
    );
  }, [totalBatches]);

  const handleSelectProject = useCallback(
    (project: ProjectItem) => {
      if (isExitingRef.current || isTransitioning) return;
      const href = `/projects/${encodeURIComponent(project.slug)}`;
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      if (reduced || !stageRef.current) {
        navigateWithShutter(href, "forward");
        return;
      }

      isExitingRef.current = true;
      revealTlRef.current?.cancel();
      batchTlRef.current?.cancel();
      exitTlRef.current?.cancel();

      const targets = [
        ...stageRef.current.querySelectorAll<HTMLElement>(
          "[data-project-card], [data-projects-header]",
        ),
      ];
      const styles = getComputedStyle(document.documentElement);
      const ease = cubicBezier(
        readCssFloat(styles, "--ease-mechanical-p1", 0.23),
        readCssFloat(styles, "--ease-mechanical-p2", 1),
        readCssFloat(styles, "--ease-mechanical-p3", 0.32),
        readCssFloat(styles, "--ease-mechanical-p4", 1),
      );
      const enterY = readCssFloat(styles, "--project-enter-y", 22);

      const exitTl = createTimeline({
        defaults: { ease },
        onComplete: () => {
          navigateWithShutter(href, "forward");
        },
      });

      targets.forEach((el, idx) => {
        el.style.pointerEvents = "none";
        exitTl.add(
          el,
          {
            translateY: [0, enterY * 0.7],
            opacity: [1, 0],
            duration: 150,
          },
          idx * 22,
        );
      });

      exitTlRef.current = exitTl;
    },
    [isTransitioning, navigateWithShutter],
  );

  // Initial section entrance / reset when Page 3 activates or deactivates
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const targets = [
      ...stageEl.querySelectorAll<HTMLElement>(
        "[data-projects-header], [data-project-card]",
      ),
    ];
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const clearInline = () => {
      for (const el of targets) {
        el.style.transform = "";
        el.style.opacity = "";
        el.style.pointerEvents = "";
      }
    };

    const setRevealed = (revealed: boolean) => {
      for (const el of targets) {
        el.dataset.revealed = revealed ? "true" : "false";
      }
    };

    revealTlRef.current?.cancel();
    revealTlRef.current = null;
    batchTlRef.current?.cancel();
    batchTlRef.current = null;
    exitTlRef.current?.cancel();
    exitTlRef.current = null;
    isExitingRef.current = false;
    isSwappingBatchRef.current = false;

    if (reduced) {
      hasEnteredRef.current = isActive;
      setRevealed(isActive);
      clearInline();
      return;
    }

    if (!isActive) {
      hasEnteredRef.current = false;
      prevBatchRef.current = 0;
      skipNextBatchSwapAnimRef.current = false;
      setRevealed(false);
      clearInline();
      queueMicrotask(() => setActiveBatch(0));
      return;
    }

    if (hasEnteredRef.current) return;
    hasEnteredRef.current = true;
    const initialBatch = computeScrollBatch();
    if (initialBatch !== activeBatch) {
      prevBatchRef.current = initialBatch;
      skipNextBatchSwapAnimRef.current = true;
      queueMicrotask(() => setActiveBatch(initialBatch));
    }

    const styles = getComputedStyle(document.documentElement);
    const ease = cubicBezier(
      readCssFloat(styles, "--ease-mechanical-p1", 0.23),
      readCssFloat(styles, "--ease-mechanical-p2", 1),
      readCssFloat(styles, "--ease-mechanical-p3", 0.32),
      readCssFloat(styles, "--ease-mechanical-p4", 1),
    );
    const enterY = readCssFloat(styles, "--project-enter-y", 22);
    const enterMs = readCssFloat(styles, "--project-enter-ms", 340);
    const staggerMs = readCssFloat(styles, "--project-stagger-ms", 48);

    setRevealed(false);
    const tl = createTimeline({
      defaults: { ease },
      onComplete: () => {
        if (!hasEnteredRef.current) return;
        setRevealed(true);
        clearInline();
      },
    });

    targets.forEach((el, idx) => {
      tl.add(
        el,
        {
          translateY: [enterY, 0],
          opacity: [0, 1],
          duration: enterMs,
          onBegin: () => {
            el.style.pointerEvents = "auto";
          },
        },
        idx * staggerMs,
      );
    });

    revealTlRef.current = tl;

    return () => {
      revealTlRef.current?.cancel();
      revealTlRef.current = null;
      exitTlRef.current?.cancel();
      exitTlRef.current = null;
    };
    // Intentionally triggers only on section active changes and projects list identity
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, projects]);

  // Listen to scroll within active Projects runway and run outgoing batch exit -> swap
  useEffect(() => {
    if (!isActive || totalBatches <= 1) return;

    const triggerBatchTransition = (nextBatch: number) => {
      const stageEl = stageRef.current;
      if (!stageEl || isExitingRef.current || isSwappingBatchRef.current) return;
      if (nextBatch === clampedBatch) return;

      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      swapDirectionRef.current = nextBatch > clampedBatch ? 1 : -1;

      if (reduced) {
        prevBatchRef.current = nextBatch;
        setActiveBatch(nextBatch);
        return;
      }

      isSwappingBatchRef.current = true;
      revealTlRef.current?.cancel();
      batchTlRef.current?.cancel();

      const outgoingCards = [
        ...stageEl.querySelectorAll<HTMLElement>("[data-project-card]"),
      ];
      if (outgoingCards.length === 0) {
        isSwappingBatchRef.current = false;
        prevBatchRef.current = nextBatch;
        setActiveBatch(nextBatch);
        return;
      }

      const styles = getComputedStyle(document.documentElement);
      const ease = cubicBezier(
        readCssFloat(styles, "--ease-mechanical-p1", 0.23),
        readCssFloat(styles, "--ease-mechanical-p2", 1),
        readCssFloat(styles, "--ease-mechanical-p3", 0.32),
        readCssFloat(styles, "--ease-mechanical-p4", 1),
      );
      const exitMs = readCssFloat(styles, "--projects-batch-exit-ms", 170);
      const enterY = readCssFloat(styles, "--project-enter-y", 22);
      const exitOffsetY = -swapDirectionRef.current * enterY * 0.7;

      const tl = createTimeline({
        defaults: { ease },
        onComplete: () => {
          isSwappingBatchRef.current = false;
          setActiveBatch(nextBatch);
        },
      });

      outgoingCards.forEach((card, idx) => {
        card.style.pointerEvents = "none";
        tl.add(
          card,
          {
            translateY: [0, exitOffsetY],
            opacity: [1, 0],
            duration: exitMs,
          },
          idx * 18,
        );
      });

      batchTlRef.current = tl;
    };

    const onScroll = () => {
      const next = computeScrollBatch();
      if (next !== clampedBatch) {
        triggerBatchTransition(next);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
    };
  }, [isActive, totalBatches, clampedBatch, computeScrollBatch]);

  // Animate incoming batch cards cleanly after batch state swaps
  useEffect(() => {
    if (!isActive || !hasEnteredRef.current) return;
    if (prevBatchRef.current === clampedBatch) return;
    prevBatchRef.current = clampedBatch;

    const stageEl = stageRef.current;
    if (!stageEl) return;

    const incomingCards = [
      ...stageEl.querySelectorAll<HTMLElement>("[data-project-card]"),
    ];
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const clearInline = () => {
      for (const el of incomingCards) {
        el.style.transform = "";
        el.style.opacity = "";
        el.style.pointerEvents = "";
      }
    };

    if (reduced || skipNextBatchSwapAnimRef.current) {
      skipNextBatchSwapAnimRef.current = false;
      for (const el of incomingCards) {
        el.dataset.revealed = "true";
      }
      clearInline();
      return;
    }

    batchTlRef.current?.cancel();
    const styles = getComputedStyle(document.documentElement);
    const ease = cubicBezier(
      readCssFloat(styles, "--ease-mechanical-p1", 0.23),
      readCssFloat(styles, "--ease-mechanical-p2", 1),
      readCssFloat(styles, "--ease-mechanical-p3", 0.32),
      readCssFloat(styles, "--ease-mechanical-p4", 1),
    );
    const enterY = readCssFloat(styles, "--project-enter-y", 22);
    const enterMs = readCssFloat(styles, "--projects-batch-enter-ms", 260);
    const staggerMs = readCssFloat(styles, "--projects-batch-stagger-ms", 36);
    const startY = swapDirectionRef.current * enterY;

    const tl = createTimeline({
      defaults: { ease },
      onComplete: () => {
        for (const el of incomingCards) {
          el.dataset.revealed = "true";
        }
        clearInline();
      },
    });

    incomingCards.forEach((el, idx) => {
      el.dataset.revealed = "false";
      tl.add(
        el,
        {
          translateY: [startY, 0],
          opacity: [0, 1],
          duration: enterMs,
          onBegin: () => {
            el.style.pointerEvents = "auto";
          },
        },
        idx * staggerMs,
      );
    });

    batchTlRef.current = tl;
    return () => {
      batchTlRef.current?.cancel();
      batchTlRef.current = null;
    };
  }, [clampedBatch, isActive]);

  const batchIndicator = `[${String(clampedBatch + 1).padStart(2, "0")} / ${String(
    totalBatches,
  ).padStart(2, "0")}]`;

  const gridColumnsClass =
    visibleProjects.length <= 1
      ? "grid-cols-1 max-w-md sm:max-w-lg"
      : visibleProjects.length === 2
        ? "grid-cols-1 sm:grid-cols-2 max-w-5xl"
        : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

  return (
    <div
      id="projects"
      className={cn("relative h-[100svh] w-full overflow-hidden", className)}
    >
      <div className="absolute inset-0 z-0">
        <AsciiAquarium paused={!isActive} />
      </div>

      <div
        ref={stageRef}
        data-projects-section
        data-batch-index={clampedBatch}
        data-batch-total={totalBatches}
        data-batch-size={batchSize}
        className={cn(
          "projects-stage relative z-10 flex flex-col justify-center",
          visibleProjects.length <= 3 && "pointer-events-none",
        )}
      >
        <div className="relative z-10 mx-auto flex w-full max-w-[var(--projects-section-max-w)] flex-col gap-[var(--projects-grid-gap)] px-[var(--stage-inset)] py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <header
              data-projects-header="true"
              data-grid-avoid
              className="projects-header-stack inline-flex w-fit"
            >
              <div aria-hidden="true" className="projects-header-pink" />
              <div className="projects-header-fg">
                <span
                  aria-hidden="true"
                  className="inline-block size-2.5 bg-[var(--accent-pink)]"
                />
                <h2 className="font-pixel text-[length:var(--projects-heading-size)] font-medium leading-[1.08] tracking-[-0.025em] text-[var(--text-primary)]">
                  Projects
                </h2>
                {projects.length > 0 && (
                  <span
                    data-projects-batch-indicator
                    className="ml-2 font-mono text-xs tabular-nums text-[var(--text-muted)]"
                  >
                    {batchIndicator}
                  </span>
                )}
              </div>
            </header>
          </div>

          {projects.length === 0 ? (
            <div
              data-project-card="true"
              data-grid-avoid
              className="project-card max-w-xl"
            >
              <div aria-hidden="true" className="project-card-pink" />
              <div className="project-card-fg">
                <p className="font-mono text-sm text-[var(--text-muted)]">
                  No public projects configured in service.
                </p>
              </div>
            </div>
          ) : (
            <ul
              data-projects-grid
              className={cn(
                "grid w-full gap-[var(--projects-cards-gap)]",
                gridColumnsClass,
              )}
            >
              {visibleProjects.map((project, idx) => (
                <li key={project.id} className="flex">
                  <ProjectCard
                    project={project}
                    index={clampedBatch * batchSize + idx}
                    onSelect={handleSelectProject}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default ProjectsSection;
