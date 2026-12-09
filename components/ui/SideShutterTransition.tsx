"use client";

import {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { readCssDurationMs } from "@/components/ui/PixelSkillsBanner";
import { ProgressLoaderReadout } from "@/components/ui/RouteProgressLoader";

export type ShutterDirection = "forward" | "reverse";
type ShutterPhase = "idle" | "closing" | "loading" | "opening";

interface SideShutterContextValue {
  navigateWithShutter: (href: string, direction?: ShutterDirection) => void;
  isTransitioning: boolean;
}

const SideShutterContext = createContext<SideShutterContextValue | null>(null);

function ShutterPathWatcher({
  onPathChange,
}: {
  onPathChange: (pathname: string) => void;
}) {
  const pathname = usePathname();

  useEffect(() => {
    onPathChange(pathname);
  }, [pathname, onPathChange]);

  return null;
}

/**
 * Reusable 2-shutter horizontal wipe transition + route progress readout:
 * 1) Shutter 1 closes (`phase="closing"`),
 * 2) Pauses briefly on the covered screen showing the exact `x%` + pink progress bar
 *    loader (`phase="loading"`) while the target route/data resolves,
 * 3) Shutter 2 sweeps open (`phase="opening"`) to reveal the settled destination page.
 */
export function SideShutterProvider({ children }: { children: ReactNode }) {
  const router = useRouter();

  const [phase, setPhase] = useState<ShutterPhase>("idle");
  const [direction, setDirection] = useState<ShutterDirection>("forward");
  const pendingPathRef = useRef<string | null>(null);
  const currentPathRef = useRef<string>("/");
  const isRouteReadyRef = useRef(false);
  const minHoldDoneRef = useRef(false);
  const isOpeningScheduledRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleOpen = useCallback(() => {
    if (isOpeningScheduledRef.current) return;
    isOpeningScheduledRef.current = true;
    clearTimers();

    const styles = getComputedStyle(document.documentElement);
    const revealMs = readCssDurationMs(styles, "--shutter-reveal-ms", 340) + 60;
    setPhase("opening");

    const doneId = window.setTimeout(() => {
      pendingPathRef.current = null;
      isRouteReadyRef.current = false;
      minHoldDoneRef.current = false;
      isOpeningScheduledRef.current = false;
      setPhase("idle");
    }, revealMs);
    timersRef.current.push(doneId);
  }, [clearTimers]);

  const handlePathChange = useCallback(
    (pathname: string) => {
      currentPathRef.current = pathname;
      if (!pendingPathRef.current) return;
      const cleanTarget = pendingPathRef.current.split(/[?#]/)[0] || "/";
      if (pathname === cleanTarget) {
        isRouteReadyRef.current = true;
      }
    },
    [],
  );

  // Smooth x% -> 100% progress bar animation while covered in phase === "loading"
  useEffect(() => {
    if (phase !== "loading") return;

    let rafId = 0;
    let settleBeatId: number | null = null;
    let display = 8;
    let lastMs = performance.now();

    const setReadout = (value: number) => {
      const clamped = Math.min(100, Math.max(0, Math.round(value)));
      if (textRef.current) textRef.current.textContent = `${clamped}%`;
      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${clamped / 100})`;
      }
    };

    setReadout(display);

    const tick = (nowMs: number) => {
      const dtRatio = Math.min(3, Math.max(0.5, (nowMs - lastMs) / 16.67));
      lastMs = nowMs;

      const target =
        isRouteReadyRef.current && minHoldDoneRef.current ? 100 : 92;
      const stepFactor =
        isRouteReadyRef.current && minHoldDoneRef.current ? 0.34 : 0.14;
      const minStep =
        (isRouteReadyRef.current && minHoldDoneRef.current ? 4.2 : 1.1) *
        dtRatio;

      if (display < target) {
        display = Math.min(
          target,
          display + Math.max(minStep, (target - display) * stepFactor * dtRatio),
        );
      }

      setReadout(display);

      if (
        isRouteReadyRef.current &&
        minHoldDoneRef.current &&
        Math.round(display) >= 100
      ) {
        rafId = 0;
        settleBeatId = window.setTimeout(() => {
          settleBeatId = null;
          scheduleOpen();
        }, 70);
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (settleBeatId !== null) window.clearTimeout(settleBeatId);
    };
  }, [phase, scheduleOpen]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const navigateWithShutter = useCallback(
    (href: string, dir: ShutterDirection = "forward") => {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      if (reduced) {
        router.push(href, { scroll: false });
        return;
      }

      clearTimers();
      router.prefetch(href);

      const cleanTarget = href.split(/[?#]/)[0] || "/";
      pendingPathRef.current = href;
      isRouteReadyRef.current = currentPathRef.current === cleanTarget;
      minHoldDoneRef.current = false;
      isOpeningScheduledRef.current = false;
      setDirection(dir);
      setPhase("closing");

      const styles = getComputedStyle(document.documentElement);
      const closeMs = readCssDurationMs(styles, "--shutter-wipe-ms", 320);
      const holdMs = readCssDurationMs(styles, "--shutter-loader-hold-ms", 160);

      const enterLoadingId = window.setTimeout(() => {
        setPhase("loading");
        router.push(href, { scroll: false });

        const minHoldId = window.setTimeout(() => {
          minHoldDoneRef.current = true;
        }, holdMs);

        const safetyId = window.setTimeout(() => {
          isRouteReadyRef.current = true;
          minHoldDoneRef.current = true;
        }, 1100);

        timersRef.current.push(minHoldId, safetyId);
      }, closeMs);

      timersRef.current.push(enterLoadingId);
    },
    [clearTimers, router],
  );

  return (
    <SideShutterContext.Provider
      value={{
        navigateWithShutter,
        isTransitioning: phase !== "idle",
      }}
    >
      <Suspense fallback={null}>
        <ShutterPathWatcher onPathChange={handlePathChange} />
      </Suspense>

      {children}

      <div
        data-side-shutter
        data-shutter-phase={phase}
        data-shutter-dir={direction}
        data-shutter-active={
          phase === "closing" || phase === "loading" ? "true" : "false"
        }
        aria-hidden={phase !== "loading"}
        className="side-shutter-overlay"
      >
        <div className="side-shutter-layer side-shutter-pink" />
        <div className="side-shutter-layer side-shutter-black">
          <div
            data-shutter-loader
            data-visible={phase === "loading" ? "true" : "false"}
            role="status"
            aria-live="polite"
            aria-label="Transitioning view"
            className="shutter-loader-stage"
          >
            <ProgressLoaderReadout
              initialPercent={0}
              textRef={textRef}
              fillRef={fillRef}
            />
          </div>
        </div>
      </div>
    </SideShutterContext.Provider>
  );
}

/**
 * Access horizontal side-shutter navigation helper with safe fallback.
 */
export function useSideShutter(): SideShutterContextValue {
  const ctx = useContext(SideShutterContext);
  const router = useRouter();
  if (ctx) return ctx;
  return {
    navigateWithShutter: (href: string) => router.push(href, { scroll: false }),
    isTransitioning: false,
  };
}
