"use client";

import React, { useState } from "react";
import {
  motion,
  useTransform,
  AnimatePresence,
  useMotionValue,
  useSpring,
  useReducedMotion,
} from "framer-motion";
import { cn } from "@/lib/utils";

export interface TooltipContributorItem {
  id: number;
  name: string;
  designation: string;
  image?: string;
  href?: string;
}

export const AnimatedTooltip = ({
  items,
  className,
}: {
  items: TooltipContributorItem[];
  className?: string;
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const reducedMotion = useReducedMotion();
  const springConfig = { stiffness: 100, damping: 5 };
  const x = useMotionValue(0);
  const rotate = useSpring(
    useTransform(x, [-100, 100], [-45, 45]),
    springConfig,
  );
  const translateX = useSpring(
    useTransform(x, [-100, 100], [-50, 50]),
    springConfig,
  );
  const handleMouseMove = (event: React.MouseEvent<HTMLElement>) => {
    if (reducedMotion) return;
    const halfWidth = event.currentTarget.offsetWidth / 2;
    x.set(event.nativeEvent.offsetX - halfWidth);
  };

  return (
    <div
      data-animated-tooltip
      className={cn("flex items-center gap-2", className)}
    >
      {items.map((item) => {
        const initials = item.name
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase() ?? "")
          .join("");

        return (
          <div
            className="-mr-4 relative group"
            key={item.id}
            onMouseEnter={() => setHoveredIndex(item.id)}
            onMouseLeave={() => setHoveredIndex(null)}
            onFocus={() => setHoveredIndex(item.id)}
            onBlur={() => setHoveredIndex(null)}
          >
            <AnimatePresence mode="popLayout">
              {hoveredIndex === item.id && (
                <motion.div
                  data-tooltip-popover
                  initial={
                    reducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 20, scale: 0.6 }
                  }
                  animate={
                    reducedMotion
                      ? { opacity: 1 }
                      : {
                          opacity: 1,
                          y: 0,
                          scale: 1,
                          transition: {
                            type: "spring",
                            stiffness: 260,
                            damping: 10,
                          },
                        }
                  }
                  exit={
                    reducedMotion
                      ? { opacity: 0, transition: { duration: 0.01 } }
                      : { opacity: 0, y: 20, scale: 0.6 }
                  }
                  style={
                    reducedMotion
                      ? { whiteSpace: "nowrap" }
                      : {
                          translateX,
                          rotate,
                          whiteSpace: "nowrap",
                        }
                  }
                  className="pointer-events-none absolute -top-16 -left-1/2 translate-x-1/2 z-50 flex flex-col items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs shadow-[var(--tooltip-shadow)]"
                >
                  <div className="absolute inset-x-10 -bottom-px z-30 h-px w-[20%] bg-gradient-to-r from-transparent via-[var(--accent-pink)] to-transparent" />
                  <div className="relative z-30 text-sm font-bold text-[var(--ink-primary)]">
                    {item.name}
                  </div>
                  <div className="text-xs text-[var(--ink-secondary)]">
                    {item.designation}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {item.href ? (
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${item.name} — ${item.designation}`}
                className="block rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
              >
                {item.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    onMouseMove={handleMouseMove}
                    height={100}
                    width={100}
                    src={item.image}
                    alt={item.name}
                    className="relative !m-0 h-12 w-12 rounded-full border-2 border-[var(--border-subtle)] object-cover object-top !p-0 transition duration-300 group-hover:z-30 group-hover:scale-105"
                  />
                ) : (
                  <span
                    onMouseMove={handleMouseMove}
                    className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-xs font-medium text-[var(--ink-primary)] transition duration-300 group-hover:z-30 group-hover:scale-105"
                  >
                    {initials || "?"}
                  </span>
                )}
              </a>
            ) : (
              <button
                type="button"
                aria-label={`${item.name} — ${item.designation}`}
                className="block rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
              >
                {item.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    onMouseMove={handleMouseMove}
                    height={100}
                    width={100}
                    src={item.image}
                    alt={item.name}
                    className="relative !m-0 h-12 w-12 rounded-full border-2 border-[var(--border-subtle)] object-cover object-top !p-0 transition duration-300 group-hover:z-30 group-hover:scale-105"
                  />
                ) : (
                  <span
                    onMouseMove={handleMouseMove}
                    className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-xs font-medium text-[var(--ink-primary)] transition duration-300 group-hover:z-30 group-hover:scale-105"
                  >
                    {initials || "?"}
                  </span>
                )}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default AnimatedTooltip;
