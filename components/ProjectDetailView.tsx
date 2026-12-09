"use client";

import { useState } from "react";
import type { ProjectItem } from "@/lib/about-core";
import { AnimatedTooltip } from "@/components/ui/animated-tooltip";
import { ArcGallery } from "@/components/ui/arc-gallery";
import { Pragen3DShowcase } from "@/components/ui/Pragen3DShowcase";
import { useSideShutter } from "@/components/ui/SideShutterTransition";

export interface ProjectDetailViewProps {
  project: ProjectItem;
}

function formatDateSpan(
  startDate: string | null,
  endDate: string | null,
): string | null {
  if (!startDate && !endDate) return null;
  if (startDate && endDate) return `${startDate} — ${endDate}`;
  if (startDate) return `${startDate} — Present`;
  return endDate;
}

/**
 * Split Selected Project Page layout: text/metadata left (`lg:col-span-5`)
 * paired with cover image, video player, `Pragen3DShowcase`, and `ArcGallery` right (`lg:col-span-7`).
 */
export function ProjectDetailView({ project }: ProjectDetailViewProps) {
  const { navigateWithShutter } = useSideShutter();
  const [coverBroken, setCoverBroken] = useState(false);

  const dateSpan = formatDateSpan(project.startDate, project.endDate);
  const contributorItems = project.contributors.map((person, idx) => ({
    id: idx + 1,
    name: person.name,
    designation: person.role,
    image: person.avatarUrl ?? undefined,
    href: person.url ?? undefined,
  }));

  const hasAttribution = Boolean(project.creator || project.forkedFrom);
  const hasAnyRightMedia = Boolean(
    (project.coverImage && !coverBroken) ||
      project.video ||
      project.model3d ||
      project.gallery.length > 0,
  );

  return (
    <main
      data-project-detail
      className="min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
    >
      <div className="mx-auto w-full max-w-[var(--project-detail-max-w)] px-[var(--stage-inset)] py-[var(--frame-pad)]">
        <div className="mb-8 flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <button
            type="button"
            data-project-back
            onClick={() => navigateWithShutter("/", "reverse")}
            className="inline-flex items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 font-mono text-xs text-[var(--ink-primary)] transition-colors duration-150 hover:border-[var(--accent-pink)] hover:text-[var(--accent-pink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
          >
            <span aria-hidden="true">←</span>
            <span>Back to portfolio</span>
          </button>

          {project.category && (
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {project.category}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-[var(--project-detail-gap)] lg:grid-cols-12 lg:items-start">
          {/* Left column: Text & metadata */}
          <div
            data-project-detail-left
            className="flex flex-col gap-6 lg:col-span-5 lg:sticky lg:top-[var(--stage-inset)]"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              {project.status && (
                <span className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs text-[var(--ink-primary)]">
                  {project.status}
                </span>
              )}
              {project.featured && (
                <span className="border border-[var(--accent-pink)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs text-[var(--accent-pink)]">
                  Featured
                </span>
              )}
              {dateSpan && (
                <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {dateSpan}
                </span>
              )}
            </div>

            <h1 className="font-pixel text-[length:var(--project-detail-title-size)] font-medium leading-[1.08] tracking-[-0.025em] text-[var(--ink-primary)]">
              {project.title}
            </h1>

            {project.description && (
              <p className="text-base leading-relaxed text-[var(--ink-secondary)]">
                {project.description}
              </p>
            )}

            {hasAttribution && (
              <dl className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-4 font-mono text-xs sm:grid-cols-2">
                {project.creator && (
                  <div>
                    <dt className="text-[var(--text-muted)]">
                      {project.creator.role}
                    </dt>
                    <dd className="mt-1 text-[var(--ink-primary)]">
                      {project.creator.url ? (
                        <a
                          href={project.creator.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline decoration-[var(--border-subtle)] underline-offset-4 hover:text-[var(--accent-pink)]"
                        >
                          {project.creator.name}
                        </a>
                      ) : (
                        project.creator.name
                      )}
                    </dd>
                  </div>
                )}

                {project.forkedFrom && (
                  <div>
                    <dt className="text-[var(--text-muted)]">Forked from</dt>
                    <dd className="mt-1 text-[var(--ink-primary)]">
                      {project.forkedFrom.url ? (
                        <a
                          href={project.forkedFrom.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline decoration-[var(--border-subtle)] underline-offset-4 hover:text-[var(--accent-pink)]"
                        >
                          {project.forkedFrom.name}
                        </a>
                      ) : (
                        project.forkedFrom.name
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            )}

            {contributorItems.length > 0 && (
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <h2 className="mb-3 font-mono text-xs text-[var(--text-muted)]">
                  Contributors
                </h2>
                <AnimatedTooltip items={contributorItems} className="pl-1" />
              </div>
            )}

            {project.skills.length > 0 && (
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <h2 className="mb-2.5 font-mono text-xs text-[var(--text-muted)]">
                  Skills
                </h2>
                <ul className="flex flex-wrap gap-2">
                  {project.skills.map((skill) => (
                    <li
                      key={skill}
                      className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs text-[var(--ink-primary)]"
                    >
                      {skill}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {project.tags.length > 0 && (
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <h2 className="mb-2.5 font-mono text-xs text-[var(--text-muted)]">
                  Tags
                </h2>
                <ul className="flex flex-wrap gap-2">
                  {project.tags.map((tag) => (
                    <li
                      key={tag}
                      className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs text-[var(--text-muted)]"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(project.deployedLink ||
              project.github ||
              project.socials.length > 0) && (
              <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-5">
                {project.deployedLink && (
                  <a
                    href={project.deployedLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center border border-[var(--accent-pink)] bg-[var(--accent-pink)] px-4 py-2 font-mono text-xs font-medium text-[var(--bg-canvas)] transition-opacity duration-150 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                  >
                    Open deployment
                  </a>
                )}

                {project.github && (
                  <a
                    href={project.github}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 font-mono text-xs text-[var(--ink-primary)] transition-colors duration-150 hover:border-[var(--accent-pink)] hover:text-[var(--accent-pink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                  >
                    GitHub source
                  </a>
                )}

                {project.socials.map((social) => (
                  <a
                    key={`${social.label}-${social.url}`}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center border border-[var(--border-subtle)] px-3 py-2 font-mono text-xs text-[var(--ink-secondary)] transition-colors duration-150 hover:border-[var(--text-primary)] hover:text-[var(--ink-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                  >
                    {social.label}
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Right column: Visual media */}
          <div
            data-project-detail-right
            className="flex flex-col gap-6 lg:col-span-7"
          >
            {project.coverImage && !coverBroken && (
              <figure className="border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={project.coverImage}
                  alt={`${project.title} cover image`}
                  onError={() => setCoverBroken(true)}
                  className="aspect-video w-full object-cover"
                />
              </figure>
            )}

            {project.video && (
              <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                <video
                  controls
                  playsInline
                  preload="metadata"
                  poster={project.video.poster ?? undefined}
                  src={project.video.url}
                  className="aspect-video w-full bg-[var(--bg-canvas)] object-cover"
                />
              </div>
            )}

            {project.model3d && (
              <Pragen3DShowcase
                asset={project.model3d}
                projectTitle={project.title}
              />
            )}

            {project.gallery.length > 0 && (
              <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] pt-3">
                <div className="flex items-center justify-between px-4 pb-1 font-mono text-xs text-[var(--text-muted)]">
                  <span>Gallery</span>
                  <span>Drag, scroll, or use arrow keys</span>
                </div>
                <ArcGallery items={project.gallery} />
              </div>
            )}

            {!hasAnyRightMedia && (
              <div className="flex min-h-48 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 font-mono text-xs text-[var(--text-muted)]">
                No visual media assets attached to this project entry.
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

export default ProjectDetailView;
