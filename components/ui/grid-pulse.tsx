"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

export type GridPulseProps = Omit<
  React.ComponentPropsWithoutRef<"div">,
  "children"
> & {
  /** Cell size in px. The hairlines and the lit cells share it. */
  cell?: number;
  /** How far from the pointer a cell can still catch light, in cells. */
  reach?: number;
  /** Ambient autonomous clusters spawned per beat while idle. */
  ambient?: number;
  /** Maximum active lit cells allowed simultaneously. */
  maxLit?: number;
  /**
   * Elements whose boxes the blooms hold back from, looked up inside
   * the grid's parent container.
   */
  avoid?: string;
  /** Optional multiplier to intensify autonomous pixel cluster density (default 1 keeps existing sections unchanged). */
  density?: number;
  /** Skip the opening full-grid ignition sweep and start directly in steady ambient blobs. */
  skipIntro?: boolean;
  /** Pause procedural GridPulse clusters externally when host page is inactive or covered. */
  paused?: boolean;
};

const RAMP_TOKENS_DARK = [
  "--grid-pulse-stops-dark-0",
  "--grid-pulse-stops-dark-1",
  "--grid-pulse-stops-dark-2",
  "--grid-pulse-stops-dark-3",
  "--grid-pulse-stops-dark-4",
] as const;

const RAMP_TOKENS_LIGHT = [
  "--grid-pulse-stops-light-0",
  "--grid-pulse-stops-light-1",
  "--grid-pulse-stops-light-2",
  "--grid-pulse-stops-light-3",
  "--grid-pulse-stops-light-4",
] as const;

const AVOID_THRESHOLD = 0.24;
const OPEN_CELL_THRESHOLD = 0.55;

type Cell = {
  col: number;
  row: number;
  colour: string;
  dim: number;
  born: number;
  until: number;
};

interface GridPulseTokens {
  darkRamps: string[][];
  lightRamps: string[][];
  faint: number;
  fade: number;
  pad: number;
  fadeInMs: number;
  fadeOutMs: number;
  ambientIntervalMs: number;
  ambientClusterRadius: number;
  ambientDecayMs: number;
  ambientMaxActive: number;
  ignitionMs: number;
  ignitionBandCells: number;
  scrollStepPx: number;
  scrollClusterRadius: number;
  scrollDecayMs: number;
  pointerIdleMs: number;
}

const easeOut = (t: number) => 1 - (1 - t) ** 2;
const easeIn = (t: number) => t * t;

function readCssFloat(
  styles: CSSStyleDeclaration,
  token: string,
  fallback: number,
): number {
  const parsed = Number.parseFloat(styles.getPropertyValue(token).trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readRamps(
  styles: CSSStyleDeclaration,
  tokenNames: readonly string[],
  fallbackColor: string,
): string[][] {
  const ramps = tokenNames
    .map((name) =>
      styles
        .getPropertyValue(name)
        .split(",")
        .map((stop) => stop.trim())
        .filter((stop) => stop.length > 0),
    )
    .filter((stops) => stops.length > 0);
  return ramps.length > 0 ? ramps : [[fallbackColor]];
}

function readGridPulseTokens(
  el: HTMLElement,
  maxLitProp?: number,
): GridPulseTokens {
  const styles = getComputedStyle(document.documentElement);
  const fallbackColor = getComputedStyle(el).color;

  return {
    darkRamps: readRamps(styles, RAMP_TOKENS_DARK, fallbackColor),
    lightRamps: readRamps(styles, RAMP_TOKENS_LIGHT, fallbackColor),
    faint: readCssFloat(styles, "--grid-pulse-faint", 0.13),
    fade: readCssFloat(styles, "--grid-pulse-fade", 2.2),
    pad: readCssFloat(styles, "--grid-pulse-pad", 5),
    fadeInMs: readCssFloat(styles, "--grid-pulse-fade-in-ms", 160),
    fadeOutMs: readCssFloat(styles, "--grid-pulse-fade-out-ms", 750),
    ambientIntervalMs: readCssFloat(
      styles,
      "--grid-pulse-ambient-interval-ms",
      680,
    ),
    ambientClusterRadius: readCssFloat(
      styles,
      "--grid-pulse-ambient-cluster-radius",
      2.3,
    ),
    ambientDecayMs: readCssFloat(styles, "--grid-pulse-ambient-decay-ms", 1150),
    ambientMaxActive:
      maxLitProp ??
      readCssFloat(styles, "--grid-pulse-ambient-max-active", 210),
    ignitionMs: readCssFloat(styles, "--grid-pulse-ignition-ms", 640),
    ignitionBandCells: readCssFloat(
      styles,
      "--grid-pulse-ignition-band-cells",
      4,
    ),
    scrollStepPx: readCssFloat(styles, "--grid-pulse-scroll-step-px", 26),
    scrollClusterRadius: readCssFloat(
      styles,
      "--grid-pulse-scroll-cluster-radius",
      2.7,
    ),
    scrollDecayMs: readCssFloat(styles, "--grid-pulse-scroll-decay-ms", 920),
    pointerIdleMs: readCssFloat(styles, "--grid-pulse-pointer-idle-ms", 1500),
  };
}

/**
 * Crisp 2D grid canvas rendering original vertical spectrum cell colors
 * across pointer trails, CRT lock-on ignition sweeps, scroll-driven virtual wakes,
 * and autonomous idle pixel clusters while keeping `[data-grid-avoid]` clear.
 */
export function GridPulse({
  cell = 24,
  reach = 2.6,
  ambient = 1,
  maxLit,
  avoid = "[data-grid-avoid]",
  density = 1,
  skipIntro = false,
  paused = false,
  className,
  style,
  ...props
}: GridPulseProps) {
  const box = React.useRef<HTMLDivElement>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const pausedRef = React.useRef(paused);
  const syncActivityRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => {
    pausedRef.current = paused;
    syncActivityRef.current?.();
  }, [paused]);

  React.useEffect(() => {
    const el = box.current;
    const paper = canvas.current;
    const ctx = paper?.getContext("2d");
    if (!el || !paper || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const shellHost = el.closest<HTMLElement>("[data-crt-screen-shell]");
    const skillsHost = el.closest<HTMLElement>("[data-next-page-shell]");
    const projectsHost = el.closest<HTMLElement>("[data-projects-page-shell]");
    const connectHost = el.closest<HTMLElement>(
      "[data-connect-boundary-shell]",
    );
    const scrollHost = el.closest<HTMLElement>(
      "[data-skills-section], [data-projects-section]",
    );
    const nextPageSibling = shellHost?.parentElement?.querySelector<HTMLElement>(
      "[data-next-page-shell]",
    );
    const isShellActive = () => {
      if (pausedRef.current || !visible || document.hidden) return false;
      if (shellHost) {
        return (
          shellHost.dataset.active === "true" &&
          nextPageSibling?.dataset.active !== "true"
        );
      }
      if (skillsHost) {
        return skillsHost.dataset.active === "true";
      }
      if (projectsHost) {
        return projectsHost.dataset.active === "true";
      }
      if (connectHost) {
        return connectHost.dataset.active === "true";
      }
      return true;
    };

    const safeDensity = Math.max(0.25, density);

    let cols = 1;
    let rows = 1;
    let width = 0;
    let height = 0;
    let clear: DOMRect[] = [];
    let blocked: DOMRect[] = [];
    let tokens = readGridPulseTokens(el, maxLit);
    let activeRamps = tokens.darkRamps;
    const cells = new Map<string, Cell>();

    const probe = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });
    const readTheme = () => {
      tokens = readGridPulseTokens(el, maxLit);
      if (!probe) return;
      probe.clearRect(0, 0, 1, 1);
      probe.fillStyle = getComputedStyle(el).color;
      probe.fillRect(0, 0, 1, 1);
      const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
      const light = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.5;
      activeRamps = light ? tokens.darkRamps : tokens.lightRamps;
    };

    const measureText = () => {
      const bounds = el.getBoundingClientRect();
      const scope =
        el.closest(
          "[data-skills-section], [data-projects-section], [data-connect-section]",
        ) ??
        el.parentElement ??
        document;
      const pad = tokens.pad;
      const nextBlocked: DOMRect[] = [];

      clear = [...scope.querySelectorAll(avoid)].flatMap((node) => {
        if (node instanceof HTMLElement && node.hasAttribute("data-grid-block")) {
          const rect = node.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            nextBlocked.push(
              new DOMRect(
                rect.left - bounds.left,
                rect.top - bounds.top,
                rect.width,
                rect.height,
              ),
            );
            return [
              new DOMRect(
                rect.left - bounds.left - pad,
                rect.top - bounds.top - pad,
                rect.width + pad * 2,
                rect.height + pad * 2,
              ),
            ];
          }
          return [];
        }

        if (
          node instanceof HTMLElement &&
          (node.querySelector("[data-skill-label]") ||
            node.matches(
              "[data-skill-label], [data-project-card], [data-projects-header]",
            ))
        ) {
          const rect = node.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return [];
          return [
            new DOMRect(
              rect.left - bounds.left - pad,
              rect.top - bounds.top - pad,
              rect.width + pad * 2,
              rect.height + pad * 2,
            ),
          ];
        }
        const range = document.createRange();
        range.selectNodeContents(node);
        const lines = [...range.getClientRects()].filter(
          (r) => r.width > 0 && r.height > 0,
        );
        const boxes =
          lines.length > 0 ? lines : [node.getBoundingClientRect()];
        return boxes.map(
          (r) =>
            new DOMRect(
              r.left - bounds.left - pad,
              r.top - bounds.top - pad,
              r.width + pad * 2,
              r.height + pad * 2,
            ),
        );
      });
      blocked = nextBlocked;
    };

    const isCellBlocked = (col: number, row: number) => {
      if (blocked.length === 0) return false;
      const x = col * cell + cell / 2;
      const y = row * cell + cell / 2;
      for (const r of blocked) {
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          return true;
        }
      }
      return false;
    };

    const brightness = (col: number, row: number) => {
      const x = col * cell + cell / 2;
      const y = row * cell + cell / 2;
      let nearest = Number.POSITIVE_INFINITY;
      for (const r of clear) {
        const dx = Math.max(r.left - x, 0, x - r.right);
        const dy = Math.max(r.top - y, 0, y - r.bottom);
        nearest = Math.min(nearest, Math.hypot(dx, dy));
        if (nearest === 0) break;
      }
      if (nearest === Number.POSITIVE_INFINITY) return 1;
      return (
        tokens.faint +
        (1 - tokens.faint) * Math.min(1, nearest / (tokens.fade * cell))
      );
    };

    const ink = (row: number) => {
      const t = rows > 1 ? Math.min(1, Math.max(0, row / (rows - 1))) : 0;
      const ramp = activeRamps[Math.floor(Math.random() * activeRamps.length)];
      const stopIdx = Math.min(
        ramp.length - 1,
        Math.max(0, Math.round(t * (ramp.length - 1))),
      );
      return ramp[stopIdx];
    };

    let frame = 0;
    let ignitionStart = 0;
    let lastIgnitionDiag = -1;

    const wake = () => {
      if (!frame && isShellActive()) frame = requestAnimationFrame(draw);
    };

    const light = (
      col: number,
      row: number,
      hold: number,
      skipAvoid = false,
    ) => {
      if (!isShellActive()) return;
      if (col < 0 || row < 0 || col >= cols || row >= rows) return;
      if (isCellBlocked(col, row)) return;
      if (cells.size >= tokens.ambientMaxActive * Math.max(1, safeDensity)) {
        return;
      }

      const dim = brightness(col, row);
      if (skipAvoid && dim < AVOID_THRESHOLD) return;

      const key = `${col},${row}`;
      const now = performance.now();
      const lit = cells.get(key);
      if (lit && now < lit.until) return;

      let born = now;
      if (lit) {
        const faded =
          1 - easeIn(Math.min(1, (now - lit.until) / tokens.fadeOutMs));
        born = now - (1 - Math.sqrt(1 - faded)) * tokens.fadeInMs;
      }
      cells.set(key, {
        col,
        row,
        colour: lit?.colour ?? ink(row),
        dim,
        born,
        until: now + hold,
      });
      wake();
    };

    const spawnCluster = (
      cx: number,
      cy: number,
      radius: number,
      decayMs: number,
      steerFromAvoid: boolean,
    ) => {
      const span = Math.ceil(radius);
      for (let dy = -span; dy <= span; dy++) {
        for (let dx = -span; dx <= span; dx++) {
          const dist = Math.hypot(dx, dy);
          if (dist > radius) continue;
          const falloff = 1 - dist / (radius + 0.55);
          if (Math.random() > 0.25 + falloff * 0.72) continue;

          const hold =
            decayMs * (0.45 + falloff * 0.65 + Math.random() * 0.25);
          light(cx + dx, cy + dy, hold, steerFromAvoid);
        }
      }
    };

    const findOpenCell = (preferX?: number, preferY?: number) => {
      if (typeof preferX === "number" && typeof preferY === "number") {
        const baseC = Math.max(0, Math.min(cols - 1, preferX));
        const baseR = Math.max(0, Math.min(rows - 1, preferY));
        if (!isCellBlocked(baseC, baseR) && brightness(baseC, baseR) >= OPEN_CELL_THRESHOLD) {
          return { col: baseC, row: baseR };
        }
        for (let step = 2; step <= 8; step += 2) {
          for (let a = 0; a < 8; a++) {
            const ang = (a * Math.PI) / 4;
            const c = Math.max(
              0,
              Math.min(cols - 1, Math.round(baseC + Math.cos(ang) * step)),
            );
            const r = Math.max(
              0,
              Math.min(rows - 1, Math.round(baseR + Math.sin(ang) * step)),
            );
            if (!isCellBlocked(c, r) && brightness(c, r) >= OPEN_CELL_THRESHOLD) {
              return { col: c, row: r };
            }
          }
        }
      }

      for (let attempt = 0; attempt < 16; attempt++) {
        const c = Math.floor(Math.random() * cols);
        const r = Math.floor(Math.random() * rows);
        if (!isCellBlocked(c, r) && brightness(c, r) >= OPEN_CELL_THRESHOLD) {
          return { col: c, row: r };
        }
      }
      for (let attempt = 0; attempt < 16; attempt++) {
        const c = Math.floor(Math.random() * cols);
        const r = Math.floor(Math.random() * rows);
        if (!isCellBlocked(c, r)) {
          return { col: c, row: r };
        }
      }
      return {
        col: Math.floor(Math.random() * cols),
        row: Math.floor(Math.random() * rows),
      };
    };

    const advanceIgnition = (now: number) => {
      if (ignitionStart <= 0) return false;
      const totalDiags = cols + rows - 1;
      const duration = Math.max(120, tokens.ignitionMs);
      const elapsed = now - ignitionStart;
      const front = Math.min(
        totalDiags,
        Math.floor((elapsed / duration) * totalDiags),
      );
      const band = Math.max(1, Math.round(tokens.ignitionBandCells));

      for (let diag = Math.max(0, lastIgnitionDiag + 1); diag <= front; diag++) {
        if (diag % Math.max(2, band - 1) !== 0) continue;
        const minC = Math.max(0, diag - (rows - 1));
        const maxC = Math.min(cols - 1, diag);
        for (let col = minC; col <= maxC; col++) {
          const row = diag - col;
          if ((col - row) % 3 !== 0 && Math.random() > 0.28) continue;
          const hold = tokens.ambientDecayMs * (0.34 + Math.random() * 0.22);
          light(col, row, hold, true);
        }
      }

      lastIgnitionDiag = front;
      if (front >= totalDiags) {
        ignitionStart = 0;
        return false;
      }
      return true;
    };

    function draw(now: number) {
      frame = 0;
      if (!isShellActive()) {
        ctx?.clearRect(0, 0, width, height);
        return;
      }

      const ignitionOngoing = advanceIgnition(now);
      ctx?.clearRect(0, 0, width, height);

      for (const [key, c] of cells) {
        let alpha: number;
        if (now < c.until) {
          alpha = easeOut(Math.min(1, (now - c.born) / tokens.fadeInMs));
        } else {
          const t = (now - c.until) / tokens.fadeOutMs;
          if (t >= 1) {
            cells.delete(key);
            continue;
          }
          alpha = 1 - easeIn(t);
        }
        if (ctx) {
          ctx.globalAlpha = alpha * c.dim;
          ctx.fillStyle = c.colour;
          ctx.fillRect(
            c.col * cell + 1,
            c.row * cell + 1,
            cell - 1,
            cell - 1,
          );
        }
      }
      if (ctx) {
        ctx.globalAlpha = 1;
      }
      if (cells.size > 0 || ignitionOngoing) {
        frame = requestAnimationFrame(draw);
      }
    }

    const measure = () => {
      width = el.clientWidth;
      height = el.clientHeight;
      cols = Math.max(1, Math.ceil(width / cell));
      rows = Math.max(1, Math.ceil(height / cell));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      paper.width = Math.round(width * dpr);
      paper.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      readTheme();
      measureText();
      wake();
    };

    let pending = 0;
    let at: { x: number; y: number } | null = null;
    let lastPointerAt = 0;

    const paintPointer = () => {
      pending = 0;
      if (!at || !isShellActive()) return;
      const cx = Math.floor(at.x / cell);
      const cy = Math.floor(at.y / cell);
      spawnCluster(cx, cy, reach, tokens.fadeOutMs, false);
    };

    const onMove = (event: PointerEvent) => {
      if (!isShellActive()) return;
      const bounds = el.getBoundingClientRect();
      at = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      lastPointerAt = performance.now();
      if (!pending) pending = requestAnimationFrame(paintPointer);
    };

    const readScrollPos = () =>
      scrollHost ? scrollHost.scrollTop : window.scrollY;

    let lastScrollY = readScrollPos();
    let lastDepth = 0;
    let scrollAccum = 0;
    let wakePhase = 0.7;

    const advanceScrollWake = (deltaPx: number) => {
      if (!isShellActive() || deltaPx <= 0.5) return;
      const stepPx = Math.max(4, tokens.scrollStepPx);
      scrollAccum += deltaPx;
      let bursts = 0;
      while (scrollAccum >= stepPx && bursts < 3) {
        scrollAccum -= stepPx;
        wakePhase += 0.38;
        const targetX = Math.floor(
          (0.5 + 0.42 * Math.sin(wakePhase * 1.3 + 0.4)) * cols,
        );
        const targetY = Math.floor(
          (0.5 + 0.4 * Math.cos(wakePhase * 0.9 - 0.3)) * rows,
        );
        const spot = findOpenCell(targetX, targetY);
        spawnCluster(
          spot.col,
          spot.row,
          tokens.scrollClusterRadius,
          tokens.scrollDecayMs,
          true,
        );
        bursts += 1;
      }
      if (scrollAccum >= stepPx) scrollAccum = stepPx * 0.5;
    };

    const onScroll = () => {
      if (!isShellActive()) {
        lastScrollY = readScrollPos();
        return;
      }
      const nextY = readScrollPos();
      const delta = Math.abs(nextY - lastScrollY);
      lastScrollY = nextY;
      advanceScrollWake(delta);
    };

    const onBurinDepth = (event: Event) => {
      const detail = (
        event as CustomEvent<{ depth?: number; active?: boolean }>
      ).detail;
      if (!detail || !detail.active) return;
      const depth = typeof detail.depth === "number" ? detail.depth : lastDepth;
      const depthDelta =
        Math.abs(depth - lastDepth) * Math.max(height, 400) * 0.45;
      lastDepth = depth;
      if (depthDelta > 1) {
        advanceScrollWake(depthDelta);
      }
    };

    let visible = true;
    let beat = 0;
    const scheduleAmbient = (delayMs?: number) => {
      clearTimeout(beat);
      const baseInterval = Math.max(180, tokens.ambientIntervalMs);
      const interval =
        safeDensity > 1
          ? Math.max(120, baseInterval / safeDensity)
          : baseInterval;
      const wait =
        typeof delayMs === "number"
          ? delayMs
          : interval * (0.85 + Math.random() * 0.4);
      beat = window.setTimeout(drift, wait);
    };

    function drift() {
      scheduleAmbient();
      if (!visible || document.hidden || !isShellActive()) return;
      const now = performance.now();
      const pointerIdle =
        lastPointerAt === 0 || now - lastPointerAt >= tokens.pointerIdleMs;
      if (!pointerIdle) return;

      const count = Math.max(1, Math.round(ambient * safeDensity));
      const radius =
        safeDensity > 1
          ? tokens.ambientClusterRadius * (1 + (safeDensity - 1) * 0.12)
          : tokens.ambientClusterRadius;
      for (let i = 0; i < count; i++) {
        const spot = findOpenCell();
        spawnCluster(
          spot.col,
          spot.row,
          radius,
          tokens.ambientDecayMs,
          true,
        );
      }
    }

    let listenersBound = false;
    const syncActivity = () => {
      const active = isShellActive();
      if (active && !listenersBound) {
        listenersBound = true;
        lastScrollY = readScrollPos();
        scrollAccum = 0;
        window.addEventListener("pointermove", onMove, { passive: true });
        window.addEventListener("scroll", onScroll, { passive: true });
        scrollHost?.addEventListener("scroll", onScroll, { passive: true });
        shellHost?.addEventListener("burin:scroll-depth", onBurinDepth);
        measureText();
        lastIgnitionDiag = -1;
        if (skipIntro) {
          ignitionStart = 0;
          const seedCount =
            safeDensity > 1 ? Math.min(6, Math.round(safeDensity * 2)) : 1;
          for (let i = 0; i < seedCount; i++) {
            const seedSpot = findOpenCell();
            spawnCluster(
              seedSpot.col,
              seedSpot.row,
              tokens.ambientClusterRadius,
              tokens.ambientDecayMs,
              true,
            );
          }
          scheduleAmbient(
            Math.max(
              140,
              (tokens.ambientIntervalMs * 0.45) / Math.max(1, safeDensity),
            ),
          );
        } else {
          ignitionStart = performance.now();
          wake();
          scheduleAmbient(Math.max(240, tokens.ignitionMs * 0.65));
        }
      } else if (!active && listenersBound) {
        listenersBound = false;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("scroll", onScroll);
        scrollHost?.removeEventListener("scroll", onScroll);
        shellHost?.removeEventListener("burin:scroll-depth", onBurinDepth);
        cancelAnimationFrame(frame);
        frame = 0;
        cancelAnimationFrame(pending);
        pending = 0;
        clearTimeout(beat);
        beat = 0;
        ignitionStart = 0;
        lastIgnitionDiag = -1;
        cells.clear();
        ctx.clearRect(0, 0, width, height);
      }
    };
    syncActivityRef.current = syncActivity;

    const shellObserver = shellHost
      ? new MutationObserver(syncActivity)
      : null;
    if (shellHost && shellObserver) {
      shellObserver.observe(shellHost, {
        attributes: true,
        attributeFilter: ["data-active"],
      });
    }

    const nextPageObserver = nextPageSibling
      ? new MutationObserver(syncActivity)
      : null;
    if (nextPageSibling && nextPageObserver) {
      nextPageObserver.observe(nextPageSibling, {
        attributes: true,
        attributeFilter: ["data-active"],
      });
    }

    const hostSectionObserver =
      skillsHost || projectsHost || connectHost
        ? new MutationObserver(syncActivity)
        : null;
    if (skillsHost && hostSectionObserver) {
      hostSectionObserver.observe(skillsHost, {
        attributes: true,
        attributeFilter: ["data-active"],
      });
    }
    if (projectsHost && hostSectionObserver) {
      hostSectionObserver.observe(projectsHost, {
        attributes: true,
        attributeFilter: ["data-active"],
      });
    }
    if (connectHost && hostSectionObserver) {
      hostSectionObserver.observe(connectHost, {
        attributes: true,
        attributeFilter: ["data-active"],
      });
    }

    const sight = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      syncActivity();
    });
    sight.observe(el);

    const onVisibility = () => {
      syncActivity();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const resize = new ResizeObserver(measure);
    resize.observe(el);

    let recheck = 0;
    const copy = new MutationObserver(() => {
      if (!recheck) {
        recheck = requestAnimationFrame(() => {
          recheck = 0;
          measureText();
        });
      }
    });
    copy.observe(el.parentElement ?? document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["data-revealed"],
    });

    const theme = new MutationObserver(readTheme);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });

    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", readTheme);
    measure();
    document.fonts?.ready.then(measureText).catch(() => {});
    syncActivity();

    return () => {
      syncActivityRef.current = null;
      sight.disconnect();
      resize.disconnect();
      copy.disconnect();
      shellObserver?.disconnect();
      nextPageObserver?.disconnect();
      hostSectionObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      cancelAnimationFrame(recheck);
      theme.disconnect();
      scheme.removeEventListener("change", readTheme);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pending);
      clearTimeout(beat);
      if (listenersBound) {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("scroll", onScroll);
        scrollHost?.removeEventListener("scroll", onScroll);
        shellHost?.removeEventListener("burin:scroll-depth", onBurinDepth);
      }
    };
  }, [cell, reach, ambient, maxLit, avoid, density, skipIntro]);

  return (
    <div
      ref={box}
      aria-hidden
      data-slot="grid-pulse"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className,
      )}
      style={
        {
          "--grid-pulse-cell": `${cell}px`,
          backgroundImage:
            "linear-gradient(to right, var(--grid-pulse-line) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-pulse-line) 1px, transparent 1px)",
          backgroundSize: "var(--grid-pulse-cell) var(--grid-pulse-cell)",
          maskImage: "var(--grid-pulse-mask)",
          WebkitMaskImage: "var(--grid-pulse-mask)",
          ...style,
        } as React.CSSProperties
      }
      {...props}
    >
      <canvas ref={canvas} className="absolute inset-0 size-full" />
    </div>
  );
}
