"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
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
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const reducedMotion = useReducedMotion();
  const springConfig = { stiffness: 120, damping: 14 };
  const x = useMotionValue(0);
  const rotate = useSpring(
    useTransform(x, [-24, 24], [-14, 14]),
    springConfig,
  );
  const translateX = useSpring(
    useTransform(x, [-24, 24], [-12, 12]),
    springConfig,
  );

  const handleMouseMove = (event: React.MouseEvent<HTMLElement>) => {
    if (reducedMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    x.set(event.clientX - (rect.left + rect.width / 2));
  };

  useLayoutEffect(() => {
    if (!activeKey) return;
    const groupEl = itemRefs.current[activeKey];
    const popoverEl = popoverRef.current;
    if (!groupEl || !popoverEl) return;

    const groupRect = groupEl.getBoundingClientRect();
    const anchorCenter = groupRect.left + groupRect.width / 2;
    const width = popoverEl.offsetWidth;
    const idealLeft = anchorCenter - width / 2;
    const idealRight = anchorCenter + width / 2;

    const containerEl = groupEl.closest<HTMLElement>(
      "[data-project-detail-left]",
    );
    const boundRect = containerEl?.getBoundingClientRect();
    const minLeft = boundRect ? boundRect.left + 4 : 8;
    const maxRight = boundRect ? boundRect.right - 4 : window.innerWidth - 8;

    let nextShift = 0;
    if (idealLeft < minLeft) {
      nextShift = minLeft - idealLeft;
    } else if (idealRight > maxRight) {
      nextShift = maxRight - idealRight;
    }
    popoverEl.style.transform = `translate3d(calc(-50% + ${Math.round(nextShift)}px), 0, 0)`;
  }, [activeKey]);

  const clearActive = () => {
    x.set(0);
    setActiveKey(null);
  };

  return (
    <div
      data-animated-tooltip
      className={cn("flex flex-wrap items-center gap-y-3 pl-1", className)}
    >
      {items.map((item, idx) => {
        const key = `${item.id}-${idx}`;
        const initials = item.name
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase() ?? "")
          .join("");

        return (
          <div
            ref={(node) => {
              itemRefs.current[key] = node;
            }}
            data-tooltip-item
            className="group relative -mr-3 last:mr-0"
            key={key}
            onMouseEnter={() => {
              x.set(0);
              setActiveKey(key);
            }}
            onMouseLeave={clearActive}
            onFocus={() => {
              x.set(0);
              setActiveKey(key);
            }}
            onBlur={clearActive}
          >
            <AnimatePresence mode="popLayout">
              {activeKey === key && (
                <div
                  ref={popoverRef}
                  data-tooltip-anchor
                  className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-3"
                  style={{ transform: "translate3d(-50%, 0, 0)" }}
                >
                  <motion.div
                    data-tooltip-popover
                    initial={
                      reducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, y: 12, scale: 0.84 }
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
                              stiffness: 280,
                              damping: 18,
                            },
                          }
                    }
                    exit={
                      reducedMotion
                        ? { opacity: 0, transition: { duration: 0.01 } }
                        : { opacity: 0, y: 10, scale: 0.84 }
                    }
                    style={
                      reducedMotion
                        ? { whiteSpace: "nowrap" }
                        : {
                            x: translateX,
                            rotate,
                            whiteSpace: "nowrap",
                          }
                    }
                    className="relative flex flex-col items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs shadow-[var(--tooltip-shadow)]"
                  >
                    <div className="absolute inset-x-6 -bottom-px z-30 h-px bg-gradient-to-r from-transparent via-[var(--accent-pink)] to-transparent" />
                    <div className="relative z-30 text-sm font-bold text-[var(--ink-primary)]">
                      {item.name}
                    </div>
                    <div className="text-xs text-[var(--ink-secondary)]">
                      {item.designation}
                    </div>
                  </motion.div>
                </div>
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
                    height={96}
                    width={96}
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
                    height={96}
                    width={96}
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
