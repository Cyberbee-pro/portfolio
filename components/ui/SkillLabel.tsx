"use client";

import type { HTMLAttributes, ReactNode } from "react";
import type { PublicSkill } from "@/lib/about-core";
import { cn } from "@/lib/utils";

export interface SkillLabelProps
  extends Omit<HTMLAttributes<HTMLElement>, "as" | "children"> {
  skill?: PublicSkill;
  index?: number;
  label?: string;
  children?: ReactNode;
  mirrored?: boolean;
  active?: boolean;
  block?: boolean;
  accent?: "pink" | "cyan";
  as?: "div" | "button" | "span";
  type?: "button" | "submit" | "reset";
  fgClassName?: string;
}

/**
 * Monochrome obsidian-on-pink print-press label with zero-padded index tag,
 * accent pip, optional mirrored shadow accent, block layout mode, and tab/button support.
 */
export function SkillLabel({
  skill,
  index,
  label,
  children,
  mirrored = false,
  active = false,
  block = false,
  accent = "pink",
  as = "div",
  type = "button",
  className,
  fgClassName,
  ...rest
}: SkillLabelProps) {
  const paddedIndex =
    typeof index === "number"
      ? `[${String(index + 1).padStart(2, "0")}]`
      : null;
  const displayName = label ?? skill?.name ?? null;
  const isInteractive = as === "button";

  const innerContent = children ?? (
    <>
      <span
        aria-hidden="true"
        className="inline-block size-2 shrink-0 bg-[var(--skill-accent,var(--accent-pink))]"
      />
      {paddedIndex && (
        <span className="font-mono text-[length:var(--skill-index-size)] font-normal leading-none tracking-[0.04em] text-[var(--text-muted)] [font-variant-numeric:tabular-nums]">
          {paddedIndex}
        </span>
      )}
      {displayName && (
        <span className="font-pixel text-[length:var(--skill-name-size)] font-medium leading-[1.15] tracking-[-0.015em] text-[var(--text-primary)]">
          {displayName}
        </span>
      )}
    </>
  );

  const sharedDataProps = {
    ...(skill ? { "data-skill-label": "", "data-skill-type": skill.type ?? "general" } : {}),
    "data-mirrored": mirrored ? "true" : undefined,
    "data-active": active ? "true" : undefined,
    "data-block": block ? "true" : undefined,
    "data-accent": accent !== "pink" ? accent : undefined,
    "data-interactive": isInteractive ? "true" : undefined,
  };

  if (as === "button") {
    return (
      <button
        type={type}
        {...sharedDataProps}
        {...rest}
        className={cn(
          "skill-label-card cursor-pointer text-left",
          className,
        )}
      >
        <div aria-hidden="true" className="skill-label-pink" />
        <div className={cn("skill-label-fg", fgClassName)}>{innerContent}</div>
      </button>
    );
  }

  if (as === "span") {
    return (
      <span
        {...sharedDataProps}
        {...rest}
        className={cn("skill-label-card", className)}
      >
        <span aria-hidden="true" className="skill-label-pink" />
        <span className={cn("skill-label-fg", fgClassName)}>{innerContent}</span>
      </span>
    );
  }

  return (
    <div
      {...sharedDataProps}
      {...rest}
      className={cn("skill-label-card", className)}
    >
      <div aria-hidden="true" className="skill-label-pink" />
      <div className={cn("skill-label-fg", fgClassName)}>{innerContent}</div>
    </div>
  );
}

export default SkillLabel;
