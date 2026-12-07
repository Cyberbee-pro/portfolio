/**
 * Shared GlyphSwell canvas atlas and radial swell renderer used by both
 * the full-viewport <GlyphSwell> component and the 3D CRT CanvasTexture.
 */

export interface GlyphSwellTokens {
  bg: string;
  ink: string;
  crest: string;
  cell: number;
}

export interface GlyphSwellEngineOptions {
  canvas: HTMLCanvasElement;
  ramp?: string;
  colors?: [string, string, string];
  cell?: number;
  dpr?: number;
  coarse?: boolean;
  fillBackground?: boolean;
}

type Swell = { x: number; y: number; t: number; a: number };

export function readGlyphSwellTokens(overrides?: {
  colors?: [string, string, string];
  cell?: number;
}): GlyphSwellTokens {
  const styles = getComputedStyle(document.documentElement);
  const bg =
    overrides?.colors?.[0] ?? styles.getPropertyValue("--glyph-bg").trim();
  const ink =
    overrides?.colors?.[1] ?? styles.getPropertyValue("--glyph-ink").trim();
  const crest =
    overrides?.colors?.[2] ?? styles.getPropertyValue("--glyph-crest").trim();
  const tokenCell =
    Number.parseFloat(styles.getPropertyValue("--glyph-cell").trim()) || 15;

  return {
    bg,
    ink,
    crest,
    cell: overrides?.cell ?? tokenCell,
  };
}

export interface GlyphSwellEngine {
  readonly size: number;
  readonly tokens: GlyphSwellTokens;
  resize: (widthPx: number, heightPx: number) => boolean;
  repaintAtlas: () => void;
  frame: (t: number) => void;
  renderStaticReduced: () => void;
  stepLive: (nowMs: number, minIntervalMs: number) => boolean;
  triggerMove: (xPx: number, yPx: number) => void;
  triggerDown: (xPx: number, yPx: number) => void;
  dispose: () => void;
}

export function createGlyphSwellEngine({
  canvas,
  ramp = "·:-+=*#",
  colors,
  cell,
  dpr = 1,
  coarse = false,
  fillBackground = false,
}: GlyphSwellEngineOptions): GlyphSwellEngine | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return null;
  }

  const tokens = readGlyphSwellTokens({ colors, cell });
  const size = Math.max(4, coarse ? Math.round(tokens.cell * 0.85) : tokens.cell);
  const L = Math.max(1, ramp.length);

  const atlas = document.createElement("canvas");
  const S = Math.ceil(size * dpr);
  atlas.width = S * L;
  atlas.height = S * 2;
  const atlasCtx = atlas.getContext("2d");
  if (!atlasCtx) {
    return null;
  }

  const repaintAtlas = () => {
    atlasCtx.clearRect(0, 0, atlas.width, atlas.height);
    atlasCtx.textAlign = "center";
    atlasCtx.textBaseline = "middle";
    atlasCtx.font = `500 ${Math.round(size * 0.82 * dpr)}px "Geist Mono", "JetBrains Mono", ui-monospace, monospace`;
    [tokens.ink, tokens.crest].forEach((c, row) => {
      atlasCtx.fillStyle = c;
      for (let i = 0; i < L; i++) {
        atlasCtx.fillText(ramp[i], i * S + S / 2, row * S + S / 2 + dpr * 0.5);
      }
    });
  };
  repaintAtlas();

  let W = 0;
  let H = 0;
  let cols = 0;
  let rows = 0;
  let lastStepMs = 0;
  let lastIdle = 0;
  let lastSpawn = 0;
  let lastCell = -1;
  const swells: Swell[] = [];
  const t0 = performance.now();
  const nowSec = () => (performance.now() - t0) / 1000;

  const resize = (widthPx: number, heightPx: number) => {
    if (widthPx === W && heightPx === H) {
      return false;
    }
    W = widthPx;
    H = heightPx;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    cols = Math.ceil(W / size) + 1;
    rows = Math.ceil(H / size) + 1;
    return true;
  };

  const frame = (t: number) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (fillBackground) {
      ctx.fillStyle = tokens.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    while (swells.length && t - swells[0].t > 6) {
      swells.shift();
    }
    const ox = ((W - (cols - 1) * size) / 2) * dpr;
    const oy = ((H - (rows - 1) * size) / 2) * dpr;

    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let v =
          0.06 +
          0.05 * Math.sin(i * 0.37 + t * 0.6) * Math.sin(j * 0.29 - t * 0.45);
        for (const s of swells) {
          const age = t - s.t;
          const d = Math.hypot(i - s.x, j - s.y);
          const front = age * 17;
          const band = Math.exp(-((d - front) ** 2) / 8);
          if (band < 0.01) {
            continue;
          }
          v += (s.a * band * Math.exp(-age * 0.55)) / (1 + d * 0.015);
        }
        if (v < 0.035) {
          continue;
        }
        const lv = Math.min(L - 1, Math.floor(v * L * 1.05));
        const crest = v > 0.8 ? 1 : 0;
        ctx.globalAlpha = Math.min(1, 0.2 + v * 1.15);
        ctx.drawImage(
          atlas,
          lv * S,
          crest * S,
          S,
          S,
          ox + i * size * dpr - S / 2,
          oy + j * size * dpr - S / 2,
          S,
          S
        );
      }
    }
    ctx.globalAlpha = 1;
  };

  const renderStaticReduced = () => {
    swells.length = 0;
    swells.push(
      { x: cols * 0.35, y: rows * 0.45, t: 0, a: 1.1 },
      { x: cols * 0.75, y: rows * 0.3, t: 0.6, a: 0.8 }
    );
    frame(1.4);
  };

  const stepLive = (nowMs: number, minIntervalMs: number) => {
    if (nowMs - lastStepMs < minIntervalMs) {
      return false;
    }
    lastStepMs = nowMs;
    const t = nowSec();
    if (t - lastIdle > 1.9 && t - lastSpawn > 1.2) {
      lastIdle = t;
      swells.push({
        x: Math.random() * cols,
        y: Math.random() * rows,
        t,
        a: 0.7,
      });
    }
    frame(t);
    return true;
  };

  const triggerMove = (xPx: number, yPx: number) => {
    const cx = xPx / size;
    const cy = yPx / size;
    const id = Math.floor(cy) * 10000 + Math.floor(cx);
    const t = nowSec();
    if (id === lastCell || t - lastSpawn < 0.14) {
      return;
    }
    lastCell = id;
    lastSpawn = t;
    swells.push({ x: cx, y: cy, t, a: 0.8 });
    if (swells.length > 14) {
      swells.shift();
    }
  };

  const triggerDown = (xPx: number, yPx: number) => {
    const cx = xPx / size;
    const cy = yPx / size;
    const t = nowSec();
    swells.push({ x: cx, y: cy, t, a: 1.6 });
    lastSpawn = t;
  };

  const dispose = () => {
    swells.length = 0;
    atlas.width = 0;
    atlas.height = 0;
  };

  return {
    size,
    tokens,
    resize,
    repaintAtlas,
    frame,
    renderStaticReduced,
    stepLive,
    triggerMove,
    triggerDown,
    dispose,
  };
}
