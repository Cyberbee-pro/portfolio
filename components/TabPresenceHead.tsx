"use client";

import { useEffect } from "react";

const ACTIVE_TITLE = "+hello there";
const AWAY_TITLE = "*Come back!!";
const BASE_ICON_SRC = "/assets/icon/Kurosaka.jpg";
const ICON_SIZE = 64;

type RgbTuple = [number, number, number];

function resolveCssColorRgb(cssColor: string): RgbTuple | null {
  if (!cssColor) {
    return null;
  }
  const probe = document.createElement("canvas");
  probe.width = 1;
  probe.height = 1;
  const ctx = probe.getContext("2d");
  if (!ctx) {
    return null;
  }
  ctx.fillStyle = cssColor;
  ctx.fillRect(0, 0, 1, 1);
  const data = ctx.getImageData(0, 0, 1, 1).data;
  return [data[0], data[1], data[2]];
}

function findArtworkCropBox(img: HTMLImageElement): {
  sx: number;
  sy: number;
  sSize: number;
} {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const fallbackSize = Math.min(w, h);
  const fallback = {
    sx: (w - fallbackSize) / 2,
    sy: (h - fallbackSize) / 2,
    sSize: fallbackSize,
  };

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = w;
  srcCanvas.height = h;
  const srcCtx = srcCanvas.getContext("2d", { willReadFrequently: true });
  if (!srcCtx) {
    return fallback;
  }

  srcCtx.drawImage(img, 0, 0);
  const { data } = srcCtx.getImageData(0, 0, w, h);

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const intensity = Math.max(data[idx], data[idx + 1], data[idx + 2]);
      if (intensity > 28) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return fallback;
  }

  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const maxSpan = Math.max(boxW, boxH);
  // Add ~6% breathing room on every side around the tight square artwork bounds
  const sSize = Math.ceil(maxSpan * 1.12);
  const cx = (minX + maxX + 1) / 2;
  const cy = (minY + maxY + 1) / 2;

  return {
    sx: cx - sSize / 2,
    sy: cy - sSize / 2,
    sSize,
  };
}

function renderTintedIcon(
  img: HTMLImageElement,
  crop: { sx: number; sy: number; sSize: number },
  targetRgb: RgbTuple
): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return null;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, ICON_SIZE, ICON_SIZE);

  const clampedSx = Math.max(0, crop.sx);
  const clampedSy = Math.max(0, crop.sy);
  const clampedEx = Math.min(img.naturalWidth, crop.sx + crop.sSize);
  const clampedEy = Math.min(img.naturalHeight, crop.sy + crop.sSize);
  const sw = Math.max(1, clampedEx - clampedSx);
  const sh = Math.max(1, clampedEy - clampedSy);
  const scale = ICON_SIZE / crop.sSize;

  ctx.drawImage(
    img,
    clampedSx,
    clampedSy,
    sw,
    sh,
    (clampedSx - crop.sx) * scale,
    (clampedSy - crop.sy) * scale,
    sw * scale,
    sh * scale
  );

  const imageData = ctx.getImageData(0, 0, ICON_SIZE, ICON_SIZE);
  const pixels = imageData.data;
  const [tr, tg, tb] = targetRgb;

  for (let i = 0; i < pixels.length; i += 4) {
    const strength = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) / 255;
    if (strength < 0.08) {
      pixels[i] = 0;
      pixels[i + 1] = 0;
      pixels[i + 2] = 0;
      pixels[i + 3] = 0;
    } else {
      const alpha = Math.min(1, Math.max(0, (strength - 0.08) / 0.5));
      pixels[i] = tr;
      pixels[i + 1] = tg;
      pixels[i + 2] = tb;
      pixels[i + 3] = Math.round(alpha * 255);
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}

function ensureHeadLink(rel: string): HTMLLinkElement {
  const existing = document.head.querySelector<HTMLLinkElement>(
    `link[rel="${rel}"]`
  );
  if (existing) {
    return existing;
  }
  const link = document.createElement("link");
  link.rel = rel;
  document.head.appendChild(link);
  return link;
}

function ensureThemeMeta(): HTMLMetaElement {
  const existing = document.head.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]'
  );
  if (existing) {
    return existing;
  }
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  document.head.appendChild(meta);
  return meta;
}

/**
 * Swaps document.title, borderless pixel-tinted <link rel="icon">, and <meta name="theme-color">
 * between active (+hello there / --accent-pink) and hidden (*Come back!! / --tab-away-red).
 */
export function TabPresenceHead() {
  useEffect(() => {
    let cancelled = false;
    let activeIconUrl: string | null = null;
    let awayIconUrl: string | null = null;

    const styles = getComputedStyle(document.documentElement);
    const activeColor = styles.getPropertyValue("--accent-pink").trim();
    const awayColor = styles.getPropertyValue("--tab-away-red").trim();
    const activeRgb = resolveCssColorRgb(activeColor);
    const awayRgb = resolveCssColorRgb(awayColor);

    const applyTabState = () => {
      const hidden =
        document.visibilityState === "hidden" || document.hidden;
      document.title = hidden ? AWAY_TITLE : ACTIVE_TITLE;

      const themeMeta = ensureThemeMeta();
      const nextTheme = hidden ? awayColor : activeColor;
      if (nextTheme) {
        themeMeta.content = nextTheme;
      }

      const nextIcon = hidden ? awayIconUrl : activeIconUrl;
      if (nextIcon) {
        const iconLink = ensureHeadLink("icon");
        iconLink.type = "image/png";
        iconLink.href = nextIcon;
      }
    };

    const img = new window.Image();
    img.onload = () => {
      if (cancelled) {
        return;
      }
      const crop = findArtworkCropBox(img);
      if (activeRgb) {
        activeIconUrl = renderTintedIcon(img, crop, activeRgb);
      }
      if (awayRgb) {
        awayIconUrl = renderTintedIcon(img, crop, awayRgb);
      }
      applyTabState();
    };
    img.src = BASE_ICON_SRC;

    applyTabState();
    document.addEventListener("visibilitychange", applyTabState);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", applyTabState);
    };
  }, []);

  return null;
}
