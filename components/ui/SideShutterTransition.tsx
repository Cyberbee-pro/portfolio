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
import {
  StripeShutter,
  getStripeShutterTotalMs,
} from "@/components/ui/StripeShutter";
import { parseStageHash } from "@/lib/stage-registry";

export type ShutterDirection = "forward" | "reverse";
type ShutterPhase = "idle" | "priming" | "closing" | "loading" | "opening";

interface SideShutterContextValue {
  navigateWithShutter: (href: string, direction?: ShutterDirection) => void;
  isTransitioning: boolean;
}

const SideShutterContext = createContext<SideShutterContextValue | null>(null);

function normalizePathname(raw: string): string {
  const clean = raw.split(/[?#]/)[0] || "/";
  try {
    return decodeURIComponent(clean);
  } catch {
    return clean;
  }
}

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
 * 1) Arms offscreen start position (`phase="priming"`) for at least one painted rAF frame,
 * 2) Shutter 1 closes (`phase="closing"`),
 * 3) Pauses on the covered screen showing the exact `x%` + pink progress bar
 *    loader (`phase="loading"`) while `router.push` & `usePathname()` settle,
 * 4) Shutter 2 sweeps open (`phase="opening"`) to reveal the settled destination page,
 *    then hides (`visibility: hidden`) in `phase="idle"`.
 */
export function SideShutterProvider({ children }: { children: ReactNode }) {
  const router = useRouter();

  const [phase, setPhase] = useState<ShutterPhase>("idle");
  const [direction, setDirection] = useState<ShutterDirection>("forward");
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<ShutterPhase>("idle");
  const pendingPathRef = useRef<string | null>(null);
  const currentPathRef = useRef<string>("/");
  const isRouteReadyRef = useRef(false);
  const minHoldDoneRef = useRef(false);
  const isOpeningScheduledRef = useRef(false);
  const reducedModeRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const rafsRef = useRef<number[]>([]);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);

  const setPhaseTracked = useCallback((next: ShutterPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    for (const id of rafsRef.current) {
      window.cancelAnimationFrame(id);
    }
    rafsRef.current = [];
  }, []);

  const setReadout = useCallback((value: number) => {
    const clamped = Math.min(100, Math.max(0, Math.round(value)));
    if (textRef.current) textRef.current.textContent = `${clamped}%`;
    if (fillRef.current) {
      fillRef.current.style.transform = `scaleX(${clamped / 100})`;
    }
  }, []);

  const scheduleOpen = useCallback(() => {
    if (isOpeningScheduledRef.current) return;
    isOpeningScheduledRef.current = true;
    clearTimers();

    const styles = getComputedStyle(document.documentElement);
    const totalRevealMs = reducedModeRef.current
      ? readCssDurationMs(styles, "--shutter-reduced-fade-ms", 120) + 20
      : getStripeShutterTotalMs(styles) + 40;

    setPhaseTracked("opening");

    const doneId = window.setTimeout(() => {
      pendingPathRef.current = null;
      isRouteReadyRef.current = false;
      minHoldDoneRef.current = false;
      isOpeningScheduledRef.current = false;
      reducedModeRef.current = false;
      setPhaseTracked("idle");
      window.dispatchEvent(new Event("portfolio:shutter-idle"));
    }, totalRevealMs);
    timersRef.current.push(doneId);
  }, [clearTimers, setPhaseTracked]);

  // Reset any in-flight route shutter on bfcache restore or browser Back/Forward
  useEffect(() => {
    const resetStuckShutter = () => {
      if (phaseRef.current === "idle") return;
      clearTimers();
      pendingPathRef.current = null;
      isRouteReadyRef.current = false;
      minHoldDoneRef.current = false;
      isOpeningScheduledRef.current = false;
      reducedModeRef.current = false;
      setPhaseTracked("idle");
      window.dispatchEvent(new Event("portfolio:shutter-idle"));
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) resetStuckShutter();
    };

    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("popstate", resetStuckShutter);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("popstate", resetStuckShutter);
    };
  }, [clearTimers, setPhaseTracked]);

  const handlePathChange = useCallback((pathname: string) => {
    const normalizedCurrent = normalizePathname(pathname);
    currentPathRef.current = normalizedCurrent;
    if (!pendingPathRef.current) return;
    if (normalizedCurrent === normalizePathname(pendingPathRef.current)) {
      isRouteReadyRef.current = true;
    }
  }, []);

  // Smooth x% -> 100% progress bar animation while covered in phase === "loading"
  useEffect(() => {
    if (phase !== "loading") return;

    if (reducedModeRef.current) {
      setReadout(100);
      let rafId = 0;
      const pollReady = () => {
        if (isRouteReadyRef.current && minHoldDoneRef.current) {
          scheduleOpen();
          return;
        }
        rafId = window.requestAnimationFrame(pollReady);
      };
      rafId = window.requestAnimationFrame(pollReady);
      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
      };
    }

    let rafId = 0;
    let settleBeatId: number | null = null;
    let display = 8;
    let lastMs = performance.now();

    setReadout(display);

    const tick = (nowMs: number) => {
      const dtRatio = Math.min(3, Math.max(0.5, (nowMs - lastMs) / 16.67));
      lastMs = nowMs;

      const ready = isRouteReadyRef.current && minHoldDoneRef.current;
      const target = ready ? 100 : 92;
      const stepFactor = ready ? 0.32 : 0.14;
      const minStep = (ready ? 4.0 : 1.1) * dtRatio;

      if (display < target) {
        display = Math.min(
          target,
          display + Math.max(minStep, (target - display) * stepFactor * dtRatio),
        );
      }

      setReadout(display);

      if (ready && Math.round(display) >= 100) {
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
  }, [phase, scheduleOpen, setReadout]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const navigateWithShutter = useCallback(
    (href: string, dir: ShutterDirection = "forward") => {
      if (phaseRef.current !== "idle") return;

      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      clearTimers();
      const cleanTarget = normalizePathname(href);
      const hashIdx = href.indexOf("#");
      const hashStage =
        hashIdx >= 0 ? parseStageHash(href.slice(hashIdx)) : null;

      router.prefetch(cleanTarget);

      if (hashStage) {
        try {
          window.sessionStorage.setItem("portfolio:return-target", hashStage);
        } catch {
          // Proceed cleanly even when storage is restricted
        }
      }

      pendingPathRef.current = href;
      isRouteReadyRef.current = currentPathRef.current === cleanTarget;
      minHoldDoneRef.current = false;
      isOpeningScheduledRef.current = false;
      reducedModeRef.current = reduced;

      const navigateTarget = () => {
        if (currentPathRef.current === cleanTarget && hashStage) {
          try {
            window.sessionStorage.removeItem("portfolio:return-target");
            window.history.replaceState(null, "", `#${hashStage}`);
          } catch {
            // Ignore restricted history contexts
          }
          window.dispatchEvent(new HashChangeEvent("hashchange"));
          isRouteReadyRef.current = true;
          return;
        }
        router.push(href, { scroll: false });
      };

      const styles = getComputedStyle(document.documentElement);

      if (reduced) {
        const fadeMs = readCssDurationMs(styles, "--shutter-reduced-fade-ms", 120);
        setReadout(100);
        setDirection(dir);
        setPhaseTracked("closing");

        const enterLoadingId = window.setTimeout(() => {
          setPhaseTracked("loading");
          navigateTarget();

          const minHoldId = window.setTimeout(() => {
            minHoldDoneRef.current = true;
          }, 40);

          const safetyId = window.setTimeout(() => {
            isRouteReadyRef.current = true;
            minHoldDoneRef.current = true;
          }, 900);

          timersRef.current.push(minHoldId, safetyId);
        }, fadeMs);

        timersRef.current.push(enterLoadingId);
        return;
      }

      const closeTotalMs = getStripeShutterTotalMs(styles);
      const holdMs = readCssDurationMs(styles, "--shutter-loader-hold-ms", 220);

      setReadout(0);
      setDirection(dir);
      setPhaseTracked("priming");

      // Wait at least one painted frame at the start position before wiping
      const raf1 = window.requestAnimationFrame(() => {
        overlayRef.current?.getBoundingClientRect();
        const raf2 = window.requestAnimationFrame(() => {
          setPhaseTracked("closing");

          const enterLoadingId = window.setTimeout(() => {
            setPhaseTracked("loading");
            navigateTarget();

            const minHoldId = window.setTimeout(() => {
              minHoldDoneRef.current = true;
            }, holdMs);

            const safetyId = window.setTimeout(() => {
              isRouteReadyRef.current = true;
              minHoldDoneRef.current = true;
            }, 1300);

            timersRef.current.push(minHoldId, safetyId);
          }, closeTotalMs);

          timersRef.current.push(enterLoadingId);
        });
        rafsRef.current.push(raf2);
      });
      rafsRef.current.push(raf1);
    },
    [clearTimers, router, setPhaseTracked, setReadout],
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

      <StripeShutter
        ref={overlayRef}
        mode="route"
        phase={phase}
        direction={direction}
        data-side-shutter
      >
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
      </StripeShutter>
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
