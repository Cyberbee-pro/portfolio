"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createGlyphSwellEngine } from "@/lib/glyph-swell-renderer";

/**
 * Glyph Swell
 * A quiet grid of monospaced marks. Swells start from wherever your pointer
 * is and travel outward as rings, lifting each cell through denser glyphs
 * and brighter ink as the ring passes — the letter-after-letter cascade,
 * spread over a whole surface. Left alone, slow swells start from random
 * cells.
 */

type Props = {
  /** Background, ink, crest accent (CSS colors; defaults to globals.css tokens). */
  colors?: [string, string, string];
  /** Glyphs from quiet to loud. */
  ramp?: string;
  /** Cell size in CSS px (defaults to --glyph-cell). */
  cell?: number;
  className?: string;
  children?: ReactNode;
};

export function GlyphSwell({
  colors,
  ramp = "·:-+=*#",
  cell,
  className = "",
  children,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block";
    host.prepend(canvas);

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = !matchMedia("(hover: hover) and (pointer: fine)").matches;
    const dpr = Math.min(devicePixelRatio, 2);

    const engine = createGlyphSwellEngine({
      canvas,
      ramp,
      colors,
      cell,
      dpr,
      coarse,
      fillBackground: false,
    });
    if (!engine) return () => canvas.remove();

    let raf = 0;
    let visible = true;
    let alive = true;
    const minInterval = coarse ? 33 : 24;
    const t0 = performance.now();
    const nowSec = () => (performance.now() - t0) / 1000;

    const resize = () => engine.resize(host.clientWidth, host.clientHeight);

    const loop = (ms: number) => {
      if (!visible || document.hidden) {
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(loop);
      resize();
      engine.stepLive(ms, minInterval);
    };

    const wake = () => {
      if (!reduced && !raf && visible && !document.hidden) {
        raf = requestAnimationFrame(loop);
      }
    };

    const at = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (x < 0 || y < 0 || x > r.width || y > r.height) return null;
      return { x, y };
    };

    const onMove = (e: PointerEvent) => {
      const c = at(e);
      if (c) engine.triggerMove(c.x, c.y);
    };

    const onDown = (e: PointerEvent) => {
      const c = at(e);
      if (c) engine.triggerDown(c.x, c.y);
    };

    document.fonts?.ready.then(() => {
      if (!alive) return;
      engine.repaintAtlas();
      resize();
      if (reduced) engine.renderStaticReduced();
      else if (visible && !document.hidden) engine.frame(nowSec());
    });

    resize();
    if (reduced) {
      engine.renderStaticReduced();
    } else {
      engine.frame(0);
    }

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake();
    });
    io.observe(host);

    const ro = new ResizeObserver(() => {
      resize();
      if (reduced) {
        engine.renderStaticReduced();
      } else if (visible && !document.hidden) {
        engine.frame(nowSec());
      }
    });
    ro.observe(host);

    document.addEventListener("visibilitychange", wake);
    if (!reduced) {
      wake();
      if (!coarse) {
        window.addEventListener("pointermove", onMove, { passive: true });
      }
      window.addEventListener("pointerdown", onDown, { passive: true });
    }

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      raf = 0;
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      engine.dispose();
      canvas.remove();
    };
  }, [colors, ramp, cell]);

  return (
    <div
      ref={hostRef}
      className={`relative isolate overflow-hidden bg-[var(--glyph-bg)] ${className}`}
      style={colors ? { background: colors[0] } : undefined}
    >
      {children && <div className="relative z-[1] h-full">{children}</div>}
    </div>
  );
}

export default GlyphSwell;
