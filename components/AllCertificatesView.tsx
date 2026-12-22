"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { CertificateItem } from "@/lib/about-core";
import { CertificateCard } from "@/components/ui/CertificateCard";
import { GridPulse } from "@/components/ui/grid-pulse";
import { readCssFloat } from "@/components/ui/PixelSkillsBanner";
import { useSideShutter } from "@/components/ui/SideShutterTransition";
import { SkillLabel } from "@/components/ui/SkillLabel";
import { cn } from "@/lib/utils";

export interface AllCertificatesViewProps {
  certificates: CertificateItem[];
}

/**
 * Full All Certificates catalog rendered at `/certificates` over `<GridPulse />`.
 * Pairs a mirrored `SkillLabel` `Back to portfolio` trigger returning to `/` start
 * with full-data `CertificateCard` entries.
 */
export function AllCertificatesView({
  certificates,
}: AllCertificatesViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const stageRef = useRef<HTMLDivElement>(null);
  const exitTlRef = useRef<Timeline | null>(null);
  const isExitingRef = useRef(false);
  const { navigateWithShutter, isTransitioning } = useSideShutter();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);

  useEffect(() => {
    isExitingRef.current = false;
    exitTlRef.current?.cancel();
    exitTlRef.current = null;

    if (stageRef.current) {
      const els = stageRef.current.querySelectorAll<HTMLElement>(
        "[data-certificate-card], [data-all-certificates-header]",
      );
      for (const el of els) {
        el.style.opacity = "";
        el.style.transform = "";
        el.style.pointerEvents = "";
      }
    }

    router.prefetch("/");
    return () => {
      isExitingRef.current = false;
      exitTlRef.current?.cancel();
      exitTlRef.current = null;
    };
  }, [router, pathname]);

  const navigateWithExit = useCallback(
    (href: string, dir: "forward" | "reverse") => {
      if (isExitingRef.current || isTransitioning) return;
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      if (reduced || !stageRef.current) {
        navigateWithShutter(href, dir);
        return;
      }

      isExitingRef.current = true;
      exitTlRef.current?.cancel();

      const targets = [
        ...stageRef.current.querySelectorAll<HTMLElement>(
          "[data-certificate-card], [data-all-certificates-header]",
        ),
      ];
      if (targets.length === 0) {
        isExitingRef.current = false;
        navigateWithShutter(href, dir);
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
          navigateWithShutter(href, dir);
        },
      });

      targets.forEach((el, idx) => {
        el.style.pointerEvents = "none";
        exitTl.add(
          el,
          {
            translateY: [0, enterY * 0.7],
            opacity: [1, 0],
            duration: 140,
          },
          idx * 18,
        );
      });

      exitTlRef.current = exitTl;
    },
    [isTransitioning, navigateWithShutter],
  );

  const handleBackToPortfolio = () => {
    try {
      window.sessionStorage.setItem("portfolio:return-target", "certificates");
    } catch {
      // Proceed cleanly even when storage is restricted
    }
    navigateWithExit("/#certificates", "reverse");
  };

  const gridColumnsClass =
    certificates.length <= 1
      ? "grid-cols-1 max-w-md md:max-w-lg"
      : certificates.length === 2
        ? "grid-cols-1 md:grid-cols-2 max-w-5xl"
        : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3";

  return (
    <main
      data-all-certificates
      className="relative min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
    >
      <GridPulse skipIntro className="fixed inset-0 z-0" />

      <div
        ref={stageRef}
        className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[var(--projects-section-max-w)] flex-col gap-[var(--projects-grid-gap)] px-[var(--stage-inset)] py-[var(--frame-pad)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-6 border-b border-[var(--border-subtle)] pb-6">
          <SkillLabel
            as="button"
            mirrored
            data-all-certificates-back
            data-grid-avoid
            data-grid-block
            aria-label="Back to portfolio"
            onClick={handleBackToPortfolio}
          >
            <span
              aria-hidden="true"
              className="font-mono text-xs text-[var(--accent-pink)]"
            >
              ←
            </span>
            <span className="font-mono text-xs text-[var(--ink-primary)]">
              Back to portfolio
            </span>
            <span
              aria-hidden="true"
              className="inline-block size-2 shrink-0 bg-[var(--accent-pink)]"
            />
          </SkillLabel>

          <SkillLabel
            data-all-certificates-header
            data-grid-avoid
            data-grid-block
            fgClassName="px-[var(--card-pad-x)] py-[var(--burin-card-pad-y)] gap-3"
          >
            <span
              aria-hidden="true"
              className="inline-block size-2.5 shrink-0 bg-[var(--accent-pink)]"
            />
            <h1 className="font-pixel text-[length:var(--certificates-heading-size)] font-medium leading-[1.08] tracking-[-0.025em] text-[var(--text-primary)]">
              All Certificates
            </h1>
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              [{String(certificates.length).padStart(2, "0")}]
            </span>
          </SkillLabel>
        </div>

        {certificates.length === 0 ? (
          <div className="certificate-card max-w-xl" data-grid-avoid data-grid-block>
            <div aria-hidden="true" className="certificate-card-pink" />
            <div className="certificate-card-fg">
              <p className="font-mono text-sm text-[var(--text-muted)]">
                No public certificates configured in service.
              </p>
            </div>
          </div>
        ) : (
          <ul
            data-all-certificates-grid
            className={cn(
              "my-auto grid w-full gap-[var(--projects-cards-gap)] py-2",
              gridColumnsClass,
            )}
          >
            {certificates.map((certificate, idx) => (
              <li key={certificate.id} className="flex">
                <CertificateCard certificate={certificate} index={idx} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

export default AllCertificatesView;
