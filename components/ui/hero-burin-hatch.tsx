"use client";

import { useEffect, useRef, useState } from "react";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { PublicSiteConfig } from "@/lib/about-core";
import { cn } from "@/lib/utils";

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
    pfpOpacity: readCssFloat(styles, "--burin-pfp-opacity", 0.96),
    crtPixelGrid: Math.max(
      48,
      Math.round(readCssFloat(styles, "--crt-pfp-pixel-grid", 88)),
    ),
    crtScanlinePitch: Math.max(
      1,
      readCssFloat(styles, "--crt-pfp-scanline-pitch", 1.5),
    ),
    crtSettleMs: readCssFloat(styles, "--crt-pfp-settle-ms", 220),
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

function cleanCopy(text: string): string {
  return text.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
}

const ASCII_GRID_COLS = 28;
const ASCII_GRID_ROWS = 28;
const ASCII_LIGHT_GLYPHS = [".", ":", "~"];
const ASCII_MID_GLYPHS = ["+", "=", "%"];
const ASCII_DENSE_GLYPHS = ["#", "@"];
const ASCII_FIRST_MIN_MS = 600;
const ASCII_FIRST_JITTER_MS = 600;
const ASCII_EVENT_MIN_MS = 3000;
const ASCII_EVENT_JITTER_MS = 1200;
const ASCII_MIN_CLEAR_GAP_MS = 450;
const ASCII_PAIR_STAGGER_MS = 90;
const ASCII_STEP_INTERVAL_MS = 84; // ~12 fps hold mutation (no harsh strobing)
const ASCII_MAX_BLOBS = 2;
const ASCII_TRAIL_MAX = 18;
const ASCII_TRAIL_STEP_PX = 12;
const ASCII_TRAIL_OPEN_MS = 100;
const ASCII_TRAIL_DISSOLVE_MS = 640;

type AsciiBlob = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  phase1: number;
  phase2: number;
  spawnMs: number;
  spreadMs: number;
  holdMs: number;
  dissolveMs: number;
  seed: number;
  allowFace?: boolean;
};

// Visible anchors across scarf/hair/shoulder zones well inside the circular lens
const ASCII_ANCHORS: ReadonlyArray<{ cx: number; cy: number }> = [
  { cx: 6.4, cy: 17.5 },
  { cx: 21.2, cy: 18.0 },
  { cx: 8.6, cy: 22.0 },
  { cx: 19.6, cy: 21.8 },
  { cx: 8.0, cy: 7.4 },
  { cx: 20.6, cy: 7.6 },
];

function createAsciiBlob(
  anchor: { cx: number; cy: number },
  isLarge: boolean,
  nowMs: number,
  seed: number,
): AsciiBlob {
  const spreadMs = 300 + Math.random() * 150;
  const dissolveMs = 400 + Math.random() * 200;
  const totalTargetMs = 1600 + Math.random() * 900;
  const holdMs = Math.max(
    800,
    Math.min(1450, totalTargetMs - spreadMs - dissolveMs),
  );
  return {
    cx: anchor.cx + (Math.random() - 0.5) * 0.9,
    cy: anchor.cy + (Math.random() - 0.5) * 0.9,
    // Small ~40-50px wide, larger ~66-82px wide on the ~317px desktop lens (28 cols)
    rx: isLarge ? 2.9 + Math.random() * 0.7 : 1.8 + Math.random() * 0.4,
    ry: isLarge ? 2.2 + Math.random() * 0.6 : 1.4 + Math.random() * 0.3,
    phase1: Math.random() * Math.PI * 2,
    phase2: Math.random() * Math.PI * 2,
    spawnMs: nowMs,
    spreadMs,
    holdMs,
    dissolveMs,
    seed,
  };
}

function hashCell(col: number, row: number, tick: number, seed: number): number {
  let n = col * 374761393 + row * 668265263 + tick * 2147483647 + seed * 1274126177;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function isProtectedFaceCell(col: number, row: number): boolean {
  const nx = (col + 0.5) / ASCII_GRID_COLS;
  const ny = (row + 0.5) / ASCII_GRID_ROWS;
  return nx >= 0.3 && nx <= 0.7 && ny >= 0.27 && ny <= 0.59;
}

/**
 * Retro CRT pixel lens rendering the live full-RGB portrait through a sharp
 * barrel-distorted low-res mosaic buffer (`imageSmoothingEnabled = false`),
 * 2x-denser curved scanlines, RGB phosphor aperture grille, glass curvature
 * sheen/vignette with rim chromatic split, compositor-only refresh sweep, and
 * organic ASCII signal-fault blobs (max 2: 1 small + 1 larger, ~3/min, 3-6s).
 * Pauses completely offscreen / off `#bio` and under `prefers-reduced-motion: reduce`.
 */
function CrtPixelPortraitLens({
  pfpImgRef,
  pfpUrl,
  name,
  showPortrait,
  onPortraitError,
}: {
  pfpImgRef: React.RefObject<HTMLDivElement | null>;
  pfpUrl: string | null;
  name: string;
  showPortrait: boolean;
  onPortraitError: () => void;
}) {
  const lensRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scanlineCanvasRef = useRef<HTMLCanvasElement>(null);
  const asciiCanvasRef = useRef<HTMLCanvasElement>(null);
  const [fallbackVisible, setFallbackVisible] = useState(false);

  // Lifecycle: active flag, settle flicker, and organic ASCII corruption blob scheduler
  useEffect(() => {
    const lensEl = lensRef.current;
    const asciiCanvas = asciiCanvasRef.current;
    const asciiCtx = asciiCanvas?.getContext("2d") ?? null;
    if (!lensEl) return;

    const shellHost = lensEl.closest<HTMLElement>("[data-crt-screen-shell]");
    const isShellActive = () =>
      !shellHost || shellHost.dataset.active === "true";
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const { crtSettleMs } = readBurinMotionConfig();

    const readAsciiColors = () => {
      const s = getComputedStyle(document.documentElement);
      return {
        bg: s.getPropertyValue("--crt-pfp-ascii-bg").trim(),
        glyph: s.getPropertyValue("--crt-pfp-ascii-glyph").trim(),
        hot: s.getPropertyValue("--crt-pfp-ascii-hot").trim(),
        chromaR: s.getPropertyValue("--crt-pfp-ascii-chroma-r").trim(),
        chromaC: s.getPropertyValue("--crt-pfp-ascii-chroma-c").trim(),
      };
    };

    let colors = readAsciiColors();
    let visible = true;
    let disposed = false;
    let settleTimer = 0;
    let scheduleTimer = 0;
    let stepTimer = 0;
    let tickCount = 0;
    let seedCounter = 1;
    let activeBlobs: AsciiBlob[] = [];
    let trailDabs: AsciiBlob[] = [];
    let lastTrailPos: { x: number; y: number } | null = null;
    let isActive = false;

    const stageHost = lensEl.closest<HTMLElement>("[data-burin-circle-stage]");

    const clearAsciiCanvas = () => {
      if (!asciiCanvas || !asciiCtx) return;
      asciiCtx.clearRect(0, 0, asciiCanvas.width, asciiCanvas.height);
    };

    const stopCorruption = () => {
      if (scheduleTimer) {
        window.clearTimeout(scheduleTimer);
        scheduleTimer = 0;
      }
      if (stepTimer) {
        window.clearTimeout(stepTimer);
        stepTimer = 0;
      }
      activeBlobs = [];
      trailDabs = [];
      lastTrailPos = null;
      lensEl.dataset.crtBlobCount = "0";
      lensEl.dataset.crtTrailCount = "0";
      clearAsciiCanvas();
    };

    const drawClusterList = (
      list: AsciiBlob[],
      nowMs: number,
      cellW: number,
      cellH: number,
      ctx: CanvasRenderingContext2D,
    ): AsciiBlob[] => {
      const surviving: AsciiBlob[] = [];
      for (const blob of list) {
        const age = nowMs - blob.spawnMs;
        const total = blob.spreadMs + blob.holdMs + blob.dissolveMs;
        if (age < 0) {
          // Staggered second blob hasn't started spreading yet — keep it queued!
          surviving.push(blob);
          continue;
        }
        if (age >= total) continue;
        surviving.push(blob);

        let envelope = 1;
        let jitterAmp = 0.6;
        if (blob.allowFace) {
          // Trail dab: crisp full-density open under cursor, then fast eroding wake
          if (age <= blob.holdMs) {
            envelope = 1;
            jitterAmp = 1.1;
          } else {
            const t = (age - blob.holdMs) / Math.max(1, blob.dissolveMs);
            envelope = Math.max(0, 1 - Math.pow(t, 1.15));
            jitterAmp = 1.4 * envelope;
          }
        } else if (age < blob.spreadMs) {
          const t = age / blob.spreadMs;
          envelope = 1 - Math.pow(1 - t, 2);
          jitterAmp = 1.6 * (1 - t * 0.4);
        } else if (age > blob.spreadMs + blob.holdMs) {
          const t = (age - blob.spreadMs - blob.holdMs) / blob.dissolveMs;
          envelope = Math.max(0, 1 - Math.pow(t, 1.4));
          jitterAmp = 1.2 * envelope;
        }

        if (envelope <= 0.04) continue;
        const maxRow = Math.min(
          ASCII_GRID_ROWS - 1,
          Math.ceil(blob.cy + blob.ry * 1.4),
        );
        const minRow = Math.max(0, Math.floor(blob.cy - blob.ry * 1.4));
        const maxCol = Math.min(
          ASCII_GRID_COLS - 1,
          Math.ceil(blob.cx + blob.rx * 1.4),
        );
        const minCol = Math.max(0, Math.floor(blob.cx - blob.rx * 1.4));

        for (let row = minRow; row <= maxRow; row++) {
          const rowJitter =
            (hashCell(row, 0, tickCount, blob.seed) - 0.5) * 2 * jitterAmp;
          for (let col = minCol; col <= maxCol; col++) {
            if (!blob.allowFace && isProtectedFaceCell(col, row)) continue;

            // Keep inside circular CRT glass lens
            const nx = ((col + 0.5) / ASCII_GRID_COLS) * 2 - 1;
            const ny = ((row + 0.5) / ASCII_GRID_ROWS) * 2 - 1;
            if (nx * nx + ny * ny > 0.94) continue;

            const dx = (col - blob.cx) / blob.rx;
            const dy = (row - blob.cy) / blob.ry;
            const theta = Math.atan2(dy, dx);
            const organicRim =
              0.78 +
              0.22 * Math.sin(3 * theta + blob.phase1) +
              0.14 * Math.cos(5 * theta + blob.phase2);
            const dist = Math.hypot(dx, dy) / (organicRim * envelope);
            if (dist > 1) continue;

            const rVal = hashCell(col, row, tickCount, blob.seed);
            const density = (1 - dist) * (blob.allowFace ? Math.min(1, envelope * 1.15) : 1);
            let glyph: string;
            let isHot = false;
            if (density < 0.34) {
              glyph = ASCII_LIGHT_GLYPHS[Math.floor(rVal * ASCII_LIGHT_GLYPHS.length)];
            } else if (density < 0.68) {
              glyph = ASCII_MID_GLYPHS[Math.floor(rVal * ASCII_MID_GLYPHS.length)];
            } else {
              glyph = ASCII_DENSE_GLYPHS[Math.floor(rVal * ASCII_DENSE_GLYPHS.length)];
              isHot = rVal > 0.58;
            }

            const px = col * cellW + cellW * 0.5 + rowJitter;
            const py = row * cellH + cellH * 0.5;
            const cellAlpha = Math.min(1, density * 1.45) * envelope;

            ctx.globalAlpha = Math.min(0.88, cellAlpha * 0.8);
            ctx.fillStyle = colors.bg;
            ctx.fillRect(col * cellW + rowJitter, row * cellH, cellW + 0.5, cellH + 0.5);

            // Subtle red/cyan chroma edge split on outer fringe pixels
            if (density < 0.52) {
              ctx.globalAlpha = cellAlpha * 0.72;
              ctx.fillStyle = colors.chromaR;
              ctx.fillText(glyph, px - 1.5, py);
              ctx.fillStyle = colors.chromaC;
              ctx.fillText(glyph, px + 1.5, py);
            }

            ctx.globalAlpha = cellAlpha;
            ctx.fillStyle = isHot ? colors.hot : colors.glyph;
            ctx.fillText(glyph, px, py);
          }
        }
      }
      return surviving;
    };

    const renderBlobs = (nowMs: number) => {
      if (!asciiCanvas || !asciiCtx) return;
      const cssW = asciiCanvas.clientWidth;
      const cssH = asciiCanvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(cssW * dpr);
      const ph = Math.round(cssH * dpr);
      if (asciiCanvas.width !== pw || asciiCanvas.height !== ph) {
        asciiCanvas.width = pw;
        asciiCanvas.height = ph;
      }
      asciiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      asciiCtx.clearRect(0, 0, cssW, cssH);

      const cellW = cssW / ASCII_GRID_COLS;
      const cellH = cssH / ASCII_GRID_ROWS;
      const fontPx = Math.max(8, Math.round(cellH * 0.94));
      asciiCtx.font = `700 ${fontPx}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      asciiCtx.textAlign = "center";
      asciiCtx.textBaseline = "middle";

      activeBlobs = drawClusterList(activeBlobs, nowMs, cellW, cellH, asciiCtx);
      trailDabs = drawClusterList(trailDabs, nowMs, cellW, cellH, asciiCtx);

      asciiCtx.globalAlpha = 1;
      lensEl.dataset.crtBlobCount = String(activeBlobs.length);
      lensEl.dataset.crtTrailCount = String(trailDabs.length);
    };

    const runStepLoop = () => {
      stepTimer = 0;
      if (
        disposed ||
        !isActive ||
        (activeBlobs.length === 0 && trailDabs.length === 0)
      ) {
        if (activeBlobs.length === 0 && trailDabs.length === 0) {
          clearAsciiCanvas();
        }
        return;
      }
      tickCount++;
      renderBlobs(performance.now());
      if (activeBlobs.length > 0 || trailDabs.length > 0) {
        stepTimer = window.setTimeout(runStepLoop, ASCII_STEP_INTERVAL_MS);
      } else {
        clearAsciiCanvas();
      }
    };

    const ensureStepLoop = () => {
      if (!stepTimer && !disposed && isActive) {
        stepTimer = window.setTimeout(runStepLoop, ASCII_STEP_INTERVAL_MS);
      }
    };

    const spawnTrailDab = (localX: number, localY: number, rectW: number, rectH: number, nowMs: number) => {
      const nx = (localX / rectW) * 2 - 1;
      const ny = (localY / rectH) * 2 - 1;
      if (nx * nx + ny * ny > 0.96) return;

      const cx = (localX / rectW) * ASCII_GRID_COLS - 0.5;
      const cy = (localY / rectH) * ASCII_GRID_ROWS - 0.5;
      trailDabs.push({
        cx,
        cy,
        rx: 1.15 + Math.random() * 0.4,
        ry: 1.0 + Math.random() * 0.35,
        phase1: Math.random() * Math.PI * 2,
        phase2: Math.random() * Math.PI * 2,
        spawnMs: nowMs,
        spreadMs: 0,
        holdMs: ASCII_TRAIL_OPEN_MS,
        dissolveMs: ASCII_TRAIL_DISSOLVE_MS,
        seed: seedCounter++,
        allowFace: true,
      });
      if (trailDabs.length > ASCII_TRAIL_MAX) {
        trailDabs.splice(0, trailDabs.length - ASCII_TRAIL_MAX);
      }
    };

    const handlePointerEvent = (event: PointerEvent) => {
      if (!isActive || reduced || event.pointerType !== "mouse" || !event.isPrimary) {
        return;
      }
      if (!stageHost) return;
      const rect = stageHost.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const nowMs = performance.now();

      if (event.type === "pointerenter" || !lastTrailPos) {
        colors = readAsciiColors();
        spawnTrailDab(x, y, rect.width, rect.height, nowMs);
        lastTrailPos = { x, y };
      } else {
        const dx = x - lastTrailPos.x;
        const dy = y - lastTrailPos.y;
        const dist = Math.hypot(dx, dy);
        if (dist < ASCII_TRAIL_STEP_PX) return;

        colors = readAsciiColors();
        const steps = Math.min(8, Math.floor(dist / ASCII_TRAIL_STEP_PX));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          spawnTrailDab(
            lastTrailPos.x + dx * t,
            lastTrailPos.y + dy * t,
            rect.width,
            rect.height,
            nowMs,
          );
        }
        lastTrailPos = { x, y };
      }

      lensEl.dataset.crtTrailCount = String(trailDabs.length);
      renderBlobs(nowMs);
      ensureStepLoop();
    };

    const handlePointerLeave = () => {
      lastTrailPos = null;
    };

    const spawnBurst = () => {
      if (disposed || !isActive) return;
      colors = readAsciiColors();
      const nowMs = performance.now();
      const availableSlots = ASCII_MAX_BLOBS - activeBlobs.length;
      let maxBurstSpanMs = 0;
      if (availableSlots > 0) {
        const shuffled = [...ASCII_ANCHORS].sort(() => Math.random() - 0.5);
        const firstAnchor = shuffled[0];
        const secondAnchor = shuffled.find(
          (a) => Math.hypot(a.cx - firstAnchor.cx, a.cy - firstAnchor.cy) > 10,
        );
        if (availableSlots >= 2 && secondAnchor) {
          // Strict pair: 1 small + 1 noticeably larger blob
          const small = createAsciiBlob(firstAnchor, false, nowMs, seedCounter++);
          const large = createAsciiBlob(
            secondAnchor,
            true,
            nowMs + ASCII_PAIR_STAGGER_MS,
            seedCounter++,
          );
          activeBlobs.push(small, large);
          maxBurstSpanMs = Math.max(
            small.spreadMs + small.holdMs + small.dissolveMs,
            ASCII_PAIR_STAGGER_MS + large.spreadMs + large.holdMs + large.dissolveMs,
          );
        } else {
          const single = createAsciiBlob(firstAnchor, true, nowMs, seedCounter++);
          activeBlobs.push(single);
          maxBurstSpanMs = single.spreadMs + single.holdMs + single.dissolveMs;
        }
        lensEl.dataset.crtBlobCount = String(activeBlobs.length);
        renderBlobs(nowMs);
        ensureStepLoop();
      }
      scheduleNextBurst(false, maxBurstSpanMs);
    };

    const scheduleNextBurst = (isInitial: boolean, minSpanMs = 0) => {
      if (scheduleTimer) window.clearTimeout(scheduleTimer);
      if (disposed || !isActive) return;
      const baseDelay = isInitial
        ? ASCII_FIRST_MIN_MS + Math.random() * ASCII_FIRST_JITTER_MS
        : ASCII_EVENT_MIN_MS + Math.random() * ASCII_EVENT_JITTER_MS;
      const delayMs = isInitial
        ? baseDelay
        : Math.max(baseDelay, minSpanMs + ASCII_MIN_CLEAR_GAP_MS);
      scheduleTimer = window.setTimeout(() => {
        scheduleTimer = 0;
        spawnBurst();
      }, delayMs);
    };

    const syncActive = () => {
      const nextActive =
        !reduced && visible && !document.hidden && isShellActive();
      if (nextActive === isActive) return;
      isActive = nextActive;
      lensEl.dataset.crtActive = nextActive ? "true" : "false";
      if (nextActive) {
        scheduleNextBurst(true);
      } else {
        stopCorruption();
      }
    };

    const handleSettle = () => {
      if (reduced || !isShellActive()) return;
      if (settleTimer) window.clearTimeout(settleTimer);
      lensEl.dataset.crtSettle = "false";
      void lensEl.offsetWidth;
      lensEl.dataset.crtSettle = "true";
      settleTimer = window.setTimeout(() => {
        settleTimer = 0;
        lensEl.dataset.crtSettle = "false";
      }, crtSettleMs + 40);
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      syncActive();
    });
    io.observe(lensEl);

    const shellObserver = shellHost
      ? new MutationObserver(syncActive)
      : null;
    if (shellHost && shellObserver) {
      shellObserver.observe(shellHost, {
        attributes: true,
        attributeFilter: ["data-active"],
      });
      shellHost.addEventListener("burin:light-sweep", handleSettle);
    }

    if (stageHost && !reduced) {
      stageHost.addEventListener("pointerenter", handlePointerEvent);
      stageHost.addEventListener("pointermove", handlePointerEvent);
      stageHost.addEventListener("pointerleave", handlePointerLeave);
    }

    document.addEventListener("visibilitychange", syncActive);
    syncActive();

    return () => {
      disposed = true;
      if (settleTimer) window.clearTimeout(settleTimer);
      stopCorruption();
      io.disconnect();
      shellObserver?.disconnect();
      shellHost?.removeEventListener("burin:light-sweep", handleSettle);
      if (stageHost && !reduced) {
        stageHost.removeEventListener("pointerenter", handlePointerEvent);
        stageHost.removeEventListener("pointermove", handlePointerEvent);
        stageHost.removeEventListener("pointerleave", handlePointerLeave);
      }
      document.removeEventListener("visibilitychange", syncActive);
    };
  }, []);

  // Dense flat horizontal scanlines drawn once on resize (works identically under reduced motion)
  useEffect(() => {
    const scanCanvas = scanlineCanvasRef.current;
    const ctx = scanCanvas?.getContext("2d");
    if (!scanCanvas || !ctx) return;

    const drawFlatScanlines = () => {
      const cssW = scanCanvas.clientWidth;
      const cssH = scanCanvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;

      const styles = getComputedStyle(document.documentElement);
      const { crtScanlinePitch } = readBurinMotionConfig();
      const scanColor = styles.getPropertyValue("--crt-pfp-scanline").trim();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(cssW * dpr);
      const ph = Math.round(cssH * dpr);
      if (scanCanvas.width !== pw || scanCanvas.height !== ph) {
        scanCanvas.width = pw;
        scanCanvas.height = ph;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      ctx.strokeStyle = scanColor;
      ctx.lineWidth = Math.max(0.65, crtScanlinePitch * 0.45);

      const pitch = Math.max(1.25, crtScanlinePitch);
      for (let y = pitch * 0.5; y < cssH; y += pitch) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(cssW, y);
        ctx.stroke();
      }
    };

    const ro = new ResizeObserver(drawFlatScanlines);
    ro.observe(scanCanvas);
    drawFlatScanlines();
    return () => ro.disconnect();
  }, []);

  // Flat full-RGB 88x88 pixel mosaic portrait (`imageSmoothingEnabled = false`)
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !showPortrait || !pfpUrl) return;

    let disposed = false;
    let objectUrl: string | null = null;
    let sourceImg: HTMLImageElement | null = null;
    const { crtPixelGrid } = readBurinMotionConfig();

    const offscreen = document.createElement("canvas");
    offscreen.width = crtPixelGrid;
    offscreen.height = crtPixelGrid;
    const offCtx = offscreen.getContext("2d");
    if (!offCtx) return;

    const drawPixelated = () => {
      if (disposed || !sourceImg) return;
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(cssW * dpr);
      const ph = Math.round(cssH * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }

      const nw = sourceImg.naturalWidth;
      const nh = sourceImg.naturalHeight;
      if (nw <= 0 || nh <= 0) return;

      const side = Math.min(nw, nh);
      const sx = (nw - side) * 0.5;
      const sy = (nh - side) * 0.5;

      offCtx.clearRect(0, 0, crtPixelGrid, crtPixelGrid);
      offCtx.imageSmoothingEnabled = true;
      offCtx.imageSmoothingQuality = "high";
      offCtx.drawImage(
        sourceImg,
        sx,
        sy,
        side,
        side,
        0,
        0,
        crtPixelGrid,
        crtPixelGrid,
      );

      ctx.clearRect(0, 0, pw, ph);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(offscreen, 0, 0, pw, ph);
    };

    const loadPortrait = async () => {
      try {
        const img = new Image();
        img.crossOrigin = "anonymous";
        const resp = await fetch(pfpUrl);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        if (disposed) return;
        objectUrl = URL.createObjectURL(blob);
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("Portrait decode failed"));
          img.src = objectUrl ?? "";
        });
        if (disposed) return;
        sourceImg = img;
        setFallbackVisible(false);
        drawPixelated();
      } catch {
        if (!disposed) setFallbackVisible(true);
      }
    };

    const ro = new ResizeObserver(() => {
      if (sourceImg) drawPixelated();
    });
    ro.observe(canvas);
    void loadPortrait();

    return () => {
      disposed = true;
      ro.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [pfpUrl, showPortrait]);

  return (
    <div
      ref={lensRef}
      data-crt-pfp-lens
      data-crt-active="false"
      data-crt-settle="false"
      data-crt-blob-count="0"
      data-crt-trail-count="0"
      className="crt-pfp-lens relative h-full w-full"
    >
      <div
        ref={pfpImgRef}
        data-burin-pfp-img
        className="absolute inset-0 z-0 h-full w-full overflow-hidden rounded-[var(--radius-circle)]"
        style={{
          maskImage: "var(--burin-pfp-mask)",
          WebkitMaskImage: "var(--burin-pfp-mask)",
        }}
      >
        {showPortrait && pfpUrl && (
          <>
            <canvas
              ref={canvasRef}
              data-crt-pfp-canvas
              role="img"
              aria-label={`${name} pixelated CRT portrait`}
              className={cn(
                "crt-pfp-canvas",
                fallbackVisible && "opacity-0",
              )}
              style={{ filter: "var(--burin-pfp-filter)" }}
            />
            {fallbackVisible && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={pfpUrl}
                alt={`${name} portrait`}
                decoding="async"
                onError={onPortraitError}
                className="absolute inset-0 h-full w-full object-cover"
                style={{ filter: "var(--burin-pfp-filter)" }}
              />
            )}
          </>
        )}
      </div>
      <canvas
        ref={scanlineCanvasRef}
        aria-hidden="true"
        data-crt-scanlines
        className="crt-pfp-scanlines absolute inset-0 z-10 rounded-[var(--radius-circle)]"
      />
      <div
        aria-hidden="true"
        data-crt-grille
        className="crt-pfp-grille absolute inset-0 z-20 rounded-[var(--radius-circle)]"
      />
      <div
        aria-hidden="true"
        data-crt-sweep
        className="crt-pfp-sweep z-30"
      />
      <div
        aria-hidden="true"
        className="crt-pfp-sheen absolute inset-0 z-40 rounded-[var(--radius-circle)]"
      />
      <div
        aria-hidden="true"
        className="crt-pfp-vignette absolute inset-0 z-50"
      />
      <canvas
        ref={asciiCanvasRef}
        aria-hidden="true"
        data-crt-ascii-canvas
        className="crt-pfp-ascii absolute inset-0 z-[55] rounded-[var(--radius-circle)]"
      />
    </div>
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
  pfpImgRef: React.RefObject<HTMLDivElement | null>;
  pfpUrl: string | null;
  name: string;
  showPortrait: boolean;
  onPortraitError: () => void;
}) {
  return (
    <div className="burin-press-card relative mx-auto lg:mx-0 aspect-square w-full max-w-[var(--burin-sphere-size)] shadow-none">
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
        className="burin-press-black relative z-[1] h-full w-full isolate overflow-hidden rounded-[var(--radius-circle)] bg-[var(--bg-surface)] shadow-none"
      >
        <CrtPixelPortraitLens
          pfpImgRef={pfpImgRef}
          pfpUrl={pfpUrl}
          name={name}
          showPortrait={showPortrait}
          onPortraitError={onPortraitError}
        />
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
  const pfpImgRef = useRef<HTMLDivElement>(null);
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
      <div className="grid w-full grid-cols-1 items-center gap-[var(--burin-split-gap)] lg:grid-cols-[1.08fr_0.92fr]">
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
          className="flex w-full items-center justify-center lg:pr-[var(--burin-dock-gutter)]"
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
