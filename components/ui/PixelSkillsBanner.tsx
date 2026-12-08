"use client";

import { useEffect, useRef, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import "./PixelSkillsBanner.css";

// 5-row geometric bitmap font for crisp 2x3 (desktop) and 1x2 (mobile) marquee
const BITMAP_FONT_5: Record<string, readonly string[]> = {
  S: ["111", "100", "111", "001", "111"],
  K: ["101", "110", "100", "110", "101"],
  I: ["1", "1", "1", "1", "1"],
  L: ["10", "10", "10", "10", "11"],
};

// Crisp 1-cell cutout highlights at open top-notch pockets (character index, gx, gy)
const WORD_CUTOUT_PIPS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 1, 0], // K top V-notch
  [3, 1, 0], // First L upper-right frame
  [4, 1, 0], // Second L upper-right frame
];

const GLYPH_H = 5;
const GLYPH_GAP = 1;
const WORD = "SKILLS";

// Palette indices stored in Uint8Array cell buffers (no raw color literals in TSX)
const IDX_EMPTY = 255;
const IDX_PERIWINKLE = 0;
const IDX_LAVENDER = 1;
const IDX_PINK = 2;
const IDX_PEACH = 3;
const IDX_GOLD = 4;
const IDX_CUTOUT = 5;
const IDX_SEAM = 6;

const KIND_EMPTY = 0;
const KIND_MOSAIC = 1;
const KIND_TEXT_SHADOW = 2;
const KIND_TEXT_CUTOUT = 3;
const KIND_TEXT_BODY = 4;

interface BannerTokens {
  colors: [string, string, string, string, string, string, string];
  cellPitch: number;
  gapPx: number;
  hoverRadius: number;
  shimmerSpeed: number;
  rippleMs: number;
  rainDurationMs: number;
  rainStaggerMs: number;
  rainDropPx: number;
  dripCount: number;
  dripSpeed: number;
  marqueeSpeed: number;
  marqueeGapCols: number;
}

type RainPhase = "idle" | "raining" | "settled";

interface DripParticle {
  active: boolean;
  kind: 0 | 1;
  col: number;
  startY: number;
  y: number;
  vy: number;
  accel: number;
  maxY: number;
  colorIdx: number;
  alpha: number;
  waitMs: number;
}

/** Reads a numeric CSS custom property value with a finite fallback. */
export function readCssFloat(
  styles: CSSStyleDeclaration,
  token: string,
  fallback: number,
): number {
  const parsed = Number.parseFloat(styles.getPropertyValue(token).trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Reads a CSS time custom property (`ms`, `s`, or unitless ms) into milliseconds. */
export function readCssDurationMs(
  styles: CSSStyleDeclaration,
  token: string,
  fallbackMs: number,
): number {
  const raw = styles.getPropertyValue(token).trim().toLowerCase();
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) return fallbackMs;
  if (raw.endsWith("ms")) return parsed;
  if (raw.endsWith("s")) return parsed * 1000;
  return parsed;
}

function readBannerTokens(
  el: HTMLElement,
  cellPxProp?: number,
): BannerTokens {
  const styles = getComputedStyle(document.documentElement);
  const fallbackInk = getComputedStyle(el).color;
  const pick = (token: string, fallback: string) =>
    styles.getPropertyValue(token).trim() || fallback;

  const seam = pick("--pixel-banner-seam", getComputedStyle(el).backgroundColor);
  const gridBoxPx = Math.max(
    12,
    readCssFloat(styles, "--skills-grid-cell", 24),
  );
  const subdivisions = Math.max(
    1,
    Math.round(readCssFloat(styles, "--pixel-banner-subdivisions", 2)),
  );
  const minCellPx = Math.max(
    6,
    Math.round(readCssFloat(styles, "--pixel-banner-cell-px", 8)),
  );
  const subdividedPitch = Math.round(gridBoxPx / subdivisions);
  const cellPitch =
    cellPxProp !== undefined
      ? Math.max(minCellPx, Math.round(cellPxProp))
      : Math.max(minCellPx, subdividedPitch);

  return {
    colors: [
      pick("--pixel-banner-periwinkle", fallbackInk),
      pick("--pixel-banner-lavender", fallbackInk),
      pick("--pixel-banner-pink", fallbackInk),
      pick("--pixel-banner-peach", fallbackInk),
      pick("--pixel-banner-gold", fallbackInk),
      pick("--pixel-banner-cutout", fallbackInk),
      seam,
    ],
    cellPitch,
    gapPx: Math.max(
      1,
      Math.min(2, Math.round(readCssFloat(styles, "--pixel-banner-gap-px", 1))),
    ),
    hoverRadius: Math.max(
      1.5,
      readCssFloat(styles, "--pixel-banner-hover-radius", 3.5),
    ),
    shimmerSpeed: Math.max(
      0.1,
      readCssFloat(styles, "--pixel-banner-shimmer-speed", 0.75),
    ),
    rippleMs: Math.max(
      180,
      readCssDurationMs(styles, "--pixel-banner-ripple-ms", 680),
    ),
    rainDurationMs: Math.max(
      240,
      readCssDurationMs(styles, "--pixel-banner-rain-duration-ms", 850),
    ),
    rainStaggerMs: Math.max(
      40,
      readCssDurationMs(styles, "--pixel-banner-rain-stagger-ms", 240),
    ),
    rainDropPx: Math.max(
      40,
      readCssFloat(styles, "--pixel-banner-rain-drop-px", 220),
    ),
    dripCount: Math.max(
      0,
      Math.min(
        64,
        Math.round(readCssFloat(styles, "--pixel-banner-drip-count", 18)),
      ),
    ),
    dripSpeed: Math.max(
      0.25,
      readCssFloat(styles, "--pixel-banner-drip-speed", 1.15),
    ),
    marqueeSpeed: Math.max(
      0,
      readCssFloat(styles, "--pixel-banner-marquee-speed", 6.5),
    ),
    marqueeGapCols: Math.max(
      2,
      Math.round(readCssFloat(styles, "--pixel-banner-marquee-gap-cols", 5)),
    ),
  };
}

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function measureBitmapWordCols(word: string): number {
  let cols = 0;
  for (let i = 0; i < word.length; i++) {
    const glyph = BITMAP_FONT_5[word[i]];
    if (!glyph || !glyph[0]) continue;
    cols += glyph[0].length + (i < word.length - 1 ? GLYPH_GAP : 0);
  }
  return cols;
}

export interface PixelSkillsBannerProps extends HTMLAttributes<HTMLElement> {
  /** Override base grid cell pitch in px. */
  cellPx?: number;
  /** Pause procedural marquee/drip loop externally when host container is inactive. */
  paused?: boolean;
  /** Invoked once per activation cycle when pixel rain entrance settles (or immediately under reduced motion). */
  onRainComplete?: () => void;
}

/**
 * Full-width top pastel-neon pixel mosaic aligned to the background grid in 2x2
 * subdivisions, featuring a discrete pixel-grid "SKILLS" horizontal marquee,
 * jagged dripping stalactite bottom edge, per-cell rain entrance, and ambient drips.
 */
export function PixelSkillsBanner({
  cellPx,
  paused = false,
  onRainComplete,
  className,
  ...rest
}: PixelSkillsBannerProps) {
  const containerRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const onRainCompleteRef = useRef(onRainComplete);
  const syncActivityRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onRainCompleteRef.current = onRainComplete;
  }, [onRainComplete]);

  useEffect(() => {
    pausedRef.current = paused;
    syncActivityRef.current?.();
  }, [paused]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!container || !canvas || !ctx) return;

    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const nextPageHost = container.closest<HTMLElement>("[data-next-page-shell]");
    const isHostActive = () =>
      !pausedRef.current &&
      (!nextPageHost || nextPageHost.dataset.active === "true");

    let tokens = readBannerTokens(container, cellPx);
    let width = 0;
    let height = 0;
    let blockPx = tokens.cellPitch;
    let cols = 1;
    let rows = 1;

    let bgColor = new Uint8Array(1);
    let bgKind = new Uint8Array(1);
    let bgAlpha = new Float32Array(1);
    let cellPhase = new Float32Array(1);
    let cellFlipUntil = new Float32Array(1);
    let cellFlipColor = new Uint8Array(1);

    let cellRainDelay = new Float32Array(1);
    let cellRainDur = new Float32Array(1);
    let cellRainStartY = new Float32Array(1);
    let maxRainEndMs = 0;

    // Precomputed single-word marquee pattern (or static centered layout in reduce mode)
    let wordStartRow = 0;
    let wordHeight = 1;
    let wordScaleX = 2;
    let wordScaleY = 3;
    let wordCols = 1;
    let periodCols = 1;
    let staticWordStartCol = 0;
    let patternKind = new Uint8Array(1);
    let patternColor = new Uint8Array(1);

    let colTipRow = new Int16Array(1);
    let colTipColor = new Uint8Array(1);
    let dripPool: DripParticle[] = [];

    let rainPhase: RainPhase = reduce ? "settled" : "idle";
    let rainStartMs = 0;
    let prevDrawMs = 0;
    let marqueeOffsetCols = 0;
    let hostWasActive = false;
    let completionFired = false;

    const notifyRainComplete = () => {
      if (completionFired) return;
      completionFired = true;
      onRainCompleteRef.current?.();
    };

    const setRainPhase = (phase: RainPhase) => {
      rainPhase = phase;
      container.dataset.rainState = phase;
    };

    const seedDripPool = () => {
      const count = reduce ? 0 : tokens.dripCount;
      dripPool = Array.from({ length: count }, (_, idx) => ({
        active: false,
        kind: idx % 5 === 0 ? 0 : 1,
        col: 0,
        startY: 0,
        y: 0,
        vy: 0,
        accel: 0,
        maxY: 0,
        colorIdx: IDX_PINK,
        alpha: 0.85,
        waitMs: 140 + idx * 110 + Math.random() * 520,
      }));
    };

    const resetRainState = () => {
      if (reduce) return;
      rainStartMs = 0;
      prevDrawMs = 0;
      marqueeOffsetCols = 0;
      completionFired = false;
      cellFlipUntil.fill(0);
      seedDripPool();
      setRainPhase("idle");
    };

    const beginRainEntrance = (nowMs: number) => {
      if (reduce) {
        setRainPhase("settled");
        notifyRainComplete();
        return;
      }
      rainStartMs = nowMs;
      prevDrawMs = nowMs;
      marqueeOffsetCols = 0;
      completionFired = false;
      cellFlipUntil.fill(0);
      seedDripPool();
      setRainPhase("raining");
    };

    const buildWordPattern = () => {
      const wordBmCols = measureBitmapWordCols(WORD);
      wordScaleX = width >= 1024 ? 2 : 1;
      wordScaleY = width >= 1024 ? 3 : 2;
      wordCols = wordBmCols * wordScaleX;
      wordHeight = GLYPH_H * wordScaleY + 1;

      const effectiveGap =
        cols < 48
          ? Math.max(3, Math.round(tokens.marqueeGapCols * 0.6))
          : tokens.marqueeGapCols;
      periodCols = wordCols + effectiveGap;
      staticWordStartCol = Math.max(0, Math.floor((cols - wordCols) * 0.5));

      const bufLen = periodCols * wordHeight;
      patternKind = new Uint8Array(bufLen);
      patternColor = new Uint8Array(bufLen);
      patternColor.fill(IDX_EMPTY);

      const writePatBlock = (
        c0: number,
        r0: number,
        kind: number,
        paletteIdx: number,
      ) => {
        for (let sy = 0; sy < wordScaleY; sy++) {
          const r = r0 + sy;
          if (r < 0 || r >= wordHeight) continue;
          for (let sx = 0; sx < wordScaleX; sx++) {
            const c = c0 + sx;
            if (c < 0 || c >= periodCols) continue;
            const pIdx = r * periodCols + c;
            if (
              kind === KIND_TEXT_SHADOW &&
              patternKind[pIdx] >= KIND_TEXT_CUTOUT
            ) {
              continue;
            }
            if (
              kind === KIND_TEXT_CUTOUT &&
              patternKind[pIdx] === KIND_TEXT_BODY
            ) {
              continue;
            }
            patternKind[pIdx] = kind;
            patternColor[pIdx] = paletteIdx;
          }
        }
      };

      // Pass 1: Clean 1-cell dark-seam drop shadow (bottom-right on 2x desktop, bottom on 1x mobile)
      const shadowDx = wordScaleX >= 2 ? 1 : 0;
      const shadowDy = 1;
      let cursorBmCol = 0;
      for (let chIdx = 0; chIdx < WORD.length; chIdx++) {
        const ch = WORD[chIdx];
        const bitmap = BITMAP_FONT_5[ch];
        if (!bitmap) continue;
        const gWidth = bitmap[0].length;
        const baseCol = cursorBmCol * wordScaleX;
        for (let gy = 0; gy < GLYPH_H; gy++) {
          const rowBits = bitmap[gy];
          for (let gx = 0; gx < gWidth; gx++) {
            if (rowBits[gx] !== "1") continue;
            const r0 = gy * wordScaleY;
            const c0 = baseCol + gx * wordScaleX;
            for (let sy = 0; sy < wordScaleY; sy++) {
              const sr = r0 + sy + shadowDy;
              if (sr < 0 || sr >= wordHeight) continue;
              for (let sx = 0; sx < wordScaleX; sx++) {
                const sc = c0 + sx + shadowDx;
                if (sc < 0 || sc >= periodCols) continue;
                const pIdx = sr * periodCols + sc;
                patternKind[pIdx] = KIND_TEXT_SHADOW;
                patternColor[pIdx] = IDX_SEAM;
              }
            }
          }
        }
        cursorBmCol += gWidth + GLYPH_GAP;
      }

      // Pass 2: Selective 1-cell off-white cutout accents framing glyph notches cleanly
      cursorBmCol = 0;
      for (let chIdx = 0; chIdx < WORD.length; chIdx++) {
        const ch = WORD[chIdx];
        const bitmap = BITMAP_FONT_5[ch];
        if (!bitmap) continue;
        const gWidth = bitmap[0].length;
        const baseCol = cursorBmCol * wordScaleX;
        for (const [targetIdx, gx, gy] of WORD_CUTOUT_PIPS) {
          if (targetIdx !== chIdx) continue;
          const cc = baseCol + gx * wordScaleX;
          const cr = gy * wordScaleY;
          if (cc >= 0 && cc < periodCols && cr >= 0 && cr < wordHeight) {
            const pIdx = cr * periodCols + cc;
            patternKind[pIdx] = KIND_TEXT_CUTOUT;
            patternColor[pIdx] = IDX_CUTOUT;
          }
        }
        cursorBmCol += gWidth + GLYPH_GAP;
      }

      // Pass 3: High-contrast warm coral-peach body with subtle gold top cap on alternating strokes
      cursorBmCol = 0;
      for (let chIdx = 0; chIdx < WORD.length; chIdx++) {
        const ch = WORD[chIdx];
        const bitmap = BITMAP_FONT_5[ch];
        if (!bitmap) continue;
        const gWidth = bitmap[0].length;
        const baseCol = cursorBmCol * wordScaleX;
        for (let gy = 0; gy < GLYPH_H; gy++) {
          const rowBits = bitmap[gy];
          for (let gx = 0; gx < gWidth; gx++) {
            if (rowBits[gx] !== "1") continue;
            const tone =
              gy === 0 && wordScaleY >= 3 && gx === 0 ? IDX_GOLD : IDX_PEACH;
            writePatBlock(
              baseCol + gx * wordScaleX,
              gy * wordScaleY,
              KIND_TEXT_BODY,
              tone,
            );
          }
        }
        cursorBmCol += gWidth + GLYPH_GAP;
      }
    };

    const buildMosaic = () => {
      tokens = readBannerTokens(container, cellPx);
      width = container.clientWidth;
      height = container.clientHeight;
      if (width === 0 || height === 0) return;

      blockPx = tokens.cellPitch;
      cols = Math.max(1, Math.ceil(width / blockPx));
      rows = Math.max(1, Math.ceil(height / blockPx));
      container.dataset.cellPitch = String(blockPx);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      buildWordPattern();

      const count = cols * rows;
      bgColor = new Uint8Array(count);
      bgKind = new Uint8Array(count);
      bgAlpha = new Float32Array(count);
      cellPhase = new Float32Array(count);
      cellFlipUntil = new Float32Array(count);
      cellFlipColor = new Uint8Array(count);
      cellRainDelay = new Float32Array(count);
      cellRainDur = new Float32Array(count);
      cellRainStartY = new Float32Array(count);
      colTipRow = new Int16Array(cols);
      colTipColor = new Uint8Array(cols);
      bgColor.fill(IDX_EMPTY);
      colTipColor.fill(IDX_PINK);

      const solidBandRows = Math.min(
        Math.max(wordHeight + 4, Math.round(rows * 0.68)),
        Math.max(wordHeight + 3, rows - 6),
      );
      wordStartRow = Math.max(
        1,
        Math.floor((solidBandRows - wordHeight) * 0.5),
      );
      const solidBandEnd = Math.min(
        rows - 5,
        Math.max(wordStartRow + wordHeight + 1, solidBandRows - 1),
      );

      const blooms = [
        { x: 0.11, y: 0.12, r: 0.19 },
        { x: 0.87, y: 0.72, r: 0.2 },
      ] as const;

      // Smooth multi-octave pastel-neon cloud patches + clustered stalactite drip edge
      for (let c = 0; c < cols; c++) {
        const nx = (c + 0.5) / cols;
        const clusterCol = Math.floor(c / 2);
        const dripWave =
          0.5 +
          0.26 * Math.sin(clusterCol * 0.42 + 0.7) +
          0.18 * Math.cos(c * 0.58 - 1.1) +
          0.12 * Math.sin(c * 1.12 + 2.1);
        const clusterHash = hash2D(clusterCol, 9.3);
        const toothHash = hash2D(c, 4.1);
        const stalactiteRows = Math.max(
          1,
          Math.round(rows * (0.08 + dripWave * 0.18 + clusterHash * 0.08) + (toothHash - 0.5) * 1.5),
        );
        const colMaxRow = Math.min(rows - 2, solidBandEnd + stalactiteRows);
        let tipRow = solidBandEnd;
        let tipColor = IDX_LAVENDER;

        for (let r = 0; r < rows; r++) {
          const idx = r * cols + c;
          cellPhase[idx] = (c * 0.23 + r * 0.31) % (Math.PI * 2);

          if (r > colMaxRow) {
            // Isolated single-pixel drops tapering off below stalactite tips
            const dropRow1 = colMaxRow + 2;
            const dropRow2 = colMaxRow + 3;
            const singleHash = hash2D(c * 2.7, 17.3);
            if (
              (r === dropRow1 && singleHash > 0.74 && r < rows - 1) ||
              (r === dropRow2 && singleHash > 0.91 && r < rows)
            ) {
              bgKind[idx] = KIND_MOSAIC;
              bgColor[idx] =
                singleHash > 0.93
                  ? IDX_PINK
                  : singleHash > 0.83
                    ? IDX_LAVENDER
                    : IDX_PERIWINKLE;
              bgAlpha[idx] = r === dropRow1 ? 0.92 : 0.74;
            }
            continue;
          }

          // Stepped irregular stalactite cluster cutouts on deepest tooth rows
          if (r > solidBandEnd) {
            const dripT = (r - solidBandEnd) / Math.max(1, colMaxRow - solidBandEnd);
            if (dripT > 0.68 && hash2D(clusterCol, r) < (dripT - 0.68) * 1.1) {
              continue;
            }
          }

          const ny = (r + 0.5) / Math.max(1, rows);
          const cloud =
            Math.sin(nx * 4.3 + ny * 2.2 + 0.4) * 0.34 +
            Math.cos(nx * 7.4 - ny * 4.1 + 0.9) * 0.22 +
            0.5;

          let colorIdx = IDX_PERIWINKLE;
          if (cloud > 0.72) colorIdx = IDX_PINK;
          else if (cloud > 0.41) colorIdx = IDX_LAVENDER;

          // Subtle coral-peach & soft gold corner blooms preserving central marquee contrast
          let minBloomD = 9;
          for (let b = 0; b < blooms.length; b++) {
            const bl = blooms[b];
            const d = Math.hypot((nx - bl.x) * 1.45, ny - bl.y) / bl.r;
            if (d < minBloomD) minBloomD = d;
          }

          if (r <= solidBandEnd + 1) {
            if (minBloomD < 0.38) colorIdx = IDX_GOLD;
            else if (minBloomD < 0.72) colorIdx = IDX_PEACH;
            else if (minBloomD < 0.96) colorIdx = IDX_PINK;
          }

          bgKind[idx] = KIND_MOSAIC;
          bgColor[idx] = colorIdx;
          bgAlpha[idx] = 1;
          tipRow = r;
          tipColor = colorIdx;
        }

        colTipRow[c] = tipRow;
        colTipColor[c] = tipColor;
      }

      // Deterministic column wave + per-cell falling rain entrance timing
      maxRainEndMs = 0;
      for (let c = 0; c < cols; c++) {
        const colWave =
          0.5 + 0.5 * Math.sin(c * 0.28 + Math.cos(c * 0.11) * 1.4);
        const colJitter = hash2D(c, 13.7);
        for (let r = 0; r < rows; r++) {
          const idx = r * cols + c;
          const inWordBand = r >= wordStartRow && r < wordStartRow + wordHeight;
          const cellRand = hash2D(c * 1.37 + 2.1, r * 2.13 + 4.9);
          const delay =
            tokens.rainStaggerMs *
            (colWave * 0.46 + colJitter * 0.26 + cellRand * 0.28);
          const dur =
            tokens.rainDurationMs *
            (inWordBand ? 0.64 + cellRand * 0.24 : 0.74 + cellRand * 0.32);

          cellRainDelay[idx] = delay;
          cellRainDur[idx] = dur;
          cellRainStartY[idx] = -(
            blockPx +
            tokens.rainDropPx * (0.55 + cellRand * 0.7 + colWave * 0.2)
          );
          if (bgKind[idx] !== KIND_EMPTY && delay + dur > maxRainEndMs) {
            maxRainEndMs = delay + dur;
          }
        }
      }

      seedDripPool();
    };

    const spawnDrip = (p: DripParticle) => {
      if (cols < 2 || rows < 4) return;
      p.col = Math.floor(Math.random() * cols);
      if (p.kind === 0) {
        p.startY = -blockPx;
        p.y = p.startY;
        p.vy = (90 + Math.random() * 68) * tokens.dripSpeed;
        p.accel = 28 * tokens.dripSpeed;
        p.maxY = Math.min(height, (colTipRow[p.col] + 2) * blockPx);
        const roll = Math.random();
        p.colorIdx =
          roll > 0.65 ? IDX_GOLD : roll > 0.25 ? IDX_PEACH : IDX_PINK;
        p.alpha = 0.85;
      } else {
        const tipRow = Math.min(rows - 3, colTipRow[p.col]);
        p.startY = tipRow * blockPx;
        p.y = p.startY;
        p.vy = (46 + Math.random() * 44) * tokens.dripSpeed;
        p.accel = 92 * tokens.dripSpeed;
        p.maxY = Math.max(p.startY + blockPx * 2, height - blockPx);
        const tipCol = colTipColor[p.col];
        p.colorIdx =
          tipCol === IDX_EMPTY || tipCol === IDX_SEAM ? IDX_LAVENDER : tipCol;
        p.alpha = 0.9;
      }
      p.active = true;
    };

    const sampleWordCell = (
      c: number,
      r: number,
      shiftCols: number,
    ): { kind: number; colorIdx: number } | null => {
      if (r < wordStartRow || r >= wordStartRow + wordHeight) return null;
      const localR = r - wordStartRow;
      let localC: number;
      if (reduce) {
        const relC = c - staticWordStartCol;
        if (relC < 0 || relC >= wordCols) return null;
        localC = relC;
      } else {
        localC = (((c + shiftCols) % periodCols) + periodCols) % periodCols;
      }
      const pIdx = localR * periodCols + localC;
      const pKind = patternKind[pIdx];
      if (pKind === KIND_EMPTY) return null;
      return { kind: pKind, colorIdx: patternColor[pIdx] };
    };

    const updateAndDrawDrips = (
      dt: number,
      drawSize: number,
      palette: BannerTokens["colors"],
      shiftCols: number,
    ) => {
      if (reduce || rainPhase !== "settled" || dripPool.length === 0) return;

      for (let i = 0; i < dripPool.length; i++) {
        const p = dripPool[i];
        if (!p.active) {
          p.waitMs -= dt * 1000;
          if (p.waitMs <= 0) spawnDrip(p);
          continue;
        }

        p.vy += p.accel * dt;
        p.y += p.vy * dt;
        if (p.y >= p.maxY) {
          p.active = false;
          p.waitMs = 280 + Math.random() * 1400;
          continue;
        }

        const span = Math.max(blockPx * 2, p.maxY - p.startY);
        const norm = Math.max(0, Math.min(1, (p.y - p.startY) / span));
        const fade =
          p.kind === 1
            ? Math.max(0, 1 - norm * norm)
            : norm > 0.72
              ? Math.max(0, 1 - (norm - 0.72) / 0.28)
              : 1;
        const headAlpha = p.alpha * fade;
        if (headAlpha <= 0.04) continue;

        const rCell = Math.floor(p.y / blockPx);
        const drawX = p.col * blockPx + tokens.gapPx;
        const drawY = Math.round(p.y) + tokens.gapPx;
        const wordHit =
          p.kind === 0 && rCell >= 0 && rCell < rows
            ? sampleWordCell(p.col, rCell, shiftCols)
            : null;

        if (!wordHit && drawY + drawSize > 0) {
          ctx.globalAlpha = headAlpha;
          ctx.fillStyle = palette[p.colorIdx];
          ctx.fillRect(drawX, drawY, drawSize, drawSize);
        }

        const trailY = drawY - blockPx;
        const trailRow = Math.floor((p.y - blockPx) / blockPx);
        const trailHit =
          p.kind === 0 && trailRow >= 0 && trailRow < rows
            ? sampleWordCell(p.col, trailRow, shiftCols)
            : null;
        if (!trailHit && trailY + drawSize > 0 && p.y - blockPx >= p.startY) {
          ctx.globalAlpha = headAlpha * 0.42;
          ctx.fillStyle = palette[p.colorIdx];
          ctx.fillRect(drawX, trailY, drawSize, drawSize);
        }
      }
      ctx.globalAlpha = 1;
    };

    const drawFrame = (nowMs: number) => {
      ctx.clearRect(0, 0, width, height);
      if (!reduce && rainPhase === "idle") {
        prevDrawMs = nowMs;
        return;
      }

      const dt =
        prevDrawMs > 0
          ? Math.min(0.05, Math.max(0, (nowMs - prevDrawMs) * 0.001))
          : 0;
      if (!reduce) {
        marqueeOffsetCols += dt * tokens.marqueeSpeed;
      }
      const shiftCols = reduce ? 0 : Math.floor(marqueeOffsetCols);

      const t = nowMs * 0.001 * tokens.shimmerSpeed;
      const seamOffset = tokens.gapPx;
      const drawSize = Math.max(1, blockPx - tokens.gapPx);
      const palette = tokens.colors;
      const isRaining = !reduce && rainPhase === "raining";
      const elapsedRain = isRaining ? Math.max(0, nowMs - rainStartMs) : 0;

      for (let r = 0; r < rows; r++) {
        const targetY = r * blockPx;
        const inWordBand = r >= wordStartRow && r < wordStartRow + wordHeight;

        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          let kind = bgKind[idx];
          let colorIdx = bgColor[idx];
          let alpha = bgAlpha[idx];

          if (inWordBand) {
            const wordHit = sampleWordCell(c, r, shiftCols);
            if (wordHit) {
              kind = wordHit.kind;
              colorIdx = wordHit.colorIdx;
              alpha = 1;
            }
          }

          if (kind === KIND_EMPTY || colorIdx === IDX_EMPTY) continue;

          let y = targetY;
          if (isRaining) {
            const localT = elapsedRain - cellRainDelay[idx];
            if (localT <= 0) continue;
            const p = Math.min(1, localT / cellRainDur[idx]);
            const inv = 1 - p;
            const eased = 1 - inv * inv;
            y = cellRainStartY[idx] + (targetY - cellRainStartY[idx]) * eased;
            if (y + drawSize <= 0 || y >= height) continue;
            if (p < 1) {
              alpha *= Math.min(1, p * 1.15);
            }
          }

          if (!reduce) {
            if (cellFlipUntil[idx] > nowMs) {
              colorIdx = cellFlipColor[idx];
              alpha = 1;
            } else if (kind === KIND_MOSAIC) {
              // Subtle smooth pastel-cloud breath without harsh static noise
              const wave = Math.sin(t + cellPhase[idx]);
              if (wave > 0.92) {
                if (colorIdx === IDX_PERIWINKLE) colorIdx = IDX_LAVENDER;
                else if (colorIdx === IDX_LAVENDER) colorIdx = IDX_PINK;
                else if (colorIdx === IDX_PINK) colorIdx = IDX_PEACH;
              }
            }
          }

          ctx.globalAlpha = alpha;
          ctx.fillStyle = palette[colorIdx];
          ctx.fillRect(c * blockPx + seamOffset, y + seamOffset, drawSize, drawSize);
        }
      }
      ctx.globalAlpha = 1;

      if (isRaining && elapsedRain >= maxRainEndMs) {
        setRainPhase("settled");
        notifyRainComplete();
      } else {
        updateAndDrawDrips(dt, drawSize, palette, shiftCols);
      }

      prevDrawMs = nowMs;
    };

    let rafId = 0;
    let inView = true;

    const tick = (now: number) => {
      rafId = 0;
      if (reduce || !inView || document.hidden || !isHostActive()) {
        return;
      }
      drawFrame(now);
      rafId = requestAnimationFrame(tick);
    };

    const syncActivity = () => {
      if (reduce) {
        setRainPhase("settled");
        drawFrame(0);
        if (isHostActive()) {
          notifyRainComplete();
        } else {
          completionFired = false;
        }
        return;
      }

      const activeNow = isHostActive();
      if (activeNow && !hostWasActive) {
        hostWasActive = true;
        beginRainEntrance(performance.now());
      } else if (!activeNow && hostWasActive) {
        hostWasActive = false;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        resetRainState();
        drawFrame(performance.now());
        return;
      }

      if (activeNow && inView && !document.hidden) {
        if (!rafId) {
          prevDrawMs = performance.now();
          rafId = requestAnimationFrame(tick);
        }
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    syncActivityRef.current = syncActivity;

    const triggerHoverRipple = (px: number, py: number) => {
      if (reduce || !isHostActive()) return;
      const cx = Math.floor(px / blockPx);
      const cy = Math.floor(py / blockPx);
      const rad = tokens.hoverRadius;
      const span = Math.ceil(rad);
      const now = performance.now();

      for (let dy = -span; dy <= span; dy++) {
        const r = cy + dy;
        if (r < 0 || r >= rows) continue;
        for (let dx = -span; dx <= span; dx++) {
          const c = cx + dx;
          if (c < 0 || c >= cols) continue;
          const dist = Math.hypot(dx, dy);
          if (dist > rad) continue;
          const idx = r * cols + c;
          if (bgKind[idx] === KIND_EMPTY) continue;
          if (Math.random() > 0.25 + (1 - dist / rad) * 0.72) continue;

          cellFlipUntil[idx] =
            now + tokens.rippleMs * (0.45 + (1 - dist / rad) * 0.55);
          cellFlipColor[idx] =
            dist < rad * 0.4
              ? IDX_GOLD
              : dist < rad * 0.72
                ? IDX_PEACH
                : IDX_PINK;
        }
      }
      syncActivity();
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      triggerHoverRipple(event.clientX - rect.left, event.clientY - rect.top);
    };

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
        syncActivity();
      },
      { threshold: 0.01 },
    );
    io.observe(container);

    const ro = new ResizeObserver(() => {
      if (
        container.clientWidth === width &&
        container.clientHeight === height
      ) {
        return;
      }
      buildMosaic();
      drawFrame(performance.now());
      syncActivity();
    });
    ro.observe(container);

    const shellObserver = nextPageHost
      ? new MutationObserver(() => {
          syncActivity();
        })
      : null;
    if (nextPageHost && shellObserver) {
      shellObserver.observe(nextPageHost, {
        attributes: true,
        attributeFilter: ["data-active"],
      });
    }

    const onVisibility = () => {
      syncActivity();
    };

    if (!reduce) {
      container.addEventListener("pointermove", onPointerMove, {
        passive: true,
      });
      document.addEventListener("visibilitychange", onVisibility);
    }

    buildMosaic();
    setRainPhase(reduce ? "settled" : isHostActive() ? "raining" : "idle");
    syncActivity();
    drawFrame(performance.now());

    return () => {
      syncActivityRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
      shellObserver?.disconnect();
      if (!reduce) {
        container.removeEventListener("pointermove", onPointerMove);
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, [cellPx]);

  return (
    <header
      ref={containerRef}
      data-pixel-skills-banner
      className={cn("pixel-skills-banner", className)}
      {...rest}
    >
      <h2 className="sr-only">Skills</h2>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pixel-skills-banner-canvas"
      />
    </header>
  );
}

export default PixelSkillsBanner;
