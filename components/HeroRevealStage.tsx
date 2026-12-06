"use client";

import { useCallback, useEffect, useRef } from "react";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { PublicSiteConfig } from "@/lib/about-core";
import { DitherBackdrop } from "@/components/DitherBackdrop";
import { CrtMonitorStage } from "@/components/CrtMonitorStage";

interface HeroRevealStageProps {
  siteConfig: PublicSiteConfig;
}

/**
 * Orchestrates the centered 0% -> 100% asset/shader loader runner,
 * GPU-composited center scale expansion into the dithered hero stage,
 * pink-then-black left-to-right card wipe, external golden-ratio prompt,
 * and Three.js CRT monitor stage.
 */
export function HeroRevealStage({ siteConfig }: HeroRevealStageProps) {
  const runnerRef = useRef<HTMLDivElement | null>(null);
  const runnerTextRef = useRef<HTMLSpanElement | null>(null);
  const runnerFillRef = useRef<HTMLDivElement | null>(null);

  const frameRef = useRef<HTMLDivElement | null>(null);
  const pinkLayerRef = useRef<HTMLDivElement | null>(null);
  const blackLayerRef = useRef<HTMLDivElement | null>(null);
  const promptRef = useRef<HTMLParagraphElement | null>(null);
  const crtWrapperRef = useRef<HTMLDivElement | null>(null);

  const targetProgressRef = useRef(0);
  const isCompiledRef = useRef(false);
  const hasExpandedRef = useRef(false);
  const timelineRef = useRef<Timeline | null>(null);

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
    <main className="relative min-h-dvh w-full bg-[var(--bg-canvas)]">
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

      <section
        aria-label="Portfolio introduction"
        className="relative flex min-h-dvh w-full items-center justify-center px-[var(--stage-pad-x)] py-[var(--stage-pad-y)]"
      >
        <div
          ref={frameRef}
          data-hero-frame
          className="dither-stage relative flex min-h-[calc(100dvh-2*var(--stage-pad-y))] w-full max-w-[var(--stage-max-width)] items-center border border-[var(--border-hairline)] p-[var(--frame-pad)]"
        >
          <DitherBackdrop />

          <div className="welcome-split relative z-10">
            <div className="flex flex-col items-start">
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

            <div ref={crtWrapperRef} className="w-full">
              <CrtMonitorStage
                onProgress={handleProgress}
                onReady={handleReady}
                onError={handleReady}
              />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
