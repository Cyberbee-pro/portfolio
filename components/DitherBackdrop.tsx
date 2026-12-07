"use client";

import { useEffect, useRef } from "react";

// 4x4 ordered Bayer threshold matrix normalized to 0..15
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const DOT_TOKEN_NAMES = [
  "--dither-dot-1",
  "--dither-dot-2",
  "--dither-dot-3",
  "--dither-dot-4",
] as const;

/**
 * Renders a crisp static ordered Bayer dither dot field on mount/resize
 * using colors resolved from app/globals.css CSS variables.
 */
export function DitherBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const rootStyles = getComputedStyle(document.documentElement);
    const bgCanvas = rootStyles.getPropertyValue("--bg-canvas").trim();
    const dotPalette = DOT_TOKEN_NAMES.map((name) =>
      rootStyles.getPropertyValue(name).trim()
    ).filter((value) => value.length > 0);

    if (!bgCanvas || dotPalette.length === 0) {
      return;
    }

    const renderDither = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) {
        return;
      }

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.fillStyle = bgCanvas;
      ctx.fillRect(0, 0, width, height);

      const step = 3;
      const dotSize = 2;
      const cols = Math.ceil(width / step);
      const rows = Math.ceil(height / step);

      for (let gy = 0; gy < rows; gy++) {
        const ny = gy / rows;
        for (let gx = 0; gx < cols; gx++) {
          const nx = gx / cols;

          // Subtle diagonal + edge wave field keeping center calm for typography
          const waveA = Math.sin(nx * 5.2 + ny * 3.1) * 0.5 + 0.5;
          const waveB = Math.cos(nx * 2.4 - ny * 4.6) * 0.5 + 0.5;
          const dx = nx - 0.45;
          const dy = ny - 0.48;
          const edgeBias = Math.min(1, Math.hypot(dx * 1.1, dy * 1.25) * 1.15);

          const field = waveA * 0.42 + waveB * 0.28 + edgeBias * 0.45;
          const threshold = (BAYER_4X4[gy & 3][gx & 3] + 0.5) / 16;

          if (field > 0.64 && field - 0.58 > threshold * 0.42) {
            const intensity = Math.min(
              dotPalette.length - 1,
              Math.floor(((field - 0.64) / 0.5) * dotPalette.length)
            );
            ctx.fillStyle = dotPalette[intensity];
            ctx.fillRect(gx * step, gy * step, dotSize, dotSize);
          }
        }
      }
    };

    renderDither();

    const observer = new ResizeObserver(() => {
      renderDither();
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full [image-rendering:pixelated]"
    />
  );
}
