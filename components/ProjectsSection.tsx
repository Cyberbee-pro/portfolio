"use client";

import { useEffect, useRef } from "react";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { ProjectItem } from "@/lib/about-core";
import { AsciiAquarium } from "@/components/ui/ascii-aquarium";
import { readCssFloat } from "@/components/ui/PixelSkillsBanner";
import { ProjectCard } from "@/components/ui/ProjectCard";
import { cn } from "@/lib/utils";

export interface ProjectsSectionProps {
  projects: ProjectItem[];
  isActive: boolean;
  className?: string;
}

/**
 * Post-Skills Page 3 Projects showcase rendered inside `[data-projects-page-shell]`.
 * Uses `<AsciiAquarium />` as the sole background behind black-on-pink print-press
 * `ProjectCard` entries fetched live from `TRUTH_SOURCE`.
 */
export function ProjectsSection({
  projects,
  isActive,
  className,
}: ProjectsSectionProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const revealTlRef = useRef<Timeline | null>(null);
  const hasEnteredRef = useRef(false);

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
    };
  }, [isActive, projects]);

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
              <ul className="grid grid-cols-1 gap-[var(--projects-cards-gap)] md:grid-cols-2 lg:grid-cols-3">
                {projects.map((project, index) => (
                  <li key={project.id} className="flex">
                    <ProjectCard project={project} index={index} />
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
