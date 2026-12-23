"use client";

import type { AnchorHTMLAttributes, ReactNode } from "react";
import { SkillLabel } from "@/components/ui/SkillLabel";
import { cn } from "@/lib/utils";

export interface AccentLinkButtonProps
  extends AnchorHTMLAttributes<HTMLAnchorElement> {
  children: ReactNode;
  external?: boolean;
  fgClassName?: string;
}

/**
 * Shared cyan offset `SkillLabel` action link matching the `#connect`
 * "Get in Touch" social link button source of truth (`>= 44px` hit target).
 */
export function AccentLinkButton({
  children,
  external,
  href,
  target,
  rel,
  className,
  fgClassName,
  ...rest
}: AccentLinkButtonProps) {
  const isMailto = typeof href === "string" && href.toLowerCase().startsWith("mailto:");
  const resolvedExternal = external ?? (!isMailto && target === "_blank");
  const resolvedTarget = target ?? (resolvedExternal && !isMailto ? "_blank" : undefined);
  const resolvedRel =
    rel ?? (resolvedTarget === "_blank" ? "noopener noreferrer" : undefined);

  return (
    <a
      {...rest}
      href={href}
      target={resolvedTarget}
      rel={resolvedRel}
      className={cn("connect-social-link group inline-flex", className)}
    >
      <SkillLabel
        as="span"
        accent="cyan"
        fgClassName={cn(
          "min-h-11 gap-2 px-3.5 py-2 font-mono text-xs text-[var(--ink-primary)] transition-colors duration-150 group-hover:text-[var(--accent-cyan)] group-focus-visible:text-[var(--accent-cyan)]",
          fgClassName,
        )}
      >
        {children}
        {resolvedExternal && !isMailto && (
          <span aria-hidden="true" className="leading-none">
            ↗
          </span>
        )}
      </SkillLabel>
    </a>
  );
}

export default AccentLinkButton;
