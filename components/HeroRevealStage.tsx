"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type {
  ProjectItem,
  PublicSiteConfig,
  PublicSkill,
} from "@/lib/about-core";
import { CrtMonitorStage } from "@/components/CrtMonitorStage";
import { GradientText } from "@/components/ui/GradientText";
import { GridPulse } from "@/components/ui/grid-pulse";
import { HoloMosaic } from "@/components/ui/HoloMosaic";
import { ProjectsSection } from "@/components/ProjectsSection";
import { SkillsSection } from "@/components/SkillsSection";
import { VisitorReconModal } from "@/components/ui/VisitorReconModal";
import {
  readCssDurationMs,
  readCssFloat,
} from "@/components/ui/PixelSkillsBanner";
import { ProgressLoaderReadout } from "@/components/ui/RouteProgressLoader";
import {
  StripeShutter,
  getStripeShutterTotalMs,
} from "@/components/ui/StripeShutter";
import { persistPortfolioCache } from "@/lib/portfolio-cache";
import {
  acquireScrollLock,
  releaseAllScrollLocks,
} from "@/lib/scroll-lock";
import {
  consumePendingReturnStage,
  getStageScrollY,
  getStageStops,
  parseStageHash,
  type StageId,
} from "@/lib/stage-registry";

const HERO_PROMPT_RAINBOW = [
  "var(--gt-rainbow-1)",
  "var(--gt-rainbow-2)",
  "var(--gt-rainbow-3)",
  "var(--gt-rainbow-4)",
  "var(--gt-rainbow-5)",
  "var(--gt-rainbow-6)",
];

interface HeroRevealStageProps {
  siteConfig: PublicSiteConfig;
  skills: PublicSkill[];
  projects: ProjectItem[];
  children?: ReactNode;
}

/**
 * Orchestrates the 0% -> 100% loader expansion, golden-ratio welcome split,
 * sticky scroll runway (0 -> 1) with hero copy exit, CRT camera dolly,
 * and crossfade into the active GridPulse + post-scroll CRT interior shell.
 */
export function HeroRevealStage({
  siteConfig,
  skills,
  projects,
  children,
}: HeroRevealStageProps) {
  useEffect(() => {
    persistPortfolioCache(siteConfig, skills, projects);
  }, [siteConfig, skills, projects]);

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
  const pageWipeRef = useRef<HTMLDivElement | null>(null);
  const nextPageShellRef = useRef<HTMLDivElement | null>(null);
  const projectsWipeRef = useRef<HTMLDivElement | null>(null);
  const projectsPageShellRef = useRef<HTMLDivElement | null>(null);

  const targetProgressRef = useRef(0);
  const isCompiledRef = useRef(false);
  const hasExpandedRef = useRef(false);
  const timelineRef = useRef<Timeline | null>(null);

  const [heroRevealed, setHeroRevealed] = useState(false);
  const [isLoaderBlocking, setIsLoaderBlocking] = useState(true);
  const [isScreenActive, setIsScreenActive] = useState(false);
  const isScreenActiveRef = useRef(false);
  const [isNextPageActive, setIsNextPageActive] = useState(false);
  const isNextPageActiveRef = useRef(false);
  const [isSkillsExiting, setIsSkillsExiting] = useState(false);
  const isSkillsExitingRef = useRef(false);
  const [isProjectsActive, setIsProjectsActive] = useState(false);
  const isProjectsActiveRef = useRef(false);
  const [isReconOpen, setIsReconOpen] = useState(false);
  const [prevCanTriggerRecon, setPrevCanTriggerRecon] = useState(false);
  const bioHostRef = useRef<HTMLDivElement | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const returningToStartRef = useRef(false);
  const initialStageRef = useRef<StageId | null>(null);

  const canTriggerRecon = isScreenActive && !isNextPageActive;
  if (canTriggerRecon !== prevCanTriggerRecon) {
    setPrevCanTriggerRecon(canTriggerRecon);
    if (!canTriggerRecon && isReconOpen) {
      setIsReconOpen(false);
    }
  }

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
    setHeroRevealed(true);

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

    const finishLoaderDismiss = () => {
      runnerEl.dataset.done = "true";
      setIsLoaderBlocking(false);
    };

    if (reducedMotion) {
      finishLoaderDismiss();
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
        finishLoaderDismiss();
        for (const el of targets) {
          el.dataset.revealed = "true";
        }
      },
    });

    tl.add(runnerEl, {
      opacity: [1, 0],
      scale: [1, 0.94],
      duration: 180,
      onComplete: finishLoaderDismiss,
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
    const hashStage = parseStageHash(window.location.hash);
    const pendingStage = consumePendingReturnStage();
    const initialStage = hashStage ?? pendingStage;
    const bypassLoader =
      pendingStage !== null || (hashStage !== null && hashStage !== "start");

    returningToStartRef.current = bypassLoader;
    initialStageRef.current = initialStage;

    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }

    if (bypassLoader && initialStage) {
      hasExpandedRef.current = true;
      isCompiledRef.current = true;
      targetProgressRef.current = 100;
      const stops = getStageStops();
      const targetTop = getStageScrollY(initialStage, stops);
      scrollProgressRef.current =
        initialStage === "start" ? 0 : 1;

      if (runnerRef.current) {
        runnerRef.current.dataset.done = "true";
      }
      const revealEls = [
        frameRef.current,
        pinkLayerRef.current,
        blackLayerRef.current,
        promptRef.current,
        crtWrapperRef.current?.querySelector<HTMLElement>("[data-crt-stage]"),
      ];
      for (const el of revealEls) {
        if (el) el.dataset.revealed = "true";
      }

      releaseAllScrollLocks();
      window.scrollTo({ top: targetTop, left: 0, behavior: "instant" });

      queueMicrotask(() => {
        setHeroRevealed(true);
        setIsLoaderBlocking(false);
      });
      return;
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

  useLayoutEffect(() => {
    if (!isLoaderBlocking || returningToStartRef.current) return;
    return acquireScrollLock({ pinToTop: true });
  }, [isLoaderBlocking]);

  useEffect(() => {
    if (hasExpandedRef.current) return;
    let rafId: number | null = null;
    let settleBeatTimerId: number | null = null;
    let displayValue = 0;
    let lastFrameMs = performance.now();

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const settleBeatMs = reducedMotion
      ? 0
      : readCssDurationMs(
          getComputedStyle(document.documentElement),
          "--loader-settle-beat-ms",
          180
        );

    const updateRunner = () => {
      const nowMs = performance.now();
      const dtRatio = Math.min(3, Math.max(0.5, (nowMs - lastFrameMs) / 16.67));
      lastFrameMs = nowMs;

      const target = targetProgressRef.current;

      if (reducedMotion) {
        displayValue = isCompiledRef.current
          ? 100
          : Math.max(displayValue, Math.min(92, target));
      } else {
        const ceiling = isCompiledRef.current ? 100 : Math.min(92, target);
        if (displayValue < ceiling) {
          const delta = ceiling - displayValue;
          const minStep = (isCompiledRef.current ? 1.1 : 0.45) * dtRatio;
          const maxStep = (isCompiledRef.current ? 4.4 : 2.8) * dtRatio;
          const desiredStep = Math.max(minStep, delta * 0.14 * dtRatio);
          displayValue = Math.min(ceiling, displayValue + Math.min(delta, maxStep, desiredStep));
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
        rafId = null;
        if (settleBeatMs <= 0) {
          runHeroExpansion();
        } else {
          settleBeatTimerId = window.setTimeout(() => {
            settleBeatTimerId = null;
            runHeroExpansion();
          }, settleBeatMs);
        }
        return;
      }

      rafId = window.requestAnimationFrame(updateRunner);
    };

    rafId = window.requestAnimationFrame(updateRunner);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (settleBeatTimerId !== null) {
        window.clearTimeout(settleBeatTimerId);
      }
      timelineRef.current?.revert();
      timelineRef.current = null;
    };
  }, [runHeroExpansion]);

  // Phase 3: Passive scroll listener + damped rAF scroll interpolation
  useLayoutEffect(() => {
    const runwayEl = runwayRef.current;
    const copyGroupEl = copyGroupRef.current;
    const screenShellEl = screenShellRef.current;
    const pageWipeEl = pageWipeRef.current;
    const nextPageShellEl = nextPageShellRef.current;
    const projectsWipeEl = projectsWipeRef.current;
    const projectsPageShellEl = projectsPageShellRef.current;
    const frameEl = frameRef.current;
    if (
      !runwayEl ||
      !copyGroupEl ||
      !screenShellEl ||
      !pageWipeEl ||
      !nextPageShellEl ||
      !projectsWipeEl ||
      !projectsPageShellEl ||
      !frameEl
    ) {
      return;
    }

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    const rootStyles = getComputedStyle(document.documentElement);
    const wipeTotalMs = reducedMotion
      ? 0
      : getStripeShutterTotalMs(rootStyles);
    let stops = getStageStops();
    let entrySpan = stops.entryEndRatio;
    let bioSwapStart = stops.bioSwapStartRatio;
    let bioSwapSpan = stops.bioSwapSpanRatio;
    let skillsStart = stops.skillsStartRatio;
    let skillsSpan = stops.skillsSpanRatio;
    let projectsStart = stops.projectsStartRatio;
    let projectsSpan = stops.projectsSpanRatio;
    const refreshStops = () => {
      stops = getStageStops();
      entrySpan = stops.entryEndRatio;
      bioSwapStart = stops.bioSwapStartRatio;
      bioSwapSpan = stops.bioSwapSpanRatio;
      skillsStart = stops.skillsStartRatio;
      skillsSpan = stops.skillsSpanRatio;
      projectsStart = stops.projectsStartRatio;
      projectsSpan = stops.projectsSpanRatio;
    };
    const wipeThreshold = Math.min(
      1,
      Math.max(0.05, readCssFloat(rootStyles, "--stage-shutter-threshold", 1)),
    );
    const wipeHysteresis = Math.min(
      0.25,
      Math.max(
        0.02,
        readCssFloat(rootStyles, "--stage-shutter-hysteresis", 0.08),
      ),
    );

    let targetScroll = 0;
    let smoothedScroll = 0;
    let scrollRafId: number | null = null;
    let isRunwayInView = true;
    let isWipeTriggered = false;
    let nextPageTimerId: number | null = null;
    let isProjectsWipeTriggered = false;
    let projectsPageTimerId: number | null = null;

    const clearNextPageTimer = () => {
      if (nextPageTimerId !== null) {
        window.clearTimeout(nextPageTimerId);
        nextPageTimerId = null;
      }
    };

    const clearProjectsPageTimer = () => {
      if (projectsPageTimerId !== null) {
        window.clearTimeout(projectsPageTimerId);
        projectsPageTimerId = null;
      }
    };

    const computeScrollProgress = () => {
      const rect = runwayEl.getBoundingClientRect();
      const maxScroll = Math.max(1, runwayEl.offsetHeight - window.innerHeight);
      return Math.min(1, Math.max(0, -rect.top / maxScroll));
    };

    const applyScrollProgress = (p: number, immediate = false) => {
      const pRaw = immediate ? p : targetScroll;
      const entryProgress = Math.min(1, Math.max(0, p / entrySpan));
      const bioSwapProgress = Math.min(
        1,
        Math.max(0, (p - bioSwapStart) / bioSwapSpan),
      );
      const nextPageProgress = Math.min(
        1,
        Math.max(0, (p - skillsStart) / skillsSpan),
      );
      const projectsProgress = Math.min(
        1,
        Math.max(0, (p - projectsStart) / projectsSpan),
      );
      const nextPageProgressRaw = Math.min(
        1,
        Math.max(0, (pRaw - skillsStart) / skillsSpan),
      );
      const projectsProgressRaw = Math.min(
        1,
        Math.max(0, (pRaw - projectsStart) / projectsSpan),
      );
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
      if (isShellActive !== isScreenActiveRef.current) {
        isScreenActiveRef.current = isShellActive;
        setIsScreenActive(isShellActive);
      }
      const isExitingToNext = immediate
        ? nextPageProgressRaw >= wipeThreshold - 0.0005
        : isWipeTriggered
          ? nextPageProgressRaw >= wipeThreshold - wipeHysteresis
          : nextPageProgressRaw >= wipeThreshold - 0.0005;
      const isExitingToProjects = immediate
        ? projectsProgressRaw >= wipeThreshold - 0.0005
        : isProjectsWipeTriggered
          ? projectsProgressRaw >= wipeThreshold - wipeHysteresis
          : projectsProgressRaw >= wipeThreshold - 0.0005;
      if (isExitingToProjects !== isSkillsExitingRef.current) {
        isSkillsExitingRef.current = isExitingToProjects;
        setIsSkillsExiting(isExitingToProjects);
      }

      const activeStart = entrySpan * 0.85;
      const depthSpan = Math.max(0.01, skillsStart - activeStart);
      const depthProgress = isShellActive
        ? Math.min(1, Math.max(0, (p - activeStart) / depthSpan))
        : 0;

      screenShellEl.style.opacity = String(shellT);
      screenShellEl.style.pointerEvents =
        isShellActive && !isExitingToNext ? "auto" : "none";
      screenShellEl.dataset.active = isShellActive ? "true" : "false";
      screenShellEl.dataset.exiting = isExitingToNext ? "true" : "false";
      screenShellEl.dataset.bioSwap = bioSwapProgress.toFixed(4);
      screenShellEl.dataset.bioSwapped =
        bioSwapProgress >= 0.45 ? "true" : "false";
      screenShellEl.dataset.nextPage = nextPageProgress.toFixed(4);
      screenShellEl.dataset.depth = depthProgress.toFixed(4);
      screenShellEl.dispatchEvent(
        new CustomEvent("burin:scroll-depth", {
          detail: { depth: depthProgress, active: isShellActive },
        })
      );

      pageWipeEl.dataset.wipeActive = isExitingToNext ? "true" : "false";
      pageWipeEl.dataset.progress = nextPageProgress.toFixed(4);

      const setNextPageState = (next: boolean) => {
        nextPageShellEl.dataset.active = next ? "true" : "false";
        nextPageShellEl.style.pointerEvents =
          next && !isExitingToProjects ? "auto" : "none";
        nextPageShellEl.inert = !next || isExitingToProjects;
        if (next !== isNextPageActiveRef.current) {
          isNextPageActiveRef.current = next;
          setIsNextPageActive(next);
        }
      };

      if (isExitingToNext !== isWipeTriggered || immediate) {
        isWipeTriggered = isExitingToNext;
        clearNextPageTimer();

        if (immediate) {
          pageWipeEl.dataset.shutterCover = "false";
          setNextPageState(isExitingToNext);
        } else if (isExitingToNext) {
          if (wipeTotalMs <= 0) {
            pageWipeEl.dataset.shutterCover = "false";
            setNextPageState(true);
          } else {
            pageWipeEl.dataset.shutterCover = "true";
            nextPageTimerId = window.setTimeout(() => {
              nextPageTimerId = null;
              if (!isWipeTriggered) return;
              setNextPageState(true);
              pageWipeEl.dataset.shutterCover = "false";
            }, wipeTotalMs);
          }
        } else {
          pageWipeEl.dataset.shutterCover = "true";
          setNextPageState(false);
          nextPageTimerId = window.setTimeout(() => {
            nextPageTimerId = null;
            if (isWipeTriggered) return;
            pageWipeEl.dataset.shutterCover = "false";
          }, wipeTotalMs);
        }
      } else if (isNextPageActiveRef.current) {
        nextPageShellEl.style.pointerEvents = isExitingToProjects ? "none" : "auto";
        nextPageShellEl.inert = isExitingToProjects;
      }

      projectsWipeEl.dataset.wipeActive = isExitingToProjects ? "true" : "false";
      projectsWipeEl.dataset.progress = projectsProgress.toFixed(4);

      const setProjectsPageState = (next: boolean) => {
        projectsPageShellEl.dataset.active = next ? "true" : "false";
        projectsPageShellEl.style.pointerEvents = next ? "auto" : "none";
        projectsPageShellEl.inert = !next;
        if (next && immediate) {
          projectsPageShellEl.dataset.instantReveal = "true";
        } else if (!next) {
          delete projectsPageShellEl.dataset.instantReveal;
        }
        if (next !== isProjectsActiveRef.current) {
          isProjectsActiveRef.current = next;
          setIsProjectsActive(next);
        }
      };

      if (isExitingToProjects !== isProjectsWipeTriggered || immediate) {
        isProjectsWipeTriggered = isExitingToProjects;
        clearProjectsPageTimer();

        if (immediate) {
          projectsWipeEl.dataset.shutterCover = "false";
          setProjectsPageState(isExitingToProjects);
        } else if (isExitingToProjects) {
          if (wipeTotalMs <= 0) {
            projectsWipeEl.dataset.shutterCover = "false";
            setProjectsPageState(true);
          } else {
            projectsWipeEl.dataset.shutterCover = "true";
            projectsPageTimerId = window.setTimeout(() => {
              projectsPageTimerId = null;
              if (!isProjectsWipeTriggered) return;
              setProjectsPageState(true);
              projectsWipeEl.dataset.shutterCover = "false";
            }, wipeTotalMs);
          }
        } else {
          projectsWipeEl.dataset.shutterCover = "true";
          setProjectsPageState(false);
          projectsPageTimerId = window.setTimeout(() => {
            projectsPageTimerId = null;
            if (isProjectsWipeTriggered) return;
            projectsWipeEl.dataset.shutterCover = "false";
          }, wipeTotalMs);
        }
      }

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
      // Keep discrete stage shutters responsive on the exact scroll event
      const nextRaw = Math.min(
        1,
        Math.max(0, (targetScroll - skillsStart) / skillsSpan),
      );
      const projRaw = Math.min(
        1,
        Math.max(0, (targetScroll - projectsStart) / projectsSpan),
      );
      const nextCrossing = isWipeTriggered
        ? nextRaw < wipeThreshold - wipeHysteresis
        : nextRaw >= wipeThreshold - 0.0005;
      const projCrossing = isProjectsWipeTriggered
        ? projRaw < wipeThreshold - wipeHysteresis
        : projRaw >= wipeThreshold - 0.0005;
      if (nextCrossing || projCrossing) {
        applyScrollProgress(smoothedScroll);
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
      refreshStops();
      syncScrollTarget();
    });
    resizeObserver.observe(runwayEl);

    let returnAlignRaf = 0;
    const initialStage = initialStageRef.current;
    if (returningToStartRef.current && initialStage) {
      const snapToInitial = () => {
        releaseAllScrollLocks();
        refreshStops();
        const targetTop = getStageScrollY(initialStage, stops);
        window.scrollTo({
          top: targetTop,
          left: 0,
          behavior: "instant",
        });
        targetScroll = computeScrollProgress();
        smoothedScroll = targetScroll;
        applyScrollProgress(targetScroll, true);
      };
      snapToInitial();
      // Re-align once next frame settles so browser scroll restoration cannot pull away
      returnAlignRaf = window.requestAnimationFrame(() => {
        snapToInitial();
        returningToStartRef.current = false;
        initialStageRef.current = null;
      });
    } else {
      targetScroll = computeScrollProgress();
      smoothedScroll = targetScroll;
      applyScrollProgress(smoothedScroll);
    }

    const handleJumpSync = () => {
      stopScrollLoop();
      targetScroll = computeScrollProgress();
      smoothedScroll = targetScroll;
      applyScrollProgress(targetScroll, true);
    };

    window.addEventListener("scroll", syncScrollTarget, { passive: true });
    window.addEventListener("portfolio:jump-sync", handleJumpSync);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (returnAlignRaf) window.cancelAnimationFrame(returnAlignRaf);
      stopScrollLoop();
      clearNextPageTimer();
      clearProjectsPageTimer();
      window.removeEventListener("scroll", syncScrollTarget);
      window.removeEventListener("portfolio:jump-sync", handleJumpSync);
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

  const handleCloseRecon = useCallback(() => {
    setIsReconOpen(false);
    const triggerEl = lastTriggerRef.current;
    if (triggerEl && isScreenActiveRef.current && !isNextPageActiveRef.current) {
      window.requestAnimationFrame(() => triggerEl.focus());
    }
  }, []);

  useEffect(() => {
    const hostEl = bioHostRef.current;
    if (!hostEl) return;

    const syncBioA11y = () => {
      const bioEl = hostEl.querySelector<HTMLElement>("[data-burin-bio-card]");
      if (!bioEl) return;
      bioEl.setAttribute("role", "button");
      bioEl.setAttribute("aria-haspopup", "dialog");
      bioEl.setAttribute("aria-label", "Inspect visitor terminal recon");
      bioEl.setAttribute("tabindex", canTriggerRecon ? "0" : "-1");
    };

    const handleTrigger = (eventTarget: EventTarget | null) => {
      if (!(eventTarget instanceof Element) || !canTriggerRecon) return;
      if (eventTarget.closest("a, button")) return;
      const bioEl = eventTarget.closest<HTMLElement>("[data-burin-bio-card]");
      if (!bioEl) return;
      lastTriggerRef.current = bioEl;
      setIsReconOpen(true);
    };

    const onClick = (event: MouseEvent) => {
      handleTrigger(event.target);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest("a, button")) return;
      if (!target.closest("[data-burin-bio-card]")) return;
      event.preventDefault();
      handleTrigger(target);
    };

    syncBioA11y();
    const observer = new MutationObserver(syncBioA11y);
    observer.observe(hostEl, { childList: true, subtree: true });

    hostEl.addEventListener("click", onClick);
    hostEl.addEventListener("keydown", onKeyDown);
    return () => {
      observer.disconnect();
      hostEl.removeEventListener("click", onClick);
      hostEl.removeEventListener("keydown", onKeyDown);
    };
  }, [canTriggerRecon]);

  return (
    <div className="relative w-full bg-[var(--bg-canvas)]">
      <div
        ref={runnerRef}
        data-loader-runner
        role="status"
        aria-live="polite"
        aria-label="Loading 3D stage"
        className="loader-runner"
      >
        <ProgressLoaderReadout
          initialPercent={0}
          textRef={runnerTextRef}
          fillRef={runnerFillRef}
        />
      </div>

      <div id="start" ref={runwayRef} className="hero-scroll-runway">
        <section
          aria-label="Portfolio introduction"
          className="hero-sticky-viewport"
        >
          <div
            ref={frameRef}
            data-hero-frame
            className="hero-frame bg-[var(--bg-canvas)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0"
            >
              <HoloMosaic
                spectrum="cool"
                tileSize={1}
                gap={0.08}
                scatter={0.3}
                tilt={0.35}
                saturation={0.52}
                intensity={1.25}
                ripple={0.6}
                glitter={0.85}
                sheen={0.8}
                grain={0.08}
                speed={0.2}
                intro={true}
                mouseInteraction={true}
                flipOnClick={true}
                bevel={0.31}
                bands={0.9}
                variation={12}
                paused={!heroRevealed || isScreenActive}
                scrollProgressRef={scrollProgressRef}
                data-holo-paused={
                  !heroRevealed || isScreenActive ? "true" : "false"
                }
              />
            </div>

            <div className="relative z-10 flex h-full w-full items-center p-[var(--frame-pad)]">
              <div className="welcome-split">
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
                    <h1 className="font-pixel text-[length:var(--hero-title-size)] font-medium leading-[1.1] tracking-[-0.02em] text-[var(--ink-primary)]">
                      <span className="block">Hi</span>
                      <span className="block">I&apos;m {siteConfig.name}</span>
                    </h1>
                  </div>
                </div>

                <p
                  ref={promptRef}
                  data-hero-prompt
                  className="mt-[var(--prompt-gap)] text-[length:var(--prompt-size)] font-bold leading-[1.25] tracking-[0.03em]"
                >
                  <GradientText
                    colors={HERO_PROMPT_RAINBOW}
                    variant="linear"
                    yoyo={false}
                    angle={90}
                    scale={2.5}
                    animationSpeed={5}
                    glow={0}
                    showBorder={false}
                    paused={isScreenActive}
                  >
                    scroll to continue
                  </GradientText>
                </p>
              </div>

              <div
                ref={crtSlotRef}
                aria-hidden="true"
                className="crt-slot min-h-[var(--crt-min-height-mobile)] w-full lg:min-h-[var(--crt-min-height-desktop)]"
              />
              </div>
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
            id="bio"
            data-crt-screen-shell
            data-active="false"
            data-exiting="false"
            data-bio-swapped="false"
            data-next-page="0"
            data-depth="0"
            aria-label="CRT viewport"
            className="crt-screen-shell"
          >
            <GridPulse />
            {children && (
              <div ref={bioHostRef} className="relative z-10 h-full w-full">
                {children}
              </div>
            )}
          </div>

          <div
            ref={nextPageShellRef}
            data-next-page-shell
            data-active="false"
            aria-label="Competencies and skills"
            aria-hidden={!isNextPageActive || isProjectsActive}
            className="next-page-shell"
          >
            <SkillsSection
              skills={skills}
              isActive={isNextPageActive}
              isExiting={isSkillsExiting}
              isCoveredByProjectsWipe={isProjectsActive}
            />
          </div>

          <div
            ref={projectsPageShellRef}
            data-projects-page-shell
            data-active="false"
            aria-label="Projects"
            aria-hidden={!isProjectsActive}
            className="projects-page-shell"
          >
            <ProjectsSection projects={projects} isActive={isProjectsActive} />
          </div>
        </section>
      </div>

      {/* Rendered outside sticky viewport so shutters stack in root context above StageSoftKeysDock */}
      <StripeShutter
        ref={pageWipeRef}
        mode="stage"
        data-page-wipe-stage
        data-progress="0"
      />
      <StripeShutter
        ref={projectsWipeRef}
        mode="stage"
        data-page-wipe-stage
        data-projects-wipe-stage
        data-progress="0"
        className="projects-wipe-stage"
      />

      <VisitorReconModal open={isReconOpen} onClose={handleCloseRecon} />
    </div>
  );
}
