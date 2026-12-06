"use client";

import { useEffect, useRef } from "react";
import { createTimeline, cubicBezier } from "animejs";
import type { PublicSiteConfig } from "@/lib/about-core";
import { DitherBackdrop } from "@/components/DitherBackdrop";

interface HeroRevealStageProps {
  siteConfig: PublicSiteConfig;
}

/**
 * Phase 1 entry stage: dithered dark backdrop, solid offset hot-pink frame,
 * and Anime.js expanding hero reveal from a tight horizontal slit.
 */
export function HeroRevealStage({ siteConfig }: HeroRevealStageProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const frameEl = frameRef.current;
    const cardEl = cardRef.current;
    if (!frameEl || !cardEl) {
      return;
    }

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (reducedMotion) {
      frameEl.dataset.revealed = "true";
      cardEl.dataset.revealed = "true";
      return;
    }

    const mechanicalEase = cubicBezier(0.23, 1, 0.32, 1);
    const tl = createTimeline({
      defaults: {
        ease: mechanicalEase,
      },
      onComplete: () => {
        frameEl.dataset.revealed = "true";
        cardEl.dataset.revealed = "true";
      },
    });

    tl.add(frameEl, {
      clipPath: ["inset(47% 8% 47% 8%)", "inset(0% 0% 0% 0%)"],
      scale: [0.97, 1],
      opacity: [0.01, 1],
      duration: 540,
    }).add(
      cardEl,
      {
        opacity: [0, 1],
        translateY: [12, 0],
        duration: 420,
      },
      180
    );

    return () => {
      tl.revert();
    };
  }, []);

  return (
    <main className="relative min-h-dvh w-full bg-[#090506]">
      <section
        aria-label="Portfolio introduction"
        className="relative flex min-h-dvh w-full items-center justify-center px-5 py-8 sm:px-10 md:px-16"
      >
        <div
          ref={frameRef}
          data-hero-frame
          className="dither-stage relative flex min-h-[calc(100dvh-4rem)] w-full max-w-[1360px] items-center border border-[#1F191D] p-6 sm:p-10 md:min-h-[calc(100dvh-6rem)] md:p-16"
        >
          <DitherBackdrop />

          <div
            ref={cardRef}
            data-hero-card
            className="pink-offset-frame relative z-10 max-w-full px-6 py-7 sm:px-9 sm:py-9"
          >
            <h1 className="font-pixel text-[length:var(--title-size)] leading-[1.1] tracking-[-0.02em] text-[#FBF7F8] [text-wrap:balance]">
              Hi I&apos;m {siteConfig.name}
            </h1>
            <p className="mt-[var(--hero-gap)] text-[length:var(--prompt-size)] font-medium leading-[1.25] tracking-[0.02em] text-[#A39B9F]">
              scroll to continue
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
