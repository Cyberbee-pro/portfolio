"use client";

import type { PublicSkill } from "@/lib/about-core";
import { cn } from "@/lib/utils";

export interface SkillLabelProps {
  skill: PublicSkill;
  index: number;
  className?: string;
}

/**
 * Monochrome obsidian-on-pink print-press skill label with zero-padded index tag,
 * crisp accent pip, Pixelify Sans typography, and compositor hover shift.
 */
export function SkillLabel({ skill, index, className }: SkillLabelProps) {
  const paddedIndex = `[${String(index + 1).padStart(2, "0")}]`;

  return (
    <div
      data-skill-label
      data-skill-type={skill.type ?? "general"}
      className={cn("skill-label-card", className)}
    >
      <div aria-hidden="true" className="skill-label-pink" />
      <div className="skill-label-fg">
        <span
          aria-hidden="true"
          className="inline-block size-2 shrink-0 bg-[var(--accent-pink)]"
        />
        <span className="font-mono text-[length:var(--skill-index-size)] font-normal leading-none tracking-[0.04em] text-[var(--text-muted)] [font-variant-numeric:tabular-nums]">
          {paddedIndex}
        </span>
        <span className="font-pixel text-[length:var(--skill-name-size)] font-medium leading-[1.15] tracking-[-0.015em] text-[var(--text-primary)]">
          {skill.name}
        </span>
      </div>
    </div>
  );
}

export default SkillLabel;
