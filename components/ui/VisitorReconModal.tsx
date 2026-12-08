"use client";

import { useEffect, useRef, useState } from "react";
import { readCssDurationMs } from "@/components/ui/PixelSkillsBanner";

interface NavigatorConnection {
  downlink?: number;
  effectiveType?: string;
}

interface NavigatorBrand {
  brand: string;
  version: string;
}

interface NavigatorUAData {
  brands?: NavigatorBrand[];
  platform?: string;
  getHighEntropyValues?: (
    hints: string[],
  ) => Promise<{ architecture?: string; platformVersion?: string }>;
}

interface BatteryManager {
  level: number;
  charging: boolean;
}

interface ExtendedNavigator extends Navigator {
  connection?: NavigatorConnection;
  userAgentData?: NavigatorUAData;
  getBattery?: () => Promise<BatteryManager>;
}

interface ReconTelemetry {
  location: string;
  ip: string;
  networkSpeed: string;
  browser: string;
  extensions: string;
  cpu: string;
  gpu: string;
  battery: string;
  connectedDevices: string;
  os: string;
}

export interface VisitorReconModalProps {
  open: boolean;
  onClose: () => void;
}

interface CachedIpGeo {
  ip: string;
  geo: string;
}

let cachedIpGeo: CachedIpGeo | null = null;

function detectBrowser(): string {
  const nav = navigator as ExtendedNavigator;
  const brands = nav.userAgentData?.brands?.filter(
    (b) => !/not[^a-z]*a[^a-z]*brand/i.test(b.brand),
  );
  if (brands && brands.length > 0) {
    const primary =
      brands.find((b) => !/chromium/i.test(b.brand)) ?? brands[0];
    return primary.version
      ? `${primary.brand} ${primary.version}`
      : primary.brand;
  }

  const ua = navigator.userAgent;
  const match =
    ua.match(/(Edg|Firefox|OPR|Chrome)\/([\d.]+)/) ??
    ua.match(/Version\/([\d.]+).*Safari/);
  if (match) {
    if (match[0].includes("Safari") && !match[1].startsWith("Chrome")) {
      return `Safari ${match[1]}`;
    }
    const name = match[1] === "Edg" ? "Edge" : match[1] === "OPR" ? "Opera" : match[1];
    return `${name} ${match[2]}`;
  }
  return "Unknown browser";
}

function detectOs(): string {
  const nav = navigator as ExtendedNavigator;
  if (nav.userAgentData?.platform) {
    return nav.userAgentData.platform;
  }
  const ua = navigator.userAgent;
  if (/Windows NT 10\.0/.test(ua)) return "Windows 10/11";
  if (/Windows/.test(ua)) return "Windows";
  if (/Mac OS X ([\d_]+)/.test(ua)) {
    const ver = ua.match(/Mac OS X ([\d_]+)/)?.[1]?.replace(/_/g, ".");
    return ver ? `macOS ${ver}` : "macOS";
  }
  if (/Android ([\d.]+)/.test(ua)) {
    return `Android ${ua.match(/Android ([\d.]+)/)?.[1] ?? ""}`.trim();
  }
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS";
  if (/Linux/.test(ua)) return "Linux";
  return navigator.platform || "Unknown OS";
}

function detectNetworkSpeed(): string {
  const nav = navigator as ExtendedNavigator;
  const conn = nav.connection;
  if (conn && typeof conn.downlink === "number" && Number.isFinite(conn.downlink)) {
    const typeLabel = conn.effectiveType ? ` (${conn.effectiveType})` : "";
    return `${conn.downlink} Mbps${typeLabel}`;
  }

  const entries = performance.getEntriesByType(
    "resource",
  ) as PerformanceResourceTiming[];
  let bestMbps = 0;
  for (const entry of entries) {
    if (entry.transferSize > 1024 && entry.duration > 4) {
      const mbps = (entry.transferSize * 8) / (entry.duration * 1000);
      if (mbps > bestMbps) bestMbps = mbps;
    }
  }
  if (bestMbps > 0) {
    return `~${bestMbps.toFixed(1)} Mbps (resource timing)`;
  }
  return "restricted by browser";
}

function detectExtensions(): string {
  const win = window as unknown as Record<string, unknown>;
  let count = 0;
  if (win.__REACT_DEVTOOLS_GLOBAL_HOOK__) count += 1;
  if (win.__REDUX_DEVTOOLS_EXTENSION__) count += 1;
  if (win.ethereum) count += 1;

  const entries = performance.getEntriesByType("resource");
  const seenOrigins = new Set<string>();
  for (const entry of entries) {
    if (
      entry.name.startsWith("chrome-extension://") ||
      entry.name.startsWith("moz-extension://")
    ) {
      seenOrigins.add(entry.name.slice(0, entry.name.indexOf("/", 19)));
    }
  }
  count += seenOrigins.size;
  return `${count} detected (sandbox-restricted)`;
}

function detectGpu(): string {
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl") ??
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) return "unavailable (WebGL blocked)";

    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = debugInfo
      ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return typeof renderer === "string" && renderer.trim().length > 0
      ? renderer.trim()
      : "unavailable (WebGL masked)";
  } catch {
    return "unavailable (WebGL blocked)";
  }
}

function formatBaseTelemetry(): ReconTelemetry {
  const nav = navigator as ExtendedNavigator;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const cores = navigator.hardwareConcurrency;
  const basePath = `${window.location.host}${window.location.pathname}`;
  const locationText = cachedIpGeo?.geo
    ? `${basePath} (${cachedIpGeo.geo} · ${tz})`
    : `${basePath} (${tz})`;
  return {
    location: locationText,
    ip: cachedIpGeo?.ip ?? "probing...",
    networkSpeed: detectNetworkSpeed(),
    browser: detectBrowser(),
    extensions: detectExtensions(),
    cpu:
      typeof cores === "number" && cores > 0
        ? `${cores} logical cores`
        : "restricted by browser",
    gpu: detectGpu(),
    battery: typeof nav.getBattery === "function" ? "probing..." : "N/A (API restricted)",
    connectedDevices: "1 active host (LAN scan blocked by browser sandbox)",
    os: detectOs(),
  };
}

/**
 * macOS-styled bash terminal Easter egg triggered by the Page 1 bio card,
 * displaying real client-side environment, hardware, and network probes.
 */
export function VisitorReconModal({ open, onClose }: VisitorReconModalProps) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);
  const [telemetry, setTelemetry] = useState<ReconTelemetry | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);

  // Sync mount/unmount lifecycle so Apple swoosh enter & exit transitions complete cleanly
  useEffect(() => {
    if (open) {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      let raf1 = 0;
      let raf2 = 0;
      const timer = window.setTimeout(() => {
        setRendered(true);
        setTelemetry(formatBaseTelemetry());
        if (reduced) {
          setVisible(true);
        } else {
          // Commit closed state on first paint before applying data-open="true" swoosh
          raf1 = window.requestAnimationFrame(() => {
            raf2 = window.requestAnimationFrame(() => setVisible(true));
          });
        }
      }, 0);
      return () => {
        window.clearTimeout(timer);
        if (raf1) window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }

    const styles = getComputedStyle(document.documentElement);
    const exitMs = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : readCssDurationMs(styles, "--terminal-swoosh-close-ms", 210);
    const hideTimer = window.setTimeout(() => setVisible(false), 0);
    const unmountTimer = window.setTimeout(() => setRendered(false), exitMs);
    return () => {
      window.clearTimeout(hideTimer);
      window.clearTimeout(unmountTimer);
    };
  }, [open]);

  // Lock page scrolling & isolate wheel/touchmove propagation while modal is open
  useEffect(() => {
    if (!open) return;

    const html = document.documentElement;
    const body = document.body;
    const scrollbarWidth = window.innerWidth - html.clientWidth;

    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevHtmlPaddingRight = html.style.paddingRight;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevBodyPaddingRight = body.style.paddingRight;

    const computedBodyPad = parseFloat(getComputedStyle(body).paddingRight) || 0;
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${computedBodyPad + scrollbarWidth}px`;
    }

    const shouldBlockScrollEvent = (event: WheelEvent | TouchEvent) => {
      const target = event.target;
      const winEl = windowRef.current;
      const scrollEl = scrollBodyRef.current;
      if (!(target instanceof Node) || !winEl?.contains(target)) {
        return true;
      }
      if (!scrollEl?.contains(target)) {
        return true;
      }
      const canScroll = scrollEl.scrollHeight > scrollEl.clientHeight + 1;
      if (!canScroll) {
        return true;
      }
      if ("deltaY" in event) {
        const atTop = scrollEl.scrollTop <= 0 && event.deltaY < 0;
        const atBottom =
          scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1 &&
          event.deltaY > 0;
        if (atTop || atBottom) return true;
      }
      return false;
    };

    const onWheel = (event: WheelEvent) => {
      if (shouldBlockScrollEvent(event)) {
        event.preventDefault();
      }
    };

    const onTouchMove = (event: TouchEvent) => {
      if (shouldBlockScrollEvent(event)) {
        event.preventDefault();
      }
    };

    const scrollKeys = new Set([
      "ArrowUp",
      "ArrowDown",
      "PageUp",
      "PageDown",
      "Home",
      "End",
      " ",
    ]);
    const onScrollKeyDown = (event: KeyboardEvent) => {
      if (!scrollKeys.has(event.key)) return;
      if (
        event.key === " " &&
        event.target instanceof Element &&
        event.target.closest("button, a, input, textarea, select")
      ) {
        return;
      }
      event.preventDefault();
    };

    window.addEventListener("wheel", onWheel, { passive: false, capture: true });
    window.addEventListener("touchmove", onTouchMove, {
      passive: false,
      capture: true,
    });
    window.addEventListener("keydown", onScrollKeyDown, { capture: true });

    return () => {
      window.removeEventListener("wheel", onWheel, { capture: true });
      window.removeEventListener("touchmove", onTouchMove, { capture: true });
      window.removeEventListener("keydown", onScrollKeyDown, { capture: true });
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      html.style.paddingRight = prevHtmlPaddingRight;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      body.style.paddingRight = prevBodyPaddingRight;
    };
  }, [open]);

  // Run asynchronous client-side probes on open and cancel cleanly on close
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 2500);
    const nav = navigator as ExtendedNavigator;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    // High-entropy CPU architecture & OS platform version if granted
    if (nav.userAgentData?.getHighEntropyValues) {
      nav.userAgentData
        .getHighEntropyValues(["architecture", "platformVersion"])
        .then((vals) => {
          if (cancelled) return;
          setTelemetry((prev) => {
            if (!prev) return prev;
            const cores = navigator.hardwareConcurrency;
            const archSuffix = vals.architecture ? ` (${vals.architecture})` : "";
            const nextCpu =
              typeof cores === "number" && cores > 0
                ? `${cores} logical cores${archSuffix}`
                : prev.cpu;
            const plat = nav.userAgentData?.platform ?? prev.os;
            const ver =
              vals.platformVersion && vals.platformVersion !== "0.0.0"
                ? ` ${vals.platformVersion}`
                : "";
            return { ...prev, cpu: nextCpu, os: `${plat}${ver}` };
          });
        })
        .catch(() => {});
    }

    // Battery probe
    if (typeof nav.getBattery === "function") {
      nav
        .getBattery()
        .then((bat) => {
          if (cancelled) return;
          const pct = Math.round(bat.level * 100);
          const state = bat.charging ? "charging" : "discharging";
          setTelemetry((prev) =>
            prev ? { ...prev, battery: `${pct}% (${state})` } : prev,
          );
        })
        .catch(() => {
          if (!cancelled) {
            setTelemetry((prev) =>
              prev ? { ...prev, battery: "N/A (API restricted)" } : prev,
            );
          }
        });
    }

    // WebRTC host candidate count probe (honest LAN sandbox boundary)
    if (typeof window.RTCPeerConnection === "function") {
      try {
        const pc = new RTCPeerConnection({ iceServers: [] });
        const hosts = new Set<string>();
        pc.createDataChannel("probe");
        pc.onicecandidate = (ev) => {
          if (!ev.candidate?.candidate) return;
          const addr = ev.candidate.candidate.split(" ")[4];
          if (addr) hosts.add(addr);
        };
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .catch(() => {});
        const rtcTimer = window.setTimeout(() => {
          pc.close();
          if (!cancelled && hosts.size > 0) {
            const label = hosts.size === 1 ? "active host" : "active hosts";
            setTelemetry((prev) =>
              prev
                ? {
                    ...prev,
                    connectedDevices: `${hosts.size} ${label} (LAN scan blocked by browser sandbox)`,
                  }
                : prev,
            );
          }
        }, 700);
        const abortRtc = () => {
          window.clearTimeout(rtcTimer);
          pc.close();
        };
        controller.signal.addEventListener("abort", abortRtc, { once: true });
      } catch {
        // Keep sandbox default message
      }
    }

    // Public IP & coarse geolocation probe (session-cached to avoid external API 429 bursts)
    const fetchIp = async () => {
      if (cachedIpGeo) return;
      try {
        const res = await fetch("https://ipapi.co/json/", {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (res.ok) {
          const data = (await res.json()) as {
            ip?: string;
            city?: string;
            country_name?: string;
          };
          if (!cancelled && data.ip) {
            const geo = [data.city, data.country_name]
              .filter(Boolean)
              .join(", ");
            cachedIpGeo = { ip: data.ip, geo };
            setTelemetry((prev) =>
              prev
                ? {
                    ...prev,
                    ip: data.ip!,
                    location: geo
                      ? `${window.location.host}${window.location.pathname} (${geo} · ${tz})`
                      : prev.location,
                  }
                : prev,
            );
            return;
          }
        }
      } catch {
        // Fall through to secondary IP lookup
      }

      try {
        const res = await fetch("https://api.ipify.org?format=json", {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (res.ok) {
          const data = (await res.json()) as { ip?: string };
          if (!cancelled && data.ip) {
            cachedIpGeo = { ip: data.ip, geo: "" };
            setTelemetry((prev) => (prev ? { ...prev, ip: data.ip! } : prev));
            return;
          }
        }
      } catch {
        // Ignored; masked fallback applied below
      }

      if (!cancelled) {
        setTelemetry((prev) =>
          prev ? { ...prev, ip: "masked / blocked" } : prev,
        );
      }
    };
    fetchIp();

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      window.clearTimeout(focusTimer);
      controller.abort();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!rendered) return null;

  const data = telemetry;

  return (
    <div
      data-visitor-recon-modal
      data-open={visible ? "true" : "false"}
      role="dialog"
      aria-modal="true"
      aria-label="Visitor environment terminal"
      onClick={onClose}
      className="terminal-easter-backdrop"
    >
      <div
        ref={windowRef}
        data-visitor-recon-window
        onClick={(event) => event.stopPropagation()}
        className="terminal-easter-window font-mono"
      >
        <div className="flex items-center justify-between border-b border-[var(--terminal-easter-border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              ref={closeBtnRef}
              type="button"
              data-recon-close
              aria-label="Close terminal"
              onClick={onClose}
              className="size-3 rounded-full bg-[var(--terminal-dot-red)] transition-opacity duration-150 hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
            />
            <span
              aria-hidden="true"
              className="size-3 rounded-full bg-[var(--terminal-dot-yellow)]"
            />
            <span
              aria-hidden="true"
              className="size-3 rounded-full bg-[var(--terminal-dot-green)]"
            />
          </div>
          <span className="font-mono text-xs text-[var(--terminal-easter-muted)]">
            bash
          </span>
        </div>

        <div
          ref={scrollBodyRef}
          data-terminal-scroll-body
          className="overflow-y-auto px-5 py-4 text-xs sm:text-sm leading-relaxed"
        >
          <p className="mb-3">
            <span className="text-[var(--terminal-prompt-green)]">$</span>{" "}
            <span>./recon --visitor</span>
          </p>

          <div className="space-y-1 text-[var(--terminal-easter-fg)]">
            <p className="text-[var(--terminal-easter-muted)]">
              Be Careful where you visit;
            </p>
            <p>
              <span className="text-[var(--terminal-prompt-green)]">$</span>{" "}
              you are at{" "}
              <span data-recon-field="location" data-recon-var>
                {data?.location ?? "..."}
              </span>
            </p>
            <p>
              <span className="text-[var(--terminal-prompt-green)]">$</span>{" "}
              your ip is{" "}
              <span data-recon-field="ip" data-recon-var>
                {data?.ip ?? "..."}
              </span>
            </p>
            <p>
              <span className="text-[var(--terminal-prompt-green)]">$</span>{" "}
              your Network speed{" "}
              <span data-recon-field="networkSpeed" data-recon-var>
                {data?.networkSpeed ?? "..."}
              </span>
            </p>
            <p>
              <span className="text-[var(--terminal-prompt-green)]">$</span>{" "}
              you are using{" "}
              <span data-recon-field="browser" data-recon-var>
                {data?.browser ?? "..."}
              </span>
            </p>
            <p>
              <span className="text-[var(--terminal-prompt-green)]">$</span>{" "}
              you have{" "}
              <span data-recon-field="extensions" data-recon-var>
                {data?.extensions ?? "..."}
              </span>{" "}
              browser extensions
            </p>
            <p className="pt-1 text-[var(--terminal-easter-muted)]">
              your hardware :
            </p>
            <p className="pl-3">
              <span className="text-[var(--terminal-prompt-green)]">CPU</span> :{" "}
              <span data-recon-field="cpu" data-recon-var>
                {data?.cpu ?? "..."}
              </span>
            </p>
            <p className="pl-3">
              <span className="text-[var(--terminal-prompt-green)]">GPU</span> :{" "}
              <span data-recon-field="gpu" data-recon-var>
                {data?.gpu ?? "..."}
              </span>
            </p>
            <p className="pl-3">
              <span className="text-[var(--terminal-prompt-green)]">
                BATTERY
              </span>{" "}
              :{" "}
              <span data-recon-field="battery" data-recon-var>
                {data?.battery ?? "..."}
              </span>
            </p>
            <p className="pt-1">
              <span className="text-[var(--terminal-prompt-green)]">$</span>{" "}
              devices connected : no of connected devices in ur net{" "}
              <span data-recon-field="connectedDevices" data-recon-var>
                {data?.connectedDevices ?? "..."}
              </span>
            </p>
            <p>
              <span className="text-[var(--terminal-prompt-green)]">$</span>{" "}
              you are using{" "}
              <span data-recon-field="os" data-recon-var>
                {data?.os ?? "..."}
              </span>
            </p>
          </div>

          <p className="mt-3">
            <span className="text-[var(--terminal-prompt-green)]">$</span>{" "}
            <span aria-hidden="true" className="terminal-cursor-block" />
          </p>
        </div>
      </div>
    </div>
  );
}

export default VisitorReconModal;
