"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { ProjectItem } from "@/lib/about-core";
import { AsciiAquarium } from "@/components/ui/ascii-aquarium";
import { readCssFloat } from "@/components/ui/PixelSkillsBanner";
import { ProjectCard } from "@/components/ui/ProjectCard";
import { useSideShutter } from "@/components/ui/SideShutterTransition";
import { cacheProjectDetail } from "@/lib/portfolio-cache";
import { cn } from "@/lib/utils";

export interface ProjectsSectionProps {
  projects: ProjectItem[];
  isActive: boolean;
  className?: string;
}

/**
 * Post-Skills Page 3 Projects showcase rendered inside `[data-projects-page-shell]`.
 * Displays curated featured projects in a responsive grid over `<AsciiAquarium />`,
 * with an interactive vertical text-roll header linking to `/projects`.
 */
export function ProjectsSection({
  projects,
  isActive,
  className,
}: ProjectsSectionProps) {
  const router = useRouter();
  const pathname = usePathname();
  const stageRef = useRef<HTMLDivElement>(null);
  const revealTlRef = useRef<Timeline | null>(null);
  const exitTlRef = useRef<Timeline | null>(null);
  const hasEnteredRef = useRef(false);
  const hasCompletedRevealRef = useRef(false);
  const isExitingRef = useRef(false);
  const { navigateWithShutter, isTransitioning } = useSideShutter();

  const displayedProjects = useMemo(() => {
    const featuredOnly = projects.filter((project) => project.featured);
    return featuredOnly.length > 0 ? featuredOnly : projects;
  }, [projects]);

  useEffect(() => {
    if (isActive) {
      router.prefetch("/projects");
    }
  }, [isActive, router]);

  const runExitAndNavigate = useCallback(
    (href: string) => {
      if (isExitingRef.current || isTransitioning) return;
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
      if (targets.length === 0) {
        isExitingRef.current = false;
        navigateWithShutter(href, "forward");
        return;
      }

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
          isExitingRef.current = false;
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

  const handleSelectProject = useCallback(
    (project: ProjectItem) => {
      cacheProjectDetail(project);
      try {
        window.sessionStorage.setItem("portfolio:project-origin", "home");
        window.dispatchEvent(new Event("portfolio:origin-change"));
      } catch {
        // Proceed cleanly even when storage is restricted
      }
      runExitAndNavigate(`/projects/${encodeURIComponent(project.slug)}`);
    },
    [runExitAndNavigate],
  );

  const handleOpenAllProjects = useCallback(() => {
    runExitAndNavigate("/projects");
  }, [runExitAndNavigate]);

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

    const isInstantReturn =
      stageEl
        .closest("[data-projects-page-shell]")
        ?.getAttribute("data-instant-reveal") === "true";

    revealTlRef.current?.cancel();
    revealTlRef.current = null;
    exitTlRef.current?.cancel();
    exitTlRef.current = null;
    isExitingRef.current = false;

    if (!isActive) {
      hasEnteredRef.current = false;
      hasCompletedRevealRef.current = false;
      setRevealed(false);
      clearInline();
      return;
    }

    if (reduced || isInstantReturn) {
      hasEnteredRef.current = true;
      hasCompletedRevealRef.current = true;
      setRevealed(true);
      clearInline();
      return;
    }

    if (hasEnteredRef.current) return;
    hasEnteredRef.current = true;
    hasCompletedRevealRef.current = false;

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
        hasCompletedRevealRef.current = true;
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
      isExitingRef.current = false;
      if (!hasCompletedRevealRef.current) {
        hasEnteredRef.current = false;
      }
      revealTlRef.current?.cancel();
      revealTlRef.current = null;
      exitTlRef.current?.cancel();
      exitTlRef.current = null;
    };
  }, [isActive, displayedProjects, pathname]);

  const gridColumnsClass =
    displayedProjects.length <= 1
      ? "grid-cols-1 max-w-md md:max-w-lg"
      : displayedProjects.length === 2
        ? "grid-cols-1 md:grid-cols-2 max-w-5xl"
        : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3";

  return (
    <div
      id="projects"
      className={cn("relative h-[100svh] w-full overflow-hidden", className)}
    >
      <div className="pointer-events-none absolute inset-0 z-0">
        <AsciiAquarium paused={!isActive} />
      </div>

      <div
        ref={stageRef}
        data-projects-section
        className="projects-stage relative z-10"
      >
        <div className="relative z-10 mx-auto flex min-h-full w-full max-w-[var(--projects-section-max-w)] flex-col justify-center gap-[var(--projects-grid-gap)] px-[var(--stage-inset)] pt-[var(--projects-stage-pad-top)] pb-[var(--projects-stage-pad-bottom)]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              data-projects-header="true"
              data-grid-avoid
              aria-label="All Projects"
              onClick={handleOpenAllProjects}
              className="projects-header-stack projects-header-trigger group inline-flex w-fit cursor-pointer text-left"
            >
              <div aria-hidden="true" className="projects-header-pink" />
              <div className="projects-header-fg">
                <span
                  aria-hidden="true"
                  className="inline-block size-2.5 shrink-0 bg-[var(--accent-pink)]"
                />
                <span className="projects-header-roll font-pixel text-[length:var(--projects-heading-size)] font-medium leading-[1.08] tracking-[-0.025em]">
                  <span data-roll-primary className="text-[var(--text-primary)]">
                    Projects
                  </span>
                  <span
                    data-roll-secondary
                    aria-hidden="true"
                    className="text-[var(--accent-pink)]"
                  >
                    All Projects
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="font-mono text-xs text-[var(--accent-pink)]"
                >
                  →
                </span>
              </div>
            </button>
          </div>

          {displayedProjects.length === 0 ? (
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
              {displayedProjects.map((project, idx) => (
                <li key={project.id} className="flex">
                  <ProjectCard
                    project={project}
                    index={idx}
                    onSelect={handleSelectProject}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div
          aria-hidden="true"
          className="projects-scroll-buffer h-[var(--projects-scroll-buffer)] w-full shrink-0"
        />
      </div>
    </div>
  );
}

export default ProjectsSection;
