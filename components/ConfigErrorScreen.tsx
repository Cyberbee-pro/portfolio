import type { ConfigFailureReason } from "@/lib/about-core";
import { DitherBackdrop } from "@/components/DitherBackdrop";

interface ConfigErrorScreenProps {
  reason: ConfigFailureReason;
}

const REASON_MESSAGES: Record<ConfigFailureReason, string> = {
  missing_truth_source:
    "TRUTH_SOURCE is not configured in the server environment.",
  invalid_truth_source:
    "TRUTH_SOURCE does not resolve to a valid HTTP(S) endpoint.",
  unreachable:
    "Unable to reach the portfolio content service at /api/v1/config.",
  invalid_response:
    "The portfolio content service returned an incomplete configuration payload.",
};

/**
 * Fail-closed screen rendered when TRUTH_SOURCE is missing or unreachable.
 * Styled exclusively with app/globals.css CSS variables.
 */
export function ConfigErrorScreen({ reason }: ConfigErrorScreenProps) {
  return (
    <main className="relative flex min-h-dvh w-full items-center justify-center bg-[var(--bg-canvas)] px-[var(--stage-pad-x)] py-[var(--stage-pad-y)]">
      <section
        role="alert"
        aria-label="Configuration unavailable"
        className="dither-stage relative flex min-h-[calc(100dvh-2*var(--stage-pad-y))] w-full max-w-[var(--stage-max-width)] items-center border border-[var(--border-hairline)] p-[var(--frame-pad)]"
      >
        <DitherBackdrop />

        <div className="relative z-10 max-w-xl">
          <div className="hero-card-stack">
            <div aria-hidden="true" className="hero-card-pink" />
            <div className="hero-card-black">
              <p className="text-[length:var(--error-label-size)] font-medium tracking-[0.02em] text-[var(--accent-pink)]">
                Service offline — 503
              </p>
              <h1 className="mt-[var(--error-gap)] font-pixel text-[length:var(--error-title-size)] font-medium leading-[1.15] tracking-[-0.02em] text-[var(--ink-primary)]">
                Truth source offline
              </h1>
              <p className="mt-[var(--error-gap)] text-[length:var(--error-body-size)] leading-[1.5] text-[var(--ink-muted)]">
                {REASON_MESSAGES[reason]}
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
