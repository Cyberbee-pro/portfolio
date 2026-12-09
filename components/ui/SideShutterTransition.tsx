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

export type ShutterDirection = "forward" | "reverse";
type ShutterPhase = "idle" | "closing" | "opening";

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
 * Reusable horizontal side-shutter route transition overlay & context provider.
 * Coordinates forward/reverse wipes across route transitions and collapses
 * cleanly under `prefers-reduced-motion: reduce`.
 */
export function SideShutterProvider({ children }: { children: ReactNode }) {
  const router = useRouter();

  const [phase, setPhase] = useState<ShutterPhase>("idle");
  const [direction, setDirection] = useState<ShutterDirection>("forward");
  const pendingPathRef = useRef<string | null>(null);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleOpen = useCallback(() => {
    const styles = getComputedStyle(document.documentElement);
    const revealMs = readCssDurationMs(styles, "--shutter-reveal-ms", 340) + 60;
    setPhase("opening");
    const doneId = window.setTimeout(() => {
      pendingPathRef.current = null;
      setPhase("idle");
    }, revealMs);
    timersRef.current.push(doneId);
  }, []);

  const handlePathChange = useCallback(
    (pathname: string) => {
      if (phase !== "closing" || !pendingPathRef.current) return;
      const cleanTarget = pendingPathRef.current.split(/[?#]/)[0] || "/";
      if (pathname === cleanTarget) {
        const openRaf = window.setTimeout(() => scheduleOpen(), 24);
        timersRef.current.push(openRaf);
      }
    },
    [phase, scheduleOpen],
  );

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const navigateWithShutter = useCallback(
    (href: string, dir: ShutterDirection = "forward") => {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      if (reduced) {
        router.push(href);
        return;
      }

      clearTimers();
      pendingPathRef.current = href;
      setDirection(dir);
      setPhase("closing");

      const styles = getComputedStyle(document.documentElement);
      const closeMs = readCssDurationMs(styles, "--shutter-wipe-ms", 320) + 60;

      const pushId = window.setTimeout(() => {
        router.push(href);
      }, closeMs);

      const fallbackId = window.setTimeout(() => {
        if (pendingPathRef.current === href) {
          scheduleOpen();
        }
      }, closeMs + 900);

      timersRef.current.push(pushId, fallbackId);
    },
    [clearTimers, router, scheduleOpen],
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
        data-shutter-active={phase === "closing" ? "true" : "false"}
        aria-hidden="true"
        className="side-shutter-overlay"
      >
        <div className="side-shutter-layer side-shutter-pink" />
        <div className="side-shutter-layer side-shutter-black" />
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
    navigateWithShutter: (href: string) => router.push(href),
    isTransitioning: false,
  };
}
