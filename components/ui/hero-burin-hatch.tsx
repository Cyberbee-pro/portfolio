"use client";

import { useEffect, useRef, useState } from "react";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { PublicSiteConfig } from "@/lib/about-core";
import { cn } from "@/lib/utils";

const DEG = Math.PI / 180;
const RADIUS_FRAC = 0.38;
const MERIDIANS = 80;
const MERIDIAN_STEP = 4.5 * DEG;
const LAT_MIN = -88 * DEG;
const LAT_STEP = 1.5 * DEG;
const LAT_N = 118;
const WIDTH_A = 3.0;
const SHADE_POW = 3.0;
const PARALLELS = 25;
const PARALLEL_STEP = 6 * DEG;
const PARALLEL_MIN = -72 * DEG;
const LON_N = 240;
const LON_STEP = 1.5 * DEG;
const CROSS_THRESHOLD = 0.2;
const WIDTH_B = 1.8;
const ALPHA_A = 0.9;
const ALPHA_B = 0.75;
const ALPHA_SILHOUETTE = 0.35;
const SILHOUETTE_W = 1.1;
const SPIN = 0.06;
const AZ_PERIOD = 26;
const EL_PERIOD = 19;
const LIGHT_TAU = 0.45;
const POINTER_Z = 0.62;
const DT_MAX = 1 / 30;
const BUF = 260;

const AXIAL_TILT = 22 * DEG;
const COS_TILT = Math.cos(AXIAL_TILT);
const SIN_TILT = Math.sin(AXIAL_TILT);

function stripToPath(buf: Float64Array, len: number): Path2D | null {
  if (len < 2) return null;
  const path = new Path2D();
  for (let pass = 0; pass < 2; pass++) {
    const start = pass === 0 ? 0 : len - 1;
    const end = pass === 0 ? len : -1;
    const step = pass === 0 ? 1 : -1;
    const side = pass === 0 ? 1 : -1;
    for (let i = start; i !== end; i += step) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(len - 1, i + 1);
      const tx = buf[i1 * 3] - buf[i0 * 3];
      const ty = buf[i1 * 3 + 1] - buf[i0 * 3 + 1];
      const mag = Math.hypot(tx, ty) || 1;
      const nx = -ty / mag;
      const ny = tx / mag;
      const px = buf[i * 3] + nx * buf[i * 3 + 2] * side;
      const py = buf[i * 3 + 1] + ny * buf[i * 3 + 2] * side;
      if (pass === 0 && i === 0) {
        path.moveTo(px, py);
      } else {
        path.lineTo(px, py);
      }
    }
  }
  path.closePath();
  return path;
}

function cleanCopy(text: string): string {
  return text.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
}

/**
 * Interactive two-pass copperplate burin engraving canvas.
 * Pauses offscreen / inactive loops and resolves stroke ink from globals.css.
 */
function BurinHatchCanvas({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const shellHost = canvas.closest<HTMLElement>("[data-crt-screen-shell]");
    const isShellActive = () =>
      !shellHost || shellHost.dataset.active === "true";
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let width = 0;
    let height = 0;
    let ink = getComputedStyle(canvas).color;
    let disposed = false;
    let rafId = 0;
    let visible = true;

    let pointerX = 0;
    let pointerY = 0;
    let hasPointer = false;
    let lx = 0.48;
    let ly = 0.42;
    let lz = 0.77;
    let elapsed = 0;
    let prevTime = performance.now();

    const stripBuf = new Float64Array(BUF * 3);

    const drawPass = (
      curves: number,
      samples: number,
      alpha: number,
      baseWidth: number,
      isMeridian: boolean,
      spin: number,
      cx: number,
      cy: number,
      radius: number,
    ) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ink;

      for (let c = 0; c < curves; c++) {
        let len = 0;
        const flush = () => {
          const path = stripToPath(stripBuf, len);
          if (path) ctx.fill(path);
          len = 0;
        };

        for (let s = 0; s < samples; s++) {
          const lat = isMeridian
            ? LAT_MIN + s * LAT_STEP
            : PARALLEL_MIN + c * PARALLEL_STEP;
          const lon = isMeridian
            ? c * MERIDIAN_STEP + spin
            : s * LON_STEP + spin;

          const cosLat = Math.cos(lat);
          const ux = cosLat * Math.cos(lon);
          const uy = Math.sin(lat);
          const uz = cosLat * Math.sin(lon);

          const ty = uy * COS_TILT - uz * SIN_TILT;
          const tz = uy * SIN_TILT + uz * COS_TILT;

          if (tz <= 0) {
            flush();
            continue;
          }

          const ndotl = Math.max(0, Math.min(1, ux * lx + ty * ly + tz * lz));
          const shade = Math.pow(1 - ndotl, SHADE_POW);

          if (!isMeridian && shade < CROSS_THRESHOLD) {
            flush();
            continue;
          }

          const hw = Math.max(0.18, shade * baseWidth * 0.5);
          stripBuf[len * 3] = cx + ux * radius;
          stripBuf[len * 3 + 1] = cy - ty * radius;
          stripBuf[len * 3 + 2] = hw;
          len++;

          if (len >= BUF - 1) {
            flush();
            stripBuf[0] = cx + ux * radius;
            stripBuf[1] = cy - ty * radius;
            stripBuf[2] = hw;
            len = 1;
          }
        }
        flush();
      }
    };

    const renderFrame = (spinAngle: number) => {
      if (width === 0 || height === 0) return;
      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const radius = Math.min(width, height) * RADIUS_FRAC;

      drawPass(
        MERIDIANS,
        LAT_N,
        ALPHA_A,
        WIDTH_A,
        true,
        spinAngle,
        cx,
        cy,
        radius,
      );

      drawPass(
        PARALLELS,
        LON_N,
        ALPHA_B,
        WIDTH_B,
        false,
        spinAngle,
        cx,
        cy,
        radius,
      );

      ctx.globalAlpha = ALPHA_SILHOUETTE;
      ctx.strokeStyle = ink;
      ctx.lineWidth = SILHOUETTE_W;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    };

    const syncSize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ink = getComputedStyle(canvas).color;
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      if (disposed || reduced || !visible || document.hidden || !isShellActive()) {
        return;
      }
      const dt = Math.min(DT_MAX, Math.max(0.001, (now - prevTime) * 0.001));
      prevTime = now;
      elapsed += dt;

      let tx: number;
      let ty: number;
      let tz: number;
      if (hasPointer) {
        tx = pointerX;
        ty = -pointerY;
        tz = POINTER_Z;
      } else {
        const az = (elapsed / AZ_PERIOD) * Math.PI * 2;
        const el = Math.sin((elapsed / EL_PERIOD) * Math.PI * 2) * 0.42 + 0.36;
        const ce = Math.cos(el);
        tx = ce * Math.sin(az);
        ty = Math.sin(el);
        tz = Math.max(0.32, ce * Math.cos(az));
      }
      const len = Math.hypot(tx, ty, tz) || 1;
      const alpha = 1 - Math.exp(-dt / LIGHT_TAU);
      lx += (tx / len - lx) * alpha;
      ly += (ty / len - ly) * alpha;
      lz += (tz / len - lz) * alpha;

      renderFrame(elapsed * SPIN);
      rafId = requestAnimationFrame(tick);
    };

    const wake = () => {
      if (
        !disposed &&
        !reduced &&
        !rafId &&
        visible &&
        !document.hidden &&
        isShellActive()
      ) {
        prevTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!isShellActive() || width === 0 || height === 0) return;
      const rect = canvas.getBoundingClientRect();
      const radius = Math.max(1, Math.min(rect.width, rect.height) * RADIUS_FRAC);
      const dx = event.clientX - (rect.left + rect.width * 0.5);
      const dy = event.clientY - (rect.top + rect.height * 0.5);
      if (Math.hypot(dx, dy) <= radius * 2.2) {
        hasPointer = true;
        pointerX = Math.max(-1.2, Math.min(1.2, dx / radius));
        pointerY = Math.max(-1.2, Math.min(1.2, dy / radius));
      } else {
        hasPointer = false;
      }
    };

    const onPointerLeave = () => {
      hasPointer = false;
    };

    const ro = new ResizeObserver(() => {
      syncSize();
      renderFrame(reduced ? 2.4 : elapsed * SPIN);
      wake();
    });
    ro.observe(canvas);

    const io = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      if (!visible) stopLoop();
      else wake();
    });
    io.observe(canvas);

    const shellObserver = shellHost
      ? new MutationObserver(() => {
          if (isShellActive()) {
            wake();
          } else {
            stopLoop();
          }
        })
      : null;
    if (shellHost && shellObserver) {
      shellObserver.observe(shellHost, {
        attributes: true,
        attributeFilter: ["data-active"],
      });
    }

    document.addEventListener("visibilitychange", wake);
    if (!reduced) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.addEventListener("pointerleave", onPointerLeave, {
        passive: true,
      });
    }

    syncSize();
    renderFrame(reduced ? 2.4 : 0);
    wake();

    return () => {
      disposed = true;
      stopLoop();
      ro.disconnect();
      io.disconnect();
      shellObserver?.disconnect();
      document.removeEventListener("visibilitychange", wake);
      if (!reduced) {
        window.removeEventListener("pointermove", onPointerMove);
        document.removeEventListener("pointerleave", onPointerLeave);
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Interactive engraved sphere"
      className={cn(
        "relative z-10 block h-full w-full text-[var(--burin-ink)]",
        className,
      )}
    />
  );
}

/**
 * Layered black-on-pink Name card scaled to the display anchor (--burin-name-size).
 */
function NameCard({ name }: { name: string }) {
  return (
    <div data-burin-name-card data-grid-avoid className="hero-card-stack">
      <div aria-hidden="true" className="hero-card-pink" />
      <div className="hero-card-black burin-card-black">
        <h1 className="font-pixel text-[length:var(--burin-name-size)] font-medium leading-[1.02] tracking-[-0.025em] text-[var(--ink-primary)]">
          {name}
        </h1>
      </div>
    </div>
  );
}

/**
 * Separate Job component below NameCard stepped down by phi (--burin-job-size).
 */
function JobTitlesList({ titles }: { titles: string[] }) {
  if (titles.length === 0) {
    return null;
  }

  return (
    <ul
      data-burin-job-list
      data-grid-avoid
      aria-label="Roles"
      className="flex flex-wrap items-center gap-3"
    >
      {titles.map((title, index) => (
        <li
          key={title}
          className="inline-flex items-center gap-2 border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 text-[length:var(--burin-job-size)] font-medium leading-[1.2] tracking-[0.01em] text-[var(--ink-secondary)]"
        >
          {index === 0 && (
            <span
              aria-hidden="true"
              className="inline-block size-2 bg-[var(--accent-pink)]"
            />
          )}
          <span>{title}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Separate black-on-pink Bio card that plays a reverse right-to-left wipe
 * (black first, pink ~100ms later) and wipes back in left-to-right to swap
 * between config.bio and config.bioSummary as scroll progresses.
 */
function BioCard({
  bio,
  bioSummary,
}: {
  bio: string;
  bioSummary: string;
}) {
  const initialCopy = cleanCopy(bio);
  const summaryCopy = cleanCopy(bioSummary);
  const containerRef = useRef<HTMLDivElement>(null);
  const pinkRef = useRef<HTMLDivElement>(null);
  const blackRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<Timeline | null>(null);
  const swapRafRef = useRef<number | null>(null);

  const canSwap = Boolean(initialCopy && summaryCopy && initialCopy !== summaryCopy);
  const [showSummary, setShowSummary] = useState(!initialCopy && Boolean(summaryCopy));
  const targetRef = useRef(showSummary);

  useEffect(() => {
    const containerEl = containerRef.current;
    const pinkEl = pinkRef.current;
    const blackEl = blackRef.current;
    if (!containerEl || !pinkEl || !blackEl || !canSwap) {
      return;
    }

    const shellHost = containerEl.closest<HTMLElement>("[data-crt-screen-shell]");
    if (!shellHost) {
      return;
    }

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const mechanicalEase = cubicBezier(0.23, 1, 0.32, 1);

    const runSwapTransition = (nextShowSummary: boolean) => {
      if (targetRef.current === nextShowSummary) {
        return;
      }
      targetRef.current = nextShowSummary;

      if (swapRafRef.current !== null) {
        cancelAnimationFrame(swapRafRef.current);
        swapRafRef.current = null;
      }
      timelineRef.current?.cancel();
      timelineRef.current = null;

      if (reduced) {
        setShowSummary(nextShowSummary);
        return;
      }

      // Reverse wipe out (right-to-left toward left center: black first, pink ~100ms later)
      const outTl = createTimeline({
        defaults: { ease: mechanicalEase },
        onComplete: () => {
          if (targetRef.current !== nextShowSummary) {
            return;
          }
          setShowSummary(nextShowSummary);
          swapRafRef.current = requestAnimationFrame(() => {
            swapRafRef.current = null;
            if (targetRef.current !== nextShowSummary) {
              return;
            }
            const inTl = createTimeline({
              defaults: { ease: mechanicalEase },
            });
            inTl
              .add(pinkEl, {
                scaleX: [0, 1],
                opacity: [0.01, 1],
                duration: 280,
              })
              .add(
                blackEl,
                {
                  scaleX: [0, 1],
                  scaleY: [0.94, 1],
                  opacity: [0.01, 1],
                  duration: 300,
                },
                90,
              );
            timelineRef.current = inTl;
          });
        },
      });

      outTl
        .add(blackEl, {
          scaleX: [1, 0],
          opacity: [1, 0.01],
          duration: 240,
        })
        .add(
          pinkEl,
          {
            scaleX: [1, 0],
            opacity: [1, 0.01],
            duration: 240,
          },
          100,
        );

      timelineRef.current = outTl;
    };

    const syncFromShell = () => {
      const wantSummary = shellHost.dataset.bioSwapped === "true";
      runSwapTransition(wantSummary);
    };

    const observer = new MutationObserver(syncFromShell);
    observer.observe(shellHost, {
      attributes: true,
      attributeFilter: ["data-bio-swapped"],
    });
    syncFromShell();

    return () => {
      observer.disconnect();
      if (swapRafRef.current !== null) {
        cancelAnimationFrame(swapRafRef.current);
        swapRafRef.current = null;
      }
      timelineRef.current?.cancel();
      timelineRef.current = null;
    };
  }, [canSwap]);

  const activeCopy = showSummary ? summaryCopy : initialCopy;
  if (!activeCopy) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      data-burin-bio-card
      data-bio-mode={showSummary ? "summary" : "bio"}
      data-grid-avoid
      className="hero-card-stack w-full"
    >
      <div ref={pinkRef} aria-hidden="true" className="hero-card-pink" />
      <div ref={blackRef} className="hero-card-black burin-card-black">
        <p className="text-[length:var(--burin-bio-size)] font-normal leading-[1.4] lg:leading-[1.48] text-[var(--ink-secondary)]">
          {activeCopy}
        </p>
      </div>
    </div>
  );
}

/**
 * Self-contained circular right-column stage keeping portrait and BurinHatch canvas
 * clipped cleanly to a true circle with zero square corner overflow.
 */
function BurinPortraitStage({
  pfpUrl,
  name,
}: {
  pfpUrl: string | null;
  name: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    // guess we'll have to cut corners
    <div
      data-burin-circle-stage
      data-grid-avoid
      className="relative mx-auto lg:mx-0 aspect-square w-full max-w-[var(--burin-stage-size)] isolate overflow-hidden rounded-[var(--radius-circle)] [clip-path:var(--burin-circle-clip)]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[12%] z-0 overflow-hidden rounded-[var(--radius-circle)] bg-[var(--bg-surface)]"
      >
        {pfpUrl && !imgFailed && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pfpUrl}
              alt={`${name} portrait`}
              decoding="async"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
              style={{
                opacity: "var(--burin-pfp-opacity)",
                filter: "var(--burin-pfp-filter)",
                maskImage: "var(--burin-pfp-mask)",
                WebkitMaskImage: "var(--burin-pfp-mask)",
              }}
            />
            <div
              className="pointer-events-none absolute inset-0"
              style={{ backgroundImage: "var(--burin-pfp-vignette)" }}
            />
          </>
        )}
      </div>
      <BurinHatchCanvas />
    </div>
  );
}

export interface HeroBurinHatchProps {
  config: PublicSiteConfig;
  primaryCta?: { label: string; href: string };
  className?: string;
}

/**
 * Post-scroll CRT interior hero backed by live TRUTH_SOURCE data:
 * NameCard + JobTitlesList + BioCard (golden-ratio scaled, reverse-wipe bio swap)
 * on the left, and circular portrait + BurinHatch engraved sphere on the right.
 */
export function HeroBurinHatch({
  config,
  primaryCta,
  className,
}: HeroBurinHatchProps) {
  return (
    <div
      className={cn(
        "relative flex h-full w-full items-center px-[var(--stage-inset)] py-[var(--stage-inset)]",
        className,
      )}
    >
      <div className="grid w-full grid-cols-1 items-center gap-[var(--burin-split-gap)] lg:grid-cols-[1.15fr_0.85fr]">
        <div className="flex flex-col items-start gap-[var(--burin-stack-gap)]">
          <NameCard name={config.name} />

          <JobTitlesList titles={config.jobTitles} />

          <BioCard bio={config.bio} bioSummary={config.bioSummary} />

          {primaryCta && (
            <a
              href={primaryCta.href}
              className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--ink-primary)]"
            >
              {primaryCta.label}
            </a>
          )}
        </div>

        <div className="flex w-full items-center justify-center lg:justify-end">
          <BurinPortraitStage pfpUrl={config.pfpUrl} name={config.name} />
        </div>
      </div>
    </div>
  );
}

export default HeroBurinHatch;
