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

function readCssFloat(
  styles: CSSStyleDeclaration,
  token: string,
  fallback: number,
): number {
  const parsed = Number.parseFloat(styles.getPropertyValue(token).trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readBurinMotionConfig() {
  const styles = getComputedStyle(document.documentElement);
  return {
    easeP1: readCssFloat(styles, "--ease-mechanical-p1", 0.23),
    easeP2: readCssFloat(styles, "--ease-mechanical-p2", 1),
    easeP3: readCssFloat(styles, "--ease-mechanical-p3", 0.32),
    easeP4: readCssFloat(styles, "--ease-mechanical-p4", 1),
    enterCardMs: readCssFloat(styles, "--burin-enter-card-ms", 280),
    enterLayerDelayMs: readCssFloat(styles, "--burin-enter-layer-delay-ms", 90),
    enterStackStaggerMs: readCssFloat(
      styles,
      "--burin-enter-stack-stagger-ms",
      80,
    ),
    enterJobStaggerMs: readCssFloat(styles, "--burin-enter-job-stagger-ms", 45),
    swapOutMs: readCssFloat(styles, "--burin-swap-out-ms", 220),
    swapPinkDelayMs: readCssFloat(styles, "--burin-swap-pink-delay-ms", 90),
    swapInMs: readCssFloat(styles, "--burin-swap-in-ms", 280),
    recoilMs: readCssFloat(styles, "--burin-recoil-ms", 260),
    pinkDiscMs: readCssFloat(styles, "--burin-pink-disc-ms", 260),
    pinkDiscScale: readCssFloat(styles, "--burin-pink-disc-scale", 0.06),
    irisDelayMs: readCssFloat(styles, "--burin-iris-delay-ms", 110),
    irisMs: readCssFloat(styles, "--burin-iris-ms", 420),
    eclipseDelayMs: readCssFloat(styles, "--burin-eclipse-delay-ms", 140),
    lightSweepMs: readCssFloat(styles, "--burin-light-sweep-ms", 720),
    spinSurge: readCssFloat(styles, "--burin-spin-surge", 4.5),
    jobGlideX: readCssFloat(styles, "--burin-job-glide-x", -14),
    recoilX: readCssFloat(styles, "--burin-recoil-x", -6),
    pfpEnterScale: readCssFloat(styles, "--burin-pfp-enter-scale", 1.32),
    pfpOpacity: readCssFloat(styles, "--burin-pfp-opacity", 0.46),
    circleClipClosed:
      styles.getPropertyValue("--burin-circle-clip-closed").trim() ||
      "circle(0% at 50% 50%)",
    circleClipOpen:
      styles.getPropertyValue("--burin-circle-clip").trim() ||
      "circle(50% at 50% 50%)",
    cardScaleY: readCssFloat(styles, "--burin-enter-card-scale-y", 0.92),
    driftPx: readCssFloat(styles, "--burin-drift-px", 14),
  };
}

function clearInlineTransforms(elements: Array<HTMLElement | null>): void {
  for (const el of elements) {
    if (!el) continue;
    el.style.transform = "";
    el.style.opacity = "";
    el.style.clipPath = "";
  }
}

function setRevealedFlag(
  elements: Array<HTMLElement | null>,
  revealed: boolean,
): void {
  for (const el of elements) {
    if (!el) continue;
    el.dataset.revealed = revealed ? "true" : "false";
  }
}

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
 * Pauses offscreen / inactive loops and resolves ink and sweep timing from globals.css.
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
    const { lightSweepMs, spinSurge } = readBurinMotionConfig();
    const sweepDurationSec = lightSweepMs * 0.001;

    let width = 0;
    let height = 0;
    let ink = getComputedStyle(canvas).color;
    let disposed = false;
    let rafId = 0;
    let visible = true;

    let pointerX = 0;
    let pointerY = 0;
    let hasPointer = false;
    let sweepRemaining = 0;
    let lx = 0.48;
    let ly = 0.42;
    let lz = 0.77;
    let elapsed = 0;
    let spinAccum = 0;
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
      if (
        disposed ||
        reduced ||
        !visible ||
        document.hidden ||
        !isShellActive()
      ) {
        return;
      }
      const dt = Math.min(DT_MAX, Math.max(0.001, (now - prevTime) * 0.001));
      prevTime = now;
      elapsed += dt;

      let tx: number;
      let ty: number;
      let tz: number;
      let tau = LIGHT_TAU;
      let spinMult = 1;

      if (sweepRemaining > 0) {
        sweepRemaining = Math.max(0, sweepRemaining - dt);
        const rawProgress =
          1 - sweepRemaining / Math.max(0.05, sweepDurationSec);
        const easedSweep = 1 - Math.pow(1 - rawProgress, 3);
        // Eclipse sweep: edge-lit crescent (-1.48 rad) sweeping across to resting angle (+0.52 rad)
        const sweepAz = -1.48 + 2.0 * easedSweep;
        tx = Math.sin(sweepAz);
        ty = 0.42;
        tz = Math.cos(sweepAz) * (0.18 + 0.59 * easedSweep);
        tau = LIGHT_TAU * 0.28;
        spinMult = 1 + (spinSurge - 1) * Math.pow(1 - rawProgress, 2);
      } else if (hasPointer) {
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

      spinAccum += dt * SPIN * spinMult;
      const len = Math.hypot(tx, ty, tz) || 1;
      const alpha = 1 - Math.exp(-dt / tau);
      lx += (tx / len - lx) * alpha;
      ly += (ty / len - ly) * alpha;
      lz += (tz / len - lz) * alpha;

      renderFrame(spinAccum);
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

    const handleLightSweep = () => {
      if (!reduced && !disposed) {
        sweepRemaining = sweepDurationSec;
        wake();
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!isShellActive() || width === 0 || height === 0) return;
      const rect = canvas.getBoundingClientRect();
      const radius = Math.max(
        1,
        Math.min(rect.width, rect.height) * RADIUS_FRAC,
      );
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
      renderFrame(reduced ? 2.4 : spinAccum);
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
      shellHost.addEventListener("burin:light-sweep", handleLightSweep);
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
      shellHost?.removeEventListener("burin:light-sweep", handleLightSweep);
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

function BurinPortraitStage({
  pinkRef,
  stageRef,
  pfpImgRef,
  pfpUrl,
  name,
  showPortrait,
  onPortraitError,
}: {
  pinkRef: React.RefObject<HTMLDivElement | null>;
  stageRef: React.RefObject<HTMLDivElement | null>;
  pfpImgRef: React.RefObject<HTMLImageElement | null>;
  pfpUrl: string | null;
  name: string;
  showPortrait: boolean;
  onPortraitError: () => void;
}) {
  return (
    <div className="burin-press-card relative mx-auto lg:mx-0 aspect-square w-full max-w-[var(--burin-stage-size)]">
      <div
        ref={pinkRef}
        data-burin-circle-pink
        aria-hidden="true"
        className="burin-circle-pink"
      />
      {/* // guess we'll have to cut corners */}
      <div
        ref={stageRef}
        data-burin-circle-stage
        data-grid-avoid
        className="burin-press-black relative z-[1] h-full w-full isolate overflow-hidden rounded-[var(--radius-circle)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[12%] z-0 overflow-hidden rounded-[var(--radius-circle)] bg-[var(--bg-surface)]"
        >
          {showPortrait && pfpUrl && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={pfpImgRef}
                data-burin-pfp-img
                src={pfpUrl}
                alt={`${name} portrait`}
                decoding="async"
                onError={onPortraitError}
                className="h-full w-full object-cover"
                style={{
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
 * Choreographed entrance stagger across NameCard, JobTitlesList, BioCard,
 * and circular BurinPortraitStage, paired with scroll counter-drift,
 * reverse-wipe Bio -> BioSummary swap, and tactile print-press hover shifts.
 */
export function HeroBurinHatch({
  config,
  primaryCta,
  className,
}: HeroBurinHatchProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const leftColRef = useRef<HTMLDivElement>(null);
  const rightColRef = useRef<HTMLDivElement>(null);

  const nameStackRef = useRef<HTMLDivElement>(null);
  const namePinkRef = useRef<HTMLDivElement>(null);
  const nameBlackRef = useRef<HTMLDivElement>(null);

  const jobListRef = useRef<HTMLUListElement>(null);

  const bioStackRef = useRef<HTMLDivElement>(null);
  const bioPinkRef = useRef<HTMLDivElement>(null);
  const bioBlackRef = useRef<HTMLDivElement>(null);

  const circlePinkRef = useRef<HTMLDivElement>(null);
  const circleStageRef = useRef<HTMLDivElement>(null);
  const pfpImgRef = useRef<HTMLImageElement>(null);
  const pfpFailSrcRef = useRef<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const initialCopy = cleanCopy(config.bio);
  const summaryCopy = cleanCopy(config.bioSummary);
  const canSwap = Boolean(
    initialCopy && summaryCopy && initialCopy !== summaryCopy,
  );
  const [showSummary, setShowSummary] = useState(
    !initialCopy && Boolean(summaryCopy),
  );

  const isEnteredRef = useRef(false);
  const isSummaryRef = useRef(showSummary);
  const enterTlRef = useRef<Timeline | null>(null);
  const swapTlRef = useRef<Timeline | null>(null);
  const swapRafRef = useRef<number | null>(null);
  const eclipseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const rootEl = rootRef.current;
    const leftColEl = leftColRef.current;
    const rightColEl = rightColRef.current;
    const namePinkEl = namePinkRef.current;
    const nameBlackEl = nameBlackRef.current;
    const jobListEl = jobListRef.current;
    const bioPinkEl = bioPinkRef.current;
    const bioBlackEl = bioBlackRef.current;
    const circlePinkEl = circlePinkRef.current;
    const circleEl = circleStageRef.current;
    const pfpImgEl = pfpImgRef.current;
    if (!rootEl || !leftColEl || !rightColEl || !circleEl || !circlePinkEl) {
      return;
    }

    const shellHost = rootEl.closest<HTMLElement>("[data-crt-screen-shell]");
    if (!shellHost) {
      return;
    }

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const motion = readBurinMotionConfig();
    const mechanicalEase = cubicBezier(
      motion.easeP1,
      motion.easeP2,
      motion.easeP3,
      motion.easeP4,
    );

    const jobItems = jobListEl
      ? [...jobListEl.querySelectorAll<HTMLElement>("[data-burin-job-item]")]
      : [];
    const allRevealTargets = [
      namePinkEl,
      nameBlackEl,
      ...jobItems,
      bioPinkEl,
      bioBlackEl,
      circlePinkEl,
      circleEl,
      pfpImgEl,
    ];

    const cancelTimelines = () => {
      if (eclipseTimerRef.current !== null) {
        clearTimeout(eclipseTimerRef.current);
        eclipseTimerRef.current = null;
      }
      if (swapRafRef.current !== null) {
        cancelAnimationFrame(swapRafRef.current);
        swapRafRef.current = null;
      }
      enterTlRef.current?.cancel();
      enterTlRef.current = null;
      swapTlRef.current?.cancel();
      swapTlRef.current = null;
    };

    const runLockOnEntrance = (enter: boolean) => {
      if (isEnteredRef.current === enter) {
        return;
      }
      isEnteredRef.current = enter;

      if (eclipseTimerRef.current !== null) {
        clearTimeout(eclipseTimerRef.current);
        eclipseTimerRef.current = null;
      }
      enterTlRef.current?.cancel();
      enterTlRef.current = null;

      if (!enter) {
        if (swapRafRef.current !== null) {
          cancelAnimationFrame(swapRafRef.current);
          swapRafRef.current = null;
        }
        swapTlRef.current?.cancel();
        swapTlRef.current = null;
      }

      if (reduced) {
        setRevealedFlag(allRevealTargets, enter);
        clearInlineTransforms(allRevealTargets);
        return;
      }

      if (enter) {
        setRevealedFlag(allRevealTargets, false);
        const tl = createTimeline({
          defaults: { ease: mechanicalEase },
          onComplete: () => {
            if (!isEnteredRef.current) return;
            setRevealedFlag(allRevealTargets, true);
            clearInlineTransforms(allRevealTargets);
          },
        });

        if (namePinkEl) {
          tl.add(
            namePinkEl,
            {
              scaleX: [0, 1],
              opacity: [0.01, 1],
              duration: motion.enterCardMs,
            },
            0,
          );
        }
        if (nameBlackEl) {
          tl.add(
            nameBlackEl,
            {
              scaleX: [0, 1],
              scaleY: [motion.cardScaleY, 1],
              opacity: [0.01, 1],
              duration: motion.enterCardMs,
            },
            motion.enterLayerDelayMs,
          );
        }

        jobItems.forEach((item, index) => {
          tl.add(
            item,
            {
              translateX: [motion.jobGlideX, 0],
              opacity: [0, 1],
              duration: motion.enterCardMs,
            },
            motion.enterStackStaggerMs + index * motion.enterJobStaggerMs,
          );
        });

        const bioStart = motion.enterStackStaggerMs * 2;
        if (bioPinkEl) {
          tl.add(
            bioPinkEl,
            {
              scaleX: [0, 1],
              opacity: [0.01, 1],
              duration: motion.enterCardMs,
            },
            bioStart,
          );
        }
        if (bioBlackEl) {
          tl.add(
            bioBlackEl,
            {
              scaleX: [0, 1],
              scaleY: [motion.cardScaleY, 1],
              opacity: [0.01, 1],
              duration: motion.enterCardMs,
            },
            bioStart + motion.enterLayerDelayMs,
          );
        }

        // Beat 1: Pink circular offset disc snaps open from tight center
        tl.add(
          circlePinkEl,
          {
            scale: [motion.pinkDiscScale, 1],
            opacity: [0, 1],
            duration: motion.pinkDiscMs,
          },
          0,
        );

        // Beat 2: Iris aperture opens while pfpUrl pulls back into carved focus
        tl.add(
          circleEl,
          {
            clipPath: [motion.circleClipClosed, motion.circleClipOpen],
            opacity: [0, 1],
            duration: motion.irisMs,
          },
          motion.irisDelayMs,
        );
        if (pfpImgEl) {
          tl.add(
            pfpImgEl,
            {
              scale: [motion.pfpEnterScale, 1],
              opacity: [0, motion.pfpOpacity],
              duration: motion.irisMs,
            },
            motion.irisDelayMs,
          );
        }

        enterTlRef.current = tl;
        // Beat 3: Extended eclipse light sweep & meridian spin surge
        eclipseTimerRef.current = window.setTimeout(() => {
          eclipseTimerRef.current = null;
          if (isEnteredRef.current) {
            shellHost.dispatchEvent(new CustomEvent("burin:light-sweep"));
          }
        }, motion.eclipseDelayMs);
      } else {
        setRevealedFlag(allRevealTargets, false);
        const exitTl = createTimeline({
          defaults: { ease: mechanicalEase },
          onComplete: () => {
            if (isEnteredRef.current) return;
            setRevealedFlag(allRevealTargets, false);
            clearInlineTransforms(allRevealTargets);
          },
        });

        if (bioBlackEl) {
          exitTl.add(
            bioBlackEl,
            {
              scaleX: [1, 0],
              opacity: [1, 0.01],
              duration: motion.swapOutMs,
            },
            0,
          );
        }
        if (bioPinkEl) {
          exitTl.add(
            bioPinkEl,
            {
              scaleX: [1, 0],
              opacity: [1, 0.01],
              duration: motion.swapOutMs,
            },
            motion.swapPinkDelayMs,
          );
        }
        if (jobItems.length > 0) {
          exitTl.add(
            jobItems,
            {
              translateX: [0, motion.jobGlideX],
              opacity: [1, 0],
              duration: motion.swapOutMs,
            },
            0,
          );
        }
        if (nameBlackEl) {
          exitTl.add(
            nameBlackEl,
            {
              scaleX: [1, 0],
              opacity: [1, 0.01],
              duration: motion.swapOutMs,
            },
            0,
          );
        }
        if (namePinkEl) {
          exitTl.add(
            namePinkEl,
            {
              scaleX: [1, 0],
              opacity: [1, 0.01],
              duration: motion.swapOutMs,
            },
            motion.swapPinkDelayMs,
          );
        }
        if (pfpImgEl) {
          exitTl.add(
            pfpImgEl,
            {
              scale: [1, motion.pfpEnterScale],
              opacity: [motion.pfpOpacity, 0],
              duration: motion.swapOutMs,
            },
            0,
          );
        }
        exitTl.add(
          circleEl,
          {
            clipPath: [motion.circleClipOpen, motion.circleClipClosed],
            opacity: [1, 0],
            duration: motion.swapOutMs,
          },
          0,
        );
        exitTl.add(
          circlePinkEl,
          {
            scale: [1, motion.pinkDiscScale],
            opacity: [1, 0],
            duration: motion.swapOutMs,
          },
          motion.swapPinkDelayMs,
        );

        enterTlRef.current = exitTl;
      }
    };

    const runBioSwap = (nextSummary: boolean) => {
      if (!canSwap || isSummaryRef.current === nextSummary) {
        return;
      }
      isSummaryRef.current = nextSummary;

      if (swapRafRef.current !== null) {
        cancelAnimationFrame(swapRafRef.current);
        swapRafRef.current = null;
      }
      swapTlRef.current?.cancel();
      swapTlRef.current = null;

      if (reduced || !isEnteredRef.current) {
        setShowSummary(nextSummary);
        return;
      }

      if (!bioPinkEl || !bioBlackEl) {
        setShowSummary(nextSummary);
        return;
      }

      const nameStackEl = nameStackRef.current;
      const recoilTargets = [nameStackEl, jobListEl].filter(
        (el): el is HTMLDivElement | HTMLUListElement => Boolean(el),
      );

      setRevealedFlag([bioBlackEl, bioPinkEl], false);
      shellHost.dispatchEvent(new CustomEvent("burin:light-sweep"));

      const outTl = createTimeline({
        defaults: { ease: mechanicalEase },
        onComplete: () => {
          clearInlineTransforms(recoilTargets);
          if (isSummaryRef.current !== nextSummary) {
            return;
          }
          setShowSummary(nextSummary);
          swapRafRef.current = requestAnimationFrame(() => {
            swapRafRef.current = null;
            if (isSummaryRef.current !== nextSummary || !isEnteredRef.current) {
              return;
            }
            const inTl = createTimeline({
              defaults: { ease: mechanicalEase },
              onComplete: () => {
                if (isSummaryRef.current !== nextSummary) return;
                setRevealedFlag([bioPinkEl, bioBlackEl], true);
                clearInlineTransforms([bioPinkEl, bioBlackEl]);
              },
            });
            inTl
              .add(
                bioPinkEl,
                {
                  scaleX: [0, 1],
                  opacity: [0.01, 1],
                  duration: motion.swapInMs,
                },
                0,
              )
              .add(
                bioBlackEl,
                {
                  scaleX: [0, 1],
                  scaleY: [motion.cardScaleY, 1],
                  opacity: [0.01, 1],
                  duration: motion.swapInMs,
                },
                motion.enterLayerDelayMs,
              );
            swapTlRef.current = inTl;
          });
        },
      });

      outTl
        .add(
          bioBlackEl,
          {
            scaleX: [1, 0],
            opacity: [1, 0.01],
            duration: motion.swapOutMs,
          },
          0,
        )
        .add(
          bioPinkEl,
          {
            scaleX: [1, 0],
            opacity: [1, 0.01],
            duration: motion.swapOutMs,
          },
          motion.swapPinkDelayMs,
        );

      if (recoilTargets.length > 0) {
        outTl.add(
          recoilTargets,
          {
            translateX: [0, motion.recoilX, 0],
            duration: motion.recoilMs,
          },
          0,
        );
      }

      swapTlRef.current = outTl;
    };

    const syncStateFromShell = () => {
      const isActive = shellHost.dataset.active === "true";
      const isExiting = shellHost.dataset.exiting === "true";
      const wantSummary = shellHost.dataset.bioSwapped === "true";
      const wantVisible = isActive && !isExiting;

      if (!wantVisible && canSwap && isSummaryRef.current !== wantSummary) {
        isSummaryRef.current = wantSummary;
        setShowSummary(wantSummary);
      }

      runLockOnEntrance(wantVisible);

      if (wantVisible) {
        runBioSwap(wantSummary);
      }
    };

    const onScrollDepth = (event: Event) => {
      if (reduced) {
        leftColEl.style.transform = "";
        rightColEl.style.transform = "";
        return;
      }
      const detail = (event as CustomEvent<{ depth: number; active: boolean }>)
        .detail;
      if (!detail || !detail.active) {
        leftColEl.style.transform = "";
        rightColEl.style.transform = "";
        return;
      }
      const offset = detail.depth * motion.driftPx;
      leftColEl.style.transform = `translate3d(0, ${(-offset).toFixed(2)}px, 0)`;
      rightColEl.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0)`;
    };

    const observer = new MutationObserver(syncStateFromShell);
    observer.observe(shellHost, {
      attributes: true,
      attributeFilter: ["data-active", "data-bio-swapped", "data-exiting"],
    });
    shellHost.addEventListener("burin:scroll-depth", onScrollDepth);
    syncStateFromShell();

    return () => {
      observer.disconnect();
      shellHost.removeEventListener("burin:scroll-depth", onScrollDepth);
      cancelTimelines();
    };
  }, [canSwap]);

  const activeCopy = showSummary ? summaryCopy : initialCopy;
  const showPortrait = Boolean(config.pfpUrl && failedSrc !== config.pfpUrl);

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative flex h-full w-full items-center px-[var(--stage-inset)] py-[var(--stage-inset)]",
        className,
      )}
    >
      <div className="grid w-full grid-cols-1 items-center gap-[var(--burin-split-gap)] lg:grid-cols-[1.15fr_0.85fr]">
        <div
          ref={leftColRef}
          className="flex flex-col items-start gap-[var(--burin-stack-gap)]"
        >
          <div
            ref={nameStackRef}
            data-burin-name-card
            data-grid-avoid
            className="hero-card-stack burin-press-card"
          >
            <div
              ref={namePinkRef}
              data-burin-pink
              aria-hidden="true"
              className="hero-card-pink"
            />
            <div
              ref={nameBlackRef}
              data-burin-black
              className="hero-card-black burin-card-black burin-press-black"
            >
              <h1 className="font-pixel text-[length:var(--burin-name-size)] font-medium leading-[1.02] tracking-[-0.025em] text-[var(--ink-primary)]">
                {config.name}
              </h1>
            </div>
          </div>

          {config.jobTitles.length > 0 && (
            <ul
              ref={jobListRef}
              data-burin-job-list
              data-grid-avoid
              aria-label="Roles"
              className="flex flex-wrap items-center gap-3"
            >
              {config.jobTitles.map((title, index) => (
                <li
                  key={title}
                  data-burin-job-item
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
          )}

          {activeCopy && (
            <div
              ref={bioStackRef}
              data-burin-bio-card
              data-bio-mode={showSummary ? "summary" : "bio"}
              data-grid-avoid
              className="hero-card-stack burin-press-card w-full"
            >
              <div
                ref={bioPinkRef}
                data-burin-pink
                aria-hidden="true"
                className="hero-card-pink"
              />
              <div
                ref={bioBlackRef}
                data-burin-black
                className="hero-card-black burin-card-black burin-press-black"
              >
                <p className="text-[length:var(--burin-bio-size)] font-normal leading-[1.4] lg:leading-[1.48] text-[var(--ink-secondary)]">
                  {activeCopy}
                </p>
              </div>
            </div>
          )}

          {primaryCta && (
            <a
              href={primaryCta.href}
              className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--ink-primary)]"
            >
              {primaryCta.label}
            </a>
          )}
        </div>

        <div
          ref={rightColRef}
          className="flex w-full items-center justify-center lg:justify-end"
        >
          <BurinPortraitStage
            pinkRef={circlePinkRef}
            stageRef={circleStageRef}
            pfpImgRef={pfpImgRef}
            pfpUrl={config.pfpUrl}
            name={config.name}
            showPortrait={showPortrait}
            onPortraitError={() => {
              pfpFailSrcRef.current = config.pfpUrl;
              setFailedSrc(config.pfpUrl);
            }}
          />
        </div>
      </div>
    </div>
  );
}

export default HeroBurinHatch;
