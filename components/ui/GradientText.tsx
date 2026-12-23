"use client";

import {
  useEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";

export type GradientTextVariant = "linear" | "radial" | "conic";
export type GradientTextDirection = "forward" | "reverse";

export interface GradientTextProps {
  children: ReactNode;
  colors?: string[];
  animationSpeed?: number;
  variant?: GradientTextVariant;
  angle?: number;
  direction?: GradientTextDirection;
  scale?: number;
  yoyo?: boolean;
  glow?: number;
  showBorder?: boolean;
  borderWidth?: number;
  pauseOnHover?: boolean;
  followPointer?: boolean;
  paused?: boolean;
  className?: string;
  style?: CSSProperties;
}

const DEFAULT_COLORS = [
  "var(--gt-default-1)",
  "var(--gt-default-2)",
  "var(--gt-default-3)",
];

function buildGradientValue(
  palette: string[],
  variant: GradientTextVariant,
  angle: number,
  scale: number,
  phase: number,
  pointerX: number,
  pointerY: number,
  followPointer: boolean,
): string {
  const safeColors = palette.length >= 2 ? palette : DEFAULT_COLORS;
  const count = safeColors.length;
  const safeScale = Math.max(0.5, scale);
  const cx = followPointer ? 20 + pointerX * 60 : 50;
  const cy = followPointer ? 20 + pointerY * 60 : 50;

  if (variant === "conic") {
    const spin = angle + phase * 360 + (followPointer ? (pointerX - 0.5) * 90 : 0);
    const stops = [...safeColors, safeColors[0]].map((color, idx) => {
      const pct = (idx / count) * 100;
      return `${color} ${pct.toFixed(2)}%`;
    });
    return `conic-gradient(from ${spin.toFixed(2)}deg at ${cx.toFixed(1)}% ${cy.toFixed(1)}%, ${stops.join(", ")})`;
  }

  const periodPct = safeScale * 100;
  const shiftPct = ((phase % 1) + 1) % 1 * periodPct;
  const stops = [...safeColors, safeColors[0]].map((color, idx) => {
    const pos = shiftPct + (idx / count) * periodPct;
    return `${color} ${pos.toFixed(2)}%`;
  });

  if (variant === "radial") {
    const shiftedStops = [...safeColors, safeColors[0]].map((color, idx) => {
      const pos = shiftPct + (idx / count) * periodPct;
      return `${color} ${pos.toFixed(2)}%`;
    });
    return `repeating-radial-gradient(circle at ${cx.toFixed(1)}% ${cy.toFixed(1)}%, ${shiftedStops.join(", ")})`;
  }

  const dynamicAngle = followPointer ? angle + (pointerX - 0.5) * 60 : angle;
  return `repeating-linear-gradient(${dynamicAngle.toFixed(2)}deg, ${stops.join(", ")})`;
}

/**
 * Animated CSS custom-property (`--gt-gradient`) gradient text component
 * ported to strict TypeScript using `app/globals.css` design tokens.
 * Pauses `rAF` automatically via `IntersectionObserver`, `document.hidden`,
 * `paused`, and `prefers-reduced-motion: reduce`.
 */
export function GradientText({
  children,
  colors = DEFAULT_COLORS,
  animationSpeed = 6,
  variant = "linear",
  angle = 90,
  direction = "forward",
  scale = 2,
  yoyo = true,
  glow = 0,
  showBorder = false,
  borderWidth = 1,
  pauseOnHover = false,
  followPointer = false,
  paused = false,
  className = "",
  style,
}: GradientTextProps) {
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const settingsRef = useRef({
    colors,
    animationSpeed,
    variant,
    angle,
    direction,
    scale,
    yoyo,
    pauseOnHover,
    followPointer,
    paused,
  });
  const hoveredRef = useRef(false);
  const pointerRef = useRef({ x: 0.5, y: 0.5 });
  const loopControlRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    settingsRef.current = {
      colors,
      animationSpeed,
      variant,
      angle,
      direction,
      scale,
      yoyo,
      pauseOnHover,
      followPointer,
      paused,
    };
    loopControlRef.current?.();
  }, [
    colors,
    animationSpeed,
    variant,
    angle,
    direction,
    scale,
    yoyo,
    pauseOnHover,
    followPointer,
    paused,
  ]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let rafId = 0;
    let isIntersecting = true;
    let prevTime = 0;
    let progress = 0;

    const paint = (phase: number) => {
      const cfg = settingsRef.current;
      const grad = buildGradientValue(
        cfg.colors,
        cfg.variant,
        cfg.angle,
        cfg.scale,
        phase,
        pointerRef.current.x,
        pointerRef.current.y,
        cfg.followPointer,
      );
      el.style.setProperty("--gt-gradient", grad);
    };

    const stopRaf = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const canAnimate = () => {
      const cfg = settingsRef.current;
      return (
        !reducedMotion &&
        isIntersecting &&
        !document.hidden &&
        !cfg.paused &&
        !(cfg.pauseOnHover && hoveredRef.current)
      );
    };

    const tick = (now: number) => {
      rafId = 0;
      if (!canAnimate()) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) * 0.001));
      prevTime = now;

      const cfg = settingsRef.current;
      const durationSec = Math.max(0.4, cfg.animationSpeed);
      const dirSign = cfg.direction === "reverse" ? -1 : 1;
      progress += (dt / durationSec) * dirSign;

      const phase = cfg.yoyo
        ? 0.5 - 0.5 * Math.cos(progress * Math.PI * 2)
        : ((progress % 1) + 1) % 1;

      paint(phase);
      rafId = window.requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      if (reducedMotion) {
        stopRaf();
        paint(0);
        return;
      }
      if (canAnimate()) {
        if (!rafId) {
          prevTime = performance.now();
          rafId = window.requestAnimationFrame(tick);
        }
      } else {
        stopRaf();
      }
    };

    loopControlRef.current = syncLoop;
    paint(0);

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              isIntersecting = entry ? entry.isIntersecting : true;
              syncLoop();
            },
            { threshold: 0 },
          )
        : null;
    observer?.observe(el);

    const handleVisibility = () => syncLoop();
    const handlePointerEnter = () => {
      hoveredRef.current = true;
      syncLoop();
    };
    const handlePointerLeave = () => {
      hoveredRef.current = false;
      pointerRef.current = { x: 0.5, y: 0.5 };
      syncLoop();
    };
    const handlePointerMove = (event: PointerEvent) => {
      if (!settingsRef.current.followPointer) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerRef.current = {
        x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
        y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
      };
      if (reducedMotion || !rafId) {
        paint(((progress % 1) + 1) % 1);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    el.addEventListener("pointerenter", handlePointerEnter);
    el.addEventListener("pointerleave", handlePointerLeave);
    el.addEventListener("pointermove", handlePointerMove);
    syncLoop();

    return () => {
      stopRaf();
      loopControlRef.current = null;
      observer?.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
      el.removeEventListener("pointerenter", handlePointerEnter);
      el.removeEventListener("pointerleave", handlePointerLeave);
      el.removeEventListener("pointermove", handlePointerMove);
    };
  }, []);

  const rootStyle: CSSProperties = {
    ...(showBorder ? ({ "--gt-border-width": `${borderWidth}px` } as CSSProperties) : undefined),
    ...(glow > 0 ? ({ "--gt-glow-blur": `${glow}px` } as CSSProperties) : undefined),
    ...style,
  };

  return (
    <span
      ref={rootRef}
      data-gradient-text
      data-variant={variant}
      data-show-border={showBorder ? "true" : "false"}
      className={className ? `gradient-text ${className}` : "gradient-text"}
      style={rootStyle}
    >
      {showBorder && (
        <span
          aria-hidden="true"
          className="gradient-text__border"
        />
      )}
      {glow > 0 && (
        <span
          aria-hidden="true"
          data-gradient-glow
          className="gradient-text__glow"
        >
          {children}
        </span>
      )}
      <span className="gradient-text__text">{children}</span>
    </span>
  );
}

export default GradientText;
