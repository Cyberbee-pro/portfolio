"use client";

import { useCallback, useEffect, useRef } from "react";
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

/**
 * Post-Skills Page 3 Projects showcase rendered inside `[data-projects-page-shell]`.
 * Pairs `<AsciiAquarium />` with a balanced black-on-pink `ProjectCard` grid and
 * staggered exit + horizontal side-shutter navigation into `/projects/[slug]`.
 */
export function ProjectsSection({
  projects,
  isActive,
  className,
}: ProjectsSectionProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const revealTlRef = useRef<Timeline | null>(null);
  const exitTlRef = useRef<Timeline | null>(null);
  const hasEnteredRef = useRef(false);
  const isExitingRef = useRef(false);
  const { navigateWithShutter, isTransitioning } = useSideShutter();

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
    exitTlRef.current?.cancel();
    exitTlRef.current = null;
    isExitingRef.current = false;

    if (reduced) {
      hasEnteredRef.current = isActive;
      setRevealed(isActive);
      clearInline();
      return;
    }

    if (!isActive) {
      hasEnteredRef.current = false;
      setRevealed(false);
      clearInline();
      stageEl.scrollTop = 0;
      return;
    }

    if (hasEnteredRef.current) return;
    hasEnteredRef.current = true;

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
  }, [isActive, projects]);

  const gridColumnsClass =
    projects.length <= 1
      ? "grid-cols-1 max-w-2xl"
      : projects.length === 2
        ? "grid-cols-1 md:grid-cols-2 max-w-5xl"
        : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3";

  return (
    <div className={cn("relative h-full w-full overflow-hidden", className)}>
      <div className="absolute inset-0 z-0">
        <AsciiAquarium paused={!isActive} />
      </div>

      <div
        ref={stageRef}
        data-projects-section
        className={cn(
          "projects-stage relative z-10",
          projects.length <= 3 && "pointer-events-none",
        )}
      >
        <div className="relative min-h-full w-full">
          <div className="relative z-10 mx-auto flex w-full max-w-[var(--projects-section-max-w)] flex-col gap-[var(--projects-grid-gap)] px-[var(--stage-inset)] py-[var(--frame-pad)]">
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
              </div>
            </header>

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
                {projects.map((project, index) => (
                  <li key={project.id} className="flex">
                    <ProjectCard
                      project={project}
                      index={index}
                      onSelect={handleSelectProject}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ProjectsSection;
