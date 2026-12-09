"use client";

import { useState } from "react";
import type { CertificateItem } from "@/lib/about-core";
import { cn } from "@/lib/utils";

export interface CertificateCardProps {
  certificate: CertificateItem;
  index: number;
  className?: string;
}

function formatCertificateDate(raw: string | null): string | null {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return raw;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed));
}

/**
 * Print-press black-on-pink full-data certificate card displaying unclipped
 * certificate artwork, index/weight badge, issued date, title, organization,
 * full description, and optional credential verification link.
 */
export function CertificateCard({
  certificate,
  index,
  className,
}: CertificateCardProps) {
  const [imageBroken, setImageBroken] = useState(false);
  const formattedIndex = `[${String(index + 1).padStart(2, "0")}]`;
  const formattedDate = formatCertificateDate(certificate.createdAt);

  return (
    <article
      data-certificate-card="true"
      data-certificate-id={certificate.id}
      data-grid-avoid
      data-grid-block
      className={cn("certificate-card text-left", className)}
    >
      <div aria-hidden="true" className="certificate-card-pink" />

      <div className="certificate-card-fg">
        {certificate.image && !imageBroken && (
          <div className="certificate-card-media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={certificate.image}
              alt={`${certificate.title} certificate`}
              loading="lazy"
              decoding="async"
              onError={() => setImageBroken(true)}
              className="block h-auto max-h-72 w-full bg-[var(--bg-canvas)] object-contain"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-block size-2 shrink-0 bg-[var(--accent-pink)]"
            />
            <span className="font-mono text-[length:var(--project-meta-size)] tabular-nums text-[var(--text-muted)]">
              {formattedIndex}
            </span>
            <span className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[length:var(--project-meta-size)] tabular-nums text-[var(--accent-amber)]">
              LV. {certificate.weight}
            </span>
          </div>

          {formattedDate && (
            <time
              dateTime={certificate.createdAt ?? undefined}
              className="font-mono text-[length:var(--project-meta-size)] tabular-nums text-[var(--text-muted)]"
            >
              {formattedDate}
            </time>
          )}
        </div>

        <div className="mt-2 flex flex-col gap-1">
          <h3 className="font-pixel text-[length:var(--project-title-size)] font-medium leading-[1.15] tracking-[-0.02em] text-[var(--text-primary)]">
            {certificate.title}
          </h3>
          {certificate.organization && (
            <p className="font-mono text-[length:var(--project-meta-size)] leading-[1.35] text-[var(--ink-secondary)]">
              {certificate.organization}
            </p>
          )}
        </div>

        {certificate.description && (
          <p className="text-[length:var(--project-body-size)] leading-[1.55] text-[var(--ink-secondary)]">
            {certificate.description}
          </p>
        )}

        {certificate.credentialUri && (
          <div className="mt-auto flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-subtle)] pt-3">
            <a
              href={certificate.credentialUri}
              target="_blank"
              rel="noopener noreferrer"
              data-certificate-verify
              className="inline-flex min-h-10 items-center gap-2 border border-[var(--accent-pink)] bg-[var(--accent-pink)] px-4 py-2 font-mono text-xs font-medium leading-none text-[var(--bg-canvas)] transition-opacity duration-150 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
            >
              <span>Verify</span>
              <span aria-hidden="true" className="leading-none">
                ↗
              </span>
            </a>
          </div>
        )}
      </div>
    </article>
  );
}

export default CertificateCard;
