"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { PublicSiteConfig } from "@/lib/about-core";
import { DitherBackdrop } from "@/components/DitherBackdrop";
import { CrtMonitorStage } from "@/components/CrtMonitorStage";
import { GridPulse } from "@/components/ui/grid-pulse";

interface HeroRevealStageProps {
  siteConfig: PublicSiteConfig;
  children?: ReactNode;
}

/**
 * Orchestrates the 0% -> 100% loader expansion, golden-ratio welcome split,
 * sticky scroll runway (0 -> 1) with hero copy exit, CRT camera dolly,
 * and crossfade into the active GridPulse + post-scroll CRT interior shell.
 */
export function HeroRevealStage({
  siteConfig,
  children,
}: HeroRevealStageProps) {
  const runnerRef = useRef<HTMLDivElement | null>(null);
  const runnerTextRef = useRef<HTMLSpanElement | null>(null);
  const runnerFillRef = useRef<HTMLDivElement | null>(null);

  const runwayRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const copyGroupRef = useRef<HTMLDivElement | null>(null);
  const pinkLayerRef = useRef<HTMLDivElement | null>(null);
  const blackLayerRef = useRef<HTMLDivElement | null>(null);
  const promptRef = useRef<HTMLParagraphElement | null>(null);
  const crtSlotRef = useRef<HTMLDivElement | null>(null);
  const crtWrapperRef = useRef<HTMLDivElement | null>(null);
  const screenShellRef = useRef<HTMLDivElement | null>(null);

  const targetProgressRef = useRef(0);
  const isCompiledRef = useRef(false);
  const hasExpandedRef = useRef(false);
  const timelineRef = useRef<Timeline | null>(null);

  const scrollProgressRef = useRef(0);
  const scrollRenderCbRef = useRef<(() => void) | null>(null);

  const registerScrollRenderer = useCallback((fn: (() => void) | null) => {
    scrollRenderCbRef.current = fn;
  }, []);

  const runHeroExpansion = useCallback(() => {
    if (hasExpandedRef.current) {
      return;
    }
    hasExpandedRef.current = true;

    const runnerEl = runnerRef.current;
    const frameEl = frameRef.current;
    const pinkEl = pinkLayerRef.current;
    const blackEl = blackLayerRef.current;
    const promptEl = promptRef.current;
    const crtEl = crtWrapperRef.current?.querySelector<HTMLElement>(
      "[data-crt-stage]"
    );

    if (!runnerEl || !frameEl || !pinkEl || !blackEl || !promptEl || !crtEl) {
      return;
    }

    const targets = [frameEl, pinkEl, blackEl, promptEl, crtEl];
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (reducedMotion) {
      runnerEl.dataset.done = "true";
      for (const el of targets) {
        el.dataset.revealed = "true";
      }
      return;
    }

    const mechanicalEase = cubicBezier(0.23, 1, 0.32, 1);
    const tl = createTimeline({
      defaults: {
        ease: mechanicalEase,
      },
      onComplete: () => {
        runnerEl.dataset.done = "true";
        for (const el of targets) {
          el.dataset.revealed = "true";
        }
      },
    });

    tl.add(runnerEl, {
      opacity: [1, 0],
      scale: [1, 0.94],
      duration: 180,
    })
      .add(
        frameEl,
        {
          scale: [0.18, 1],
          opacity: [0.01, 1],
          duration: 480,
        },
        60
      )
      .add(
        pinkEl,
        {
          scaleX: [0, 1],
          opacity: [0.01, 1],
          duration: 340,
        },
        260
      )
      .add(
        crtEl,
        {
          opacity: [0, 1],
          scale: [0.96, 1],
          duration: 420,
        },
        300
      )
      .add(
        blackEl,
        {
          scaleX: [0, 1],
          scaleY: [0.9, 1],
          opacity: [0.01, 1],
          duration: 380,
        },
        360
      )
      .add(
        promptEl,
        {
          opacity: [0, 1],
          translateY: [8, 0],
          duration: 300,
        },
        680
      );

    timelineRef.current = tl;
  }, []);

  useLayoutEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }

    let userScrolled = false;
    const markUserScrolled = () => {
      userScrolled = true;
    };

    const forceTop = () => {
      scrollProgressRef.current = 0;
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      window.dispatchEvent(new Event("scroll"));
    };

    scrollProgressRef.current = 0;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted || !userScrolled) {
        userScrolled = false;
        forceTop();
      }
    };

    const handleLoad = () => {
      if (!userScrolled && window.scrollY > 0) {
        forceTop();
      }
    };

    window.addEventListener("wheel", markUserScrolled, { passive: true, once: true });
    window.addEventListener("touchmove", markUserScrolled, { passive: true, once: true });
    window.addEventListener("keydown", markUserScrolled, { passive: true, once: true });
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("load", handleLoad);

    return () => {
      window.removeEventListener("wheel", markUserScrolled);
      window.removeEventListener("touchmove", markUserScrolled);
      window.removeEventListener("keydown", markUserScrolled);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("load", handleLoad);
    };
  }, []);

  useEffect(() => {
    let rafId: number | null = null;
    let displayValue = 0;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    const updateRunner = () => {
      const target = targetProgressRef.current;

      if (reducedMotion) {
        displayValue = isCompiledRef.current ? 100 : target;
      } else {
        const ceiling = isCompiledRef.current ? 100 : Math.min(95, target);
        if (displayValue < ceiling) {
          const delta = ceiling - displayValue;
          const step = Math.max(1.5, delta * 0.22);
          displayValue = Math.min(ceiling, displayValue + step);
        }
      }

      const rounded = Math.round(displayValue);
      if (runnerTextRef.current) {
        runnerTextRef.current.textContent = `${rounded}%`;
      }
      if (runnerFillRef.current) {
        runnerFillRef.current.style.transform = `scaleX(${rounded / 100})`;
      }

      if (isCompiledRef.current && rounded >= 100) {
        runHeroExpansion();
        rafId = null;
        return;
      }

      rafId = window.requestAnimationFrame(updateRunner);
    };

    rafId = window.requestAnimationFrame(updateRunner);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      timelineRef.current?.revert();
      timelineRef.current = null;
    };
  }, [runHeroExpansion]);

  // Phase 3: Passive scroll listener + damped rAF scroll interpolation
  useEffect(() => {
    const runwayEl = runwayRef.current;
    const copyGroupEl = copyGroupRef.current;
    const screenShellEl = screenShellRef.current;
    const frameEl = frameRef.current;
    if (!runwayEl || !copyGroupEl || !screenShellEl || !frameEl) {
      return;
    }

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let targetScroll = 0;
    let smoothedScroll = 0;
    let scrollRafId: number | null = null;
    let isRunwayInView = true;

    const computeScrollProgress = () => {
      const rect = runwayEl.getBoundingClientRect();
      const maxScroll = Math.max(1, runwayEl.offsetHeight - window.innerHeight);
      return Math.min(1, Math.max(0, -rect.top / maxScroll));
    };

    const applyScrollProgress = (p: number) => {
      const entryProgress = Math.min(1, Math.max(0, p / 0.68));
      const bioSwapProgress = Math.min(1, Math.max(0, (p - 0.72) / 0.28));
      scrollProgressRef.current = entryProgress;

      const exitT = Math.min(1, Math.max(0, entryProgress / 0.45));
      const easedExit = 1 - Math.pow(1 - exitT, 3);
      copyGroupEl.style.opacity = String(1 - easedExit);
      copyGroupEl.style.transform = reducedMotion
        ? "none"
        : `translate3d(${(-easedExit * 48).toFixed(2)}px, ${(-easedExit * 18).toFixed(2)}px, 0)`;
      copyGroupEl.style.pointerEvents = exitT > 0.8 ? "none" : "";

      const shellT = reducedMotion
        ? Math.min(1, Math.max(0, (entryProgress - 0.5) / 0.35))
        : Math.min(1, Math.max(0, (entryProgress - 0.78) / 0.22));
      const isShellActive = entryProgress >= 0.85;
      screenShellEl.style.opacity = String(shellT);
      screenShellEl.style.pointerEvents = isShellActive ? "auto" : "none";
      screenShellEl.dataset.active = isShellActive ? "true" : "false";
      screenShellEl.dataset.bioSwap = bioSwapProgress.toFixed(4);
      screenShellEl.dataset.bioSwapped =
        bioSwapProgress >= 0.45 ? "true" : "false";

      scrollRenderCbRef.current?.();
    };

    const stopScrollLoop = () => {
      if (scrollRafId !== null) {
        window.cancelAnimationFrame(scrollRafId);
        scrollRafId = null;
      }
    };

    const tickScroll = () => {
      if (document.hidden || !isRunwayInView) {
        scrollRafId = null;
        return;
      }

      const diff = targetScroll - smoothedScroll;
      if (reducedMotion || Math.abs(diff) < 0.0004) {
        smoothedScroll = targetScroll;
        applyScrollProgress(smoothedScroll);
        scrollRafId = null;
        return;
      }

      smoothedScroll += diff * 0.14;
      applyScrollProgress(smoothedScroll);
      scrollRafId = window.requestAnimationFrame(tickScroll);
    };

    const syncScrollTarget = () => {
      targetScroll = computeScrollProgress();
      if (reducedMotion) {
        smoothedScroll = targetScroll;
        applyScrollProgress(smoothedScroll);
        return;
      }
      if (!document.hidden && isRunwayInView && scrollRafId === null) {
        scrollRafId = window.requestAnimationFrame(tickScroll);
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopScrollLoop();
      } else {
        syncScrollTarget();
      }
    };

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isRunwayInView = entries.some((entry) => entry.isIntersecting);
        if (!isRunwayInView) {
          stopScrollLoop();
        } else {
          syncScrollTarget();
        }
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(runwayEl);

    const resizeObserver = new ResizeObserver(() => {
      syncScrollTarget();
    });
    resizeObserver.observe(runwayEl);

    targetScroll = computeScrollProgress();
    smoothedScroll = targetScroll;
    applyScrollProgress(smoothedScroll);

    window.addEventListener("scroll", syncScrollTarget, { passive: true });
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      stopScrollLoop();
      window.removeEventListener("scroll", syncScrollTarget);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, []);

  const handleProgress = useCallback((percent: number) => {
    if (percent > targetProgressRef.current) {
      targetProgressRef.current = percent;
    }
  }, []);

  const handleReady = useCallback(() => {
    targetProgressRef.current = 100;
    isCompiledRef.current = true;
  }, []);

  return (
    <main className="relative w-full bg-[var(--bg-canvas)]">
      <div
        ref={runnerRef}
        data-loader-runner
        role="status"
        aria-live="polite"
        aria-label="Loading 3D stage"
        className="loader-runner"
      >
        <span
          ref={runnerTextRef}
          className="font-pixel text-[length:var(--loader-size)] leading-none tracking-[-0.02em] text-[var(--ink-primary)] [font-variant-numeric:tabular-nums]"
        >
          0%
        </span>
        <div className="loader-track" aria-hidden="true">
          <div ref={runnerFillRef} className="loader-fill" />
        </div>
      </div>

      <div ref={runwayRef} className="hero-scroll-runway">
        <section
          aria-label="Portfolio introduction"
          className="hero-sticky-viewport"
        >
          <div
            ref={frameRef}
            data-hero-frame
            className="dither-stage relative flex min-h-[calc(100dvh-2*var(--stage-inset))] w-full items-center border border-[var(--border-hairline)] p-[var(--frame-pad)]"
          >
            <DitherBackdrop />

            <div className="welcome-split relative z-10">
              <div ref={copyGroupRef} className="flex flex-col items-start">
                <div className="hero-card-stack">
                  <div
                    ref={pinkLayerRef}
                    data-hero-pink-layer
                    aria-hidden="true"
                    className="hero-card-pink"
                  />
                  <div
                    ref={blackLayerRef}
                    data-hero-black-layer
                    className="hero-card-black"
                  >
                    <h1 className="font-pixel text-[length:var(--title-size)] font-medium leading-[1.1] tracking-[-0.02em] text-[var(--ink-primary)]">
                      <span className="block">Hi</span>
                      <span className="block">I&apos;m {siteConfig.name}</span>
                    </h1>
                  </div>
                </div>

                <p
                  ref={promptRef}
                  data-hero-prompt
                  className="mt-[var(--prompt-gap)] text-[length:var(--prompt-size)] font-normal leading-[1.25] tracking-[0.02em] text-[var(--ink-muted)]"
                >
                  scroll to continue
                </p>
              </div>

              <div
                ref={crtSlotRef}
                aria-hidden="true"
                className="crt-slot min-h-[var(--crt-min-height-mobile)] w-full lg:min-h-[var(--crt-min-height-desktop)]"
              />
            </div>

            <div ref={crtWrapperRef} className="crt-stage-overlay">
              <CrtMonitorStage
                slotRef={crtSlotRef}
                scrollProgressRef={scrollProgressRef}
                registerScrollRenderer={registerScrollRenderer}
                onProgress={handleProgress}
                onReady={handleReady}
                onError={handleReady}
              />
            </div>
          </div>

          <div
            ref={screenShellRef}
            data-crt-screen-shell
            data-active="false"
            data-bio-swapped="false"
            aria-label="CRT viewport"
            className="crt-screen-shell"
          >
            <GridPulse />
            {children && (
              <div className="relative z-10 h-full w-full">{children}</div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
