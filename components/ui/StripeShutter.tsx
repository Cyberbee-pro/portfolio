"use client";

import {
  forwardRef,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { readCssDurationMs } from "@/components/ui/PixelSkillsBanner";
import { cn } from "@/lib/utils";

export const STRIPE_COUNT = 10;
const STRIPE_INDICES = Array.from({ length: STRIPE_COUNT }, (_, idx) => idx);

export type StripeShutterMode = "stage" | "route";
export type StripeShutterDirection = "forward" | "reverse";
export type StripeShutterPhase =
  | "idle"
  | "priming"
  | "closing"
  | "loading"
  | "opening";

export interface StripeShutterProps extends HTMLAttributes<HTMLDivElement> {
  /** Stage mode: toggles bottom-up stripe curtain open/closed. */
  active?: boolean;
  /** Route mode: drives priming -> closing -> loading -> opening -> idle phases. */
  phase?: StripeShutterPhase;
  /** Route mode stagger order (left-to-right forward, right-to-left reverse). */
  direction?: StripeShutterDirection;
  /** Selects stage-boundary vs route-transition CSS state selectors. */
  mode?: StripeShutterMode;
  /** Optional content rendered above the black curtain (e.g. route loader readout). */
  children?: ReactNode;
}

/**
 * Total duration (ms) for one 10-stripe bottom-up wipe to cover or retract,
 * computed strictly from `--stripe-*` custom properties in `app/globals.css`.
 */
export function getStripeShutterTotalMs(styles: CSSStyleDeclaration): number {
  const stripeMs = readCssDurationMs(styles, "--stripe-ms", 280);
  const staggerMs = readCssDurationMs(styles, "--stripe-stagger-ms", 32);
  const curtainDelayMs = readCssDurationMs(
    styles,
    "--stripe-curtain-delay-ms",
    65,
  );
  return (STRIPE_COUNT - 1) * staggerMs + curtainDelayMs + stripeMs;
}

/**
 * Shared 10-column staggered bottom-up `--accent-pink` + `--bg-canvas` vertical
 * stripe shutter (`scaleY(0) -> scaleY(1)`, `transform-origin: bottom center`).
 * Reused across Hero/Bio/Skills/Projects/Certificates/Connect stage boundaries
 * and route transitions (`SideShutterTransition`).
 */
export const StripeShutter = forwardRef<HTMLDivElement, StripeShutterProps>(
  function StripeShutter(
    {
      active = false,
      phase = "idle",
      direction = "forward",
      mode = "stage",
      className,
      style,
      children,
      ...rest
    },
    ref,
  ) {
    const isRoute = mode === "route";
    const mergedStyle = {
      "--stripe-count": STRIPE_COUNT,
      ...style,
    } as CSSProperties;

    return (
      <div
        ref={ref}
        data-stripe-shutter={mode}
        data-wipe-active={!isRoute ? (active ? "true" : "false") : undefined}
        data-shutter-phase={isRoute ? phase : undefined}
        data-shutter-dir={isRoute ? direction : undefined}
        data-shutter-active={
          isRoute ? (phase !== "idle" ? "true" : "false") : undefined
        }
        aria-hidden={isRoute ? phase !== "loading" : true}
        className={cn(
          "stripe-shutter",
          isRoute ? "stripe-shutter-route" : "stripe-shutter-stage",
          className,
        )}
        style={mergedStyle}
        {...rest}
      >
        <div aria-hidden="true" className="stripe-shutter-grid">
          {STRIPE_INDICES.map((index) => (
            <div
              key={index}
              className="stripe-col"
              style={{ "--stripe-index": index } as CSSProperties}
            >
              <div className="stripe-layer stripe-pink" />
              <div className="stripe-layer stripe-black" />
            </div>
          ))}
        </div>
        {children ? (
          <div className="stripe-shutter-content">{children}</div>
        ) : null}
      </div>
    );
  },
);

export default StripeShutter;
