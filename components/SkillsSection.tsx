"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { PublicSkill } from "@/lib/about-core";
import { GridPulse } from "@/components/ui/grid-pulse";
import {
  PixelSkillsBanner,
  readCssDurationMs,
  readCssFloat,
} from "@/components/ui/PixelSkillsBanner";
import { SkillLabel } from "@/components/ui/SkillLabel";
import { cn } from "@/lib/utils";

export interface SkillsSectionProps {
  skills: PublicSkill[];
  isActive: boolean;
  /** True while Page 2 is actively exiting toward Page 3 (triggers reverse exit + resets rain). */
  isExiting?: boolean;
  /** True while Page 3 bottom-to-top wipe covers Page 2, pausing background loops. */
  isCoveredByProjectsWipe?: boolean;
  className?: string;
}

interface SkillGroup {
  key: string;
  label: string | null;
  items: Array<{ skill: PublicSkill; globalIndex: number }>;
}

const CATEGORY_PLURALS: Record<string, string> = {
  tool: "Tools",
  language: "Languages",
  framework: "Frameworks",
  system: "Systems",
  systems: "Systems",
  security: "Security",
  performance: "Performance",
};

function formatCategoryLabel(rawType: string): string {
  const clean = rawType.trim().toLowerCase();
  if (CATEGORY_PLURALS[clean]) {
    return CATEGORY_PLURALS[clean];
  }
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function groupSkills(skills: PublicSkill[]): SkillGroup[] {
  const hasCategories = skills.some((s) => Boolean(s.type));
  if (!hasCategories) {
    return [
      {
        key: "all",
        label: null,
        items: skills.map((skill, idx) => ({ skill, globalIndex: idx })),
      },
    ];
  }

  const map = new Map<string, PublicSkill[]>();
  for (const skill of skills) {
    const key = skill.type ?? "general";
    const bucket = map.get(key);
    if (bucket) {
      bucket.push(skill);
    } else {
      map.set(key, [skill]);
    }
  }

  let runningIndex = 0;
  const groups: SkillGroup[] = [];
  for (const [key, items] of map.entries()) {
    const mapped = items.map((skill) => ({
      skill,
      globalIndex: runningIndex++,
    }));
    groups.push({
      key,
      label: formatCategoryLabel(key),
      items: mapped,
    });
  }
  return groups;
}

/**
 * Post-wipe Competencies & Skills showcase rendered inside `[data-next-page-shell]`.
 * Pairs a top full-bleed PixelSkillsBanner with dynamically fetched cyber SkillLabel badges.
 */
export function SkillsSection({
  skills,
  isActive,
  isExiting = false,
  isCoveredByProjectsWipe = false,
  className,
}: SkillsSectionProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const revealTlRef = useRef<Timeline | null>(null);
  const hasEnteredRef = useRef(false);
  const hasCompletedRevealRef = useRef(false);
  const [rainFinished, setRainFinished] = useState(false);
  const [prevActive, setPrevActive] = useState(isActive);
  const [prevExiting, setPrevExiting] = useState(isExiting);
  const effectiveActive = isActive && !isExiting && !isCoveredByProjectsWipe;

  if (isActive !== prevActive) {
    setPrevActive(isActive);
    setRainFinished(false);
  }
  if (isExiting !== prevExiting) {
    setPrevExiting(isExiting);
    setRainFinished(false);
  }

  const handleRainComplete = useCallback(() => {
    setRainFinished(true);
  }, []);

  const groups = useMemo(() => groupSkills(skills), [skills]);

  // Fallback guard so labels still reveal if background tab throttling pauses rAF mid-rain
  useEffect(() => {
    if (!effectiveActive || rainFinished) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const styles = getComputedStyle(document.documentElement);
    const rainDurationMs = readCssDurationMs(
      styles,
      "--pixel-banner-rain-duration-ms",
      520,
    );
    const rainStaggerMs = readCssDurationMs(
      styles,
      "--pixel-banner-rain-stagger-ms",
      140,
    );
    const postRainDelayMs = readCssDurationMs(
      styles,
      "--skills-post-rain-delay-ms",
      30,
    );

    const timer = window.setTimeout(() => {
      setRainFinished(true);
    }, rainDurationMs + rainStaggerMs + postRainDelayMs);

    return () => window.clearTimeout(timer);
  }, [effectiveActive, rainFinished]);

  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const targets = [
      ...stageEl.querySelectorAll<HTMLElement>(
        "[data-skill-category], [data-skill-label]",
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
      hasEnteredRef.current = effectiveActive;
      hasCompletedRevealRef.current = effectiveActive;
      setRevealed(effectiveActive);
      clearInline();
      return;
    }

    if (!isActive) {
      hasEnteredRef.current = false;
      hasCompletedRevealRef.current = false;
      setRevealed(false);
      clearInline();
      stageEl.scrollTop = 0;
      return;
    }

    if (isExiting) {
      const wasEntered = hasEnteredRef.current;
      hasEnteredRef.current = false;
      hasCompletedRevealRef.current = false;
      if (!wasEntered) {
        setRevealed(false);
        clearInline();
        return;
      }

      const styles = getComputedStyle(document.documentElement);
      const ease = cubicBezier(
        readCssFloat(styles, "--ease-mechanical-p1", 0.23),
        readCssFloat(styles, "--ease-mechanical-p2", 1),
        readCssFloat(styles, "--ease-mechanical-p3", 0.32),
        readCssFloat(styles, "--ease-mechanical-p4", 1),
      );
      const enterY = readCssFloat(styles, "--skill-enter-y", 20);
      const exitMs = Math.round(readCssFloat(styles, "--skill-enter-ms", 200) * 0.55);

      const tl = createTimeline({
        defaults: { ease },
        onComplete: () => {
          if (hasEnteredRef.current) return;
          setRevealed(false);
          clearInline();
        },
      });
      for (const el of targets) {
        el.style.pointerEvents = "none";
        tl.add(
          el,
          {
            translateY: [0, enterY],
            opacity: [1, 0],
            duration: exitMs,
          },
          0,
        );
      }
      revealTlRef.current = tl;
      return () => {
        revealTlRef.current?.cancel();
        revealTlRef.current = null;
      };
    }

    if (!rainFinished) {
      hasEnteredRef.current = false;
      hasCompletedRevealRef.current = false;
      setRevealed(false);
      clearInline();
      return;
    }

    if (hasEnteredRef.current) {
      if (hasCompletedRevealRef.current) {
        setRevealed(true);
        clearInline();
      }
      return;
    }
    hasEnteredRef.current = true;
    hasCompletedRevealRef.current = false;

    const styles = getComputedStyle(document.documentElement);
    const ease = cubicBezier(
      readCssFloat(styles, "--ease-mechanical-p1", 0.23),
      readCssFloat(styles, "--ease-mechanical-p2", 1),
      readCssFloat(styles, "--ease-mechanical-p3", 0.32),
      readCssFloat(styles, "--ease-mechanical-p4", 1),
    );
    const enterY = readCssFloat(styles, "--skill-enter-y", 20);
    const enterMs = readCssFloat(styles, "--skill-enter-ms", 200);
    const staggerMs = readCssFloat(styles, "--skill-stagger-ms", 15);
    const postRainDelayMs = readCssDurationMs(
      styles,
      "--skills-post-rain-delay-ms",
      20,
    );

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
        postRainDelayMs + idx * staggerMs,
      );
    });

    revealTlRef.current = tl;

    return () => {
      if (!hasCompletedRevealRef.current) {
        hasEnteredRef.current = false;
      }
      revealTlRef.current?.cancel();
      revealTlRef.current = null;
    };
  }, [effectiveActive, isActive, isExiting, rainFinished, groups]);

  return (
    <div
      ref={stageRef}
      id="skills"
      data-skills-section
      className={cn("skills-stage", className)}
    >
      <div className="relative min-h-full w-full">
        <GridPulse skipIntro paused={!effectiveActive} />

        <div data-grid-avoid data-grid-block className="relative z-10">
          <PixelSkillsBanner
            paused={!effectiveActive}
            onRainComplete={handleRainComplete}
          />
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[var(--skills-section-max-w)] px-[var(--stage-inset)] pt-[var(--skills-top-gap)] pb-[var(--skills-bottom-pad)]">
          {skills.length === 0 ? (
            <p className="font-mono text-sm text-[var(--text-muted)]">
              No skills configured in service.
            </p>
          ) : (
            <div className="flex flex-col gap-[var(--skills-grid-gap)]">
              {groups.map((group) => (
                <section
                  key={group.key}
                  aria-label={group.label ?? "Skills"}
                  className="flex flex-col gap-[var(--skills-badge-gap)]"
                >
                  {group.label && (
                    <div
                      data-skill-category
                      data-grid-avoid
                      className="inline-flex w-fit items-center gap-3"
                    >
                      <span
                        aria-hidden="true"
                        className="inline-block size-2 bg-[var(--accent-pink)]"
                      />
                      <h3 className="font-pixel text-[length:var(--skill-category-size)] font-medium leading-[1.15] tracking-[-0.02em] text-[var(--text-primary)]">
                        {group.label}
                      </h3>
                    </div>
                  )}

                  <ul className="flex flex-wrap items-start gap-[var(--skills-badge-gap)]">
                    {group.items.map(({ skill, globalIndex }) => (
                      <li
                        key={skill.id}
                        data-grid-avoid
                        className="inline-flex"
                      >
                        <SkillLabel skill={skill} index={globalIndex} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SkillsSection;
