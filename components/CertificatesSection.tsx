"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { CertificateItem } from "@/lib/about-core";
import { CertificateCard } from "@/components/ui/CertificateCard";
import { GridPulse } from "@/components/ui/grid-pulse";
import { readCssFloat } from "@/components/ui/PixelSkillsBanner";
import { useSideShutter } from "@/components/ui/SideShutterTransition";
import { SkillLabel } from "@/components/ui/SkillLabel";
import { cn } from "@/lib/utils";

export interface CertificatesSectionProps {
  certificates: CertificateItem[];
  className?: string;
}

/**
 * Post-Projects Certificates showcase mounted on `/` over `<GridPulse />`,
 * displaying strictly `featured === true` certificates with an interactive
 * `SkillLabel` hover text-roll header triggering the 2-shutter transition into `/certificates`.
 */
export function CertificatesSection({
  certificates,
  className,
}: CertificatesSectionProps) {
  const router = useRouter();
  const pathname = usePathname();
  const sectionRef = useRef<HTMLElement>(null);
  const revealTlRef = useRef<Timeline | null>(null);
  const exitTlRef = useRef<Timeline | null>(null);
  const hasEnteredRef = useRef(false);
  const hasCompletedRevealRef = useRef(false);
  const isExitingRef = useRef(false);
  const [isInView, setIsInView] = useState(false);
  const [isBoundaryRevealed, setIsBoundaryRevealed] = useState(true);
  const { navigateWithShutter, isTransitioning } = useSideShutter();

  const displayedCertificates = useMemo(
    () => certificates.filter((certificate) => certificate.featured === true),
    [certificates],
  );

  useEffect(() => {
    const sectionEl = sectionRef.current;
    if (!sectionEl) return;

    const boundaryHost = sectionEl.closest<HTMLElement>(
      "[data-boundary-revealed]",
    );

    const syncViewportState = () => {
      const rect = sectionEl.getBoundingClientRect();
      setIsInView(rect.top < window.innerHeight * 0.96 && rect.bottom > 0);
    };

    const syncBoundary = () => {
      syncViewportState();
      if (!boundaryHost) {
        setIsBoundaryRevealed(true);
        return;
      }
      setIsBoundaryRevealed(
        boundaryHost.getAttribute("data-boundary-revealed") === "true",
      );
    };

    const checkInViewport = () => {
      syncBoundary();
    };

    checkInViewport();

    const observer = new IntersectionObserver(
      (entries) => {
        const intersecting = entries.some((entry) => entry.isIntersecting);
        setIsInView(intersecting);
      },
      { threshold: 0.01 },
    );
    observer.observe(sectionEl);

    const boundaryObserver = boundaryHost
      ? new MutationObserver(syncBoundary)
      : null;
    if (boundaryHost && boundaryObserver) {
      boundaryObserver.observe(boundaryHost, {
        attributes: true,
        attributeFilter: ["data-boundary-revealed"],
      });
    }

    window.addEventListener("scroll", checkInViewport, { passive: true });
    return () => {
      observer.disconnect();
      boundaryObserver?.disconnect();
      window.removeEventListener("scroll", checkInViewport);
    };
  }, []);

  useEffect(() => {
    if (isInView) {
      router.prefetch("/certificates");
    }
  }, [isInView, router]);

  useEffect(() => {
    const sectionEl = sectionRef.current;
    if (!sectionEl) return;

    const targets = [
      ...sectionEl.querySelectorAll<HTMLElement>(
        "[data-certificates-header], [data-certificate-card]",
      ),
    ];
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const clearInline = () => {
      for (const el of targets) {
        el.style.transform = "";
        el.style.opacity = "";
        el.style.pointerEvents = "";
      }
    };

    const setRevealed = (revealed: boolean) => {
      for (const el of targets) {
        el.dataset.revealed = revealed ? "true" : "false";
      }
    };

    const isInstantReturn =
      sectionEl
        .closest("[data-boundary-revealed]")
        ?.getAttribute("data-instant-reveal") === "true";

    revealTlRef.current?.cancel();
    revealTlRef.current = null;
    exitTlRef.current?.cancel();
    exitTlRef.current = null;
    isExitingRef.current = false;

    if (reduced || (isInView && isBoundaryRevealed && isInstantReturn)) {
      hasEnteredRef.current = true;
      hasCompletedRevealRef.current = true;
      setRevealed(true);
      clearInline();
      return;
    }

    if (!isInView || !isBoundaryRevealed) {
      if (!isBoundaryRevealed) {
        hasEnteredRef.current = false;
        hasCompletedRevealRef.current = false;
        setRevealed(false);
        clearInline();
      } else if (!hasEnteredRef.current) {
        setRevealed(false);
        clearInline();
      }
      return;
    }

    if (hasEnteredRef.current) {
      if (hasCompletedRevealRef.current) {
        setRevealed(true);
        clearInline();
      }
      return;
    }
    hasEnteredRef.current = true;
    hasCompletedRevealRef.current = false;

    const styles = getComputedStyle(document.documentElement);
    const ease = cubicBezier(
      readCssFloat(styles, "--ease-mechanical-p1", 0.23),
      readCssFloat(styles, "--ease-mechanical-p2", 1),
      readCssFloat(styles, "--ease-mechanical-p3", 0.32),
      readCssFloat(styles, "--ease-mechanical-p4", 1),
    );
    const enterY = readCssFloat(styles, "--project-enter-y", 22);
    const enterMs = readCssFloat(styles, "--project-enter-ms", 340);
    const staggerMs = readCssFloat(styles, "--project-stagger-ms", 48);

    setRevealed(false);
    const tl = createTimeline({
      defaults: { ease },
      onComplete: () => {
        if (!hasEnteredRef.current) return;
        hasCompletedRevealRef.current = true;
        setRevealed(true);
        clearInline();
      },
    });

    targets.forEach((el, idx) => {
      tl.add(
        el,
        {
          translateY: [enterY, 0],
          opacity: [0, 1],
          duration: enterMs,
          onBegin: () => {
            el.style.pointerEvents = "auto";
          },
        },
        idx * staggerMs,
      );
    });

    revealTlRef.current = tl;

    return () => {
      isExitingRef.current = false;
      if (!hasCompletedRevealRef.current) {
        hasEnteredRef.current = false;
      }
      revealTlRef.current?.cancel();
      revealTlRef.current = null;
      exitTlRef.current?.cancel();
      exitTlRef.current = null;
    };
  }, [isInView, isBoundaryRevealed, displayedCertificates, pathname]);

  const handleOpenAllCertificates = useCallback(() => {
    if (isExitingRef.current || isTransitioning) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (reduced || !sectionRef.current) {
      navigateWithShutter("/certificates", "forward");
      return;
    }

    isExitingRef.current = true;
    revealTlRef.current?.cancel();
    exitTlRef.current?.cancel();

    const targets = [
      ...sectionRef.current.querySelectorAll<HTMLElement>(
        "[data-certificate-card], [data-certificates-header]",
      ),
    ];
    if (targets.length === 0) {
      isExitingRef.current = false;
      navigateWithShutter("/certificates", "forward");
      return;
    }

    const styles = getComputedStyle(document.documentElement);
    const ease = cubicBezier(
      readCssFloat(styles, "--ease-mechanical-p1", 0.23),
      readCssFloat(styles, "--ease-mechanical-p2", 1),
      readCssFloat(styles, "--ease-mechanical-p3", 0.32),
      readCssFloat(styles, "--ease-mechanical-p4", 1),
    );
    const enterY = readCssFloat(styles, "--project-enter-y", 22);

    const exitTl = createTimeline({
      defaults: { ease },
      onComplete: () => {
        isExitingRef.current = false;
        navigateWithShutter("/certificates", "forward");
      },
    });

    targets.forEach((el, idx) => {
      el.style.pointerEvents = "none";
      exitTl.add(
        el,
        {
          translateY: [0, enterY * 0.7],
          opacity: [1, 0],
          duration: 150,
        },
        idx * 22,
      );
    });

    exitTlRef.current = exitTl;
  }, [isTransitioning, navigateWithShutter]);

  const gridColumnsClass =
    displayedCertificates.length <= 1
      ? "grid-cols-1 max-w-md md:max-w-lg"
      : displayedCertificates.length === 2
        ? "grid-cols-1 md:grid-cols-2 max-w-5xl"
        : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3";

  return (
    <section
      ref={sectionRef}
      id="certificates"
      aria-label="Certificates"
      data-certificates-section
      className={cn(
        "relative flex min-h-[100svh] w-full flex-col justify-center overflow-x-clip border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]",
        className,
      )}
    >
      <GridPulse skipIntro paused={!isInView || !isBoundaryRevealed} />

      <div className="relative z-10 mx-auto flex w-full max-w-[var(--projects-section-max-w)] flex-col justify-center gap-[var(--projects-grid-gap)] px-[var(--stage-inset)] pt-[var(--projects-stage-pad-top)] pb-[var(--projects-stage-pad-bottom)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <SkillLabel
            as="button"
            data-certificates-header="true"
            data-grid-avoid
            data-grid-block
            aria-label="All Certificates"
            onClick={handleOpenAllCertificates}
            className="certificates-header-trigger group"
            fgClassName="px-[var(--card-pad-x)] py-[var(--burin-card-pad-y)] gap-3"
          >
            <span
              aria-hidden="true"
              className="inline-block size-2.5 shrink-0 bg-[var(--accent-pink)]"
            />
            <span className="projects-header-roll font-pixel text-[length:var(--certificates-heading-size)] font-medium leading-[1.08] tracking-[-0.025em]">
              <span data-roll-primary className="text-[var(--text-primary)]">
                Certificates
              </span>
              <span
                data-roll-secondary
                aria-hidden="true"
                className="text-[var(--accent-pink)]"
              >
                All Certificates
              </span>
            </span>
            <span
              aria-hidden="true"
              className="font-mono text-xs text-[var(--accent-pink)]"
            >
              →
            </span>
          </SkillLabel>
        </div>

        {displayedCertificates.length === 0 ? (
          <div
            data-certificate-card="true"
            data-grid-avoid
            data-grid-block
            className="certificate-card max-w-xl"
          >
            <div aria-hidden="true" className="certificate-card-pink" />
            <div className="certificate-card-fg gap-3">
              <p className="font-mono text-sm text-[var(--text-muted)]">
                {certificates.length > 0
                  ? "No featured certificates selected."
                  : "No public certificates configured in service."}
              </p>
              {certificates.length > 0 && (
                <button
                  type="button"
                  onClick={handleOpenAllCertificates}
                  className="self-start font-mono text-[length:var(--project-meta-size)] text-[var(--accent-pink)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                >
                  View all certificates →
                </button>
              )}
            </div>
          </div>
        ) : (
          <ul
            data-certificates-grid
            className={cn(
              "grid w-full gap-[var(--projects-cards-gap)]",
              gridColumnsClass,
            )}
          >
            {displayedCertificates.map((certificate, idx) => (
              <li key={certificate.id} className="flex">
                <CertificateCard certificate={certificate} index={idx} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export default CertificatesSection;
