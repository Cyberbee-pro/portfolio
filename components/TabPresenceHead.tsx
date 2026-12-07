"use client";

import { useEffect } from "react";

const ACTIVE_TITLE = "+hello there";
const AWAY_TITLE = "*Come back!!";
const BASE_ICON_SRC = "/assets/icon/Kurosaka.jpg";
const ICON_SIZE = 64;

function renderAccentedFavicon(
  img: HTMLImageElement,
  accentColor: string,
  separatorColor: string
): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return null;
  }

  const border = 4;
  const innerSize = ICON_SIZE - border * 2;
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, ICON_SIZE, ICON_SIZE);
  ctx.drawImage(img, sx, sy, side, side, border, border, innerSize, innerSize);

  // Crisp bottom-right status badge for legibility at 16x16 tab scale
  const badgeSize = 14;
  const sep = 2;
  const bx = ICON_SIZE - badgeSize;
  const by = ICON_SIZE - badgeSize;
  ctx.fillStyle = separatorColor;
  ctx.fillRect(bx - sep, by - sep, badgeSize + sep, badgeSize + sep);
  ctx.fillStyle = accentColor;
  ctx.fillRect(bx, by, badgeSize, badgeSize);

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
 * Swaps document.title, <link rel="icon">, and <meta name="theme-color">
 * between active (+hello there / --accent-pink) and away (*Come back!! / --tab-away-red)
 * states using two pre-rendered 64x64 Kurosaka.jpg favicon data URLs.
 */
export function TabPresenceHead() {
  useEffect(() => {
    let cancelled = false;
    let activeIconUrl: string | null = null;
    let awayIconUrl: string | null = null;

    const styles = getComputedStyle(document.documentElement);
    const activeColor = styles.getPropertyValue("--accent-pink").trim();
    const awayColor = styles.getPropertyValue("--tab-away-red").trim();
    const separatorColor = styles.getPropertyValue("--bg-surface").trim();

    const applyTabState = () => {
      const hidden = document.hidden;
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
      if (activeColor) {
        activeIconUrl = renderAccentedFavicon(img, activeColor, separatorColor);
      }
      if (awayColor) {
        awayIconUrl = renderAccentedFavicon(img, awayColor, separatorColor);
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
