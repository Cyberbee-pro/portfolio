"use client";

import { useState, type KeyboardEvent, type MouseEvent } from "react";
import type { ProjectItem } from "@/lib/about-core";
import { cn } from "@/lib/utils";

export interface ProjectCardProps {
  project: ProjectItem;
  index: number;
  onSelect?: (project: ProjectItem) => void;
  className?: string;
}

/**
 * Print-press black-on-pink project card displaying API cover image,
 * project metadata, stack tags, and side-shutter detail trigger.
 */
export function ProjectCard({
  project,
  index,
  onSelect,
  className,
}: ProjectCardProps) {
  const [imageBroken, setImageBroken] = useState(false);
  const formattedIndex = `[${String(index + 1).padStart(2, "0")}]`;
  const coverSrc =
    project.coverImage ?? project.imageUrl ?? project.gallery[0]?.image ?? null;
  const chipList =
    project.skills.length > 0 ? project.skills : project.tags;
  const hasLinks = Boolean(project.deployedLink || project.github);

  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    if (!onSelect) return;
    if (
      event.target instanceof Element &&
      event.target.closest("a, button[data-external-link]")
    ) {
      return;
    }
    onSelect(project);
  };

  const handleCardKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!onSelect) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    if (
      event.target instanceof Element &&
      event.target.closest("a, button[data-external-link]")
    ) {
      return;
    }
    event.preventDefault();
    onSelect(project);
  };

  return (
    <article
      data-project-card="true"
      data-project-slug={project.slug}
      data-grid-avoid
      role={onSelect ? "button" : undefined}
      tabIndex={onSelect ? 0 : undefined}
      aria-label={onSelect ? `Open ${project.title} details` : undefined}
      onClick={handleCardClick}
      onKeyDown={handleCardKeyDown}
      className={cn(
        "project-card text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-pink)]",
        onSelect && "cursor-pointer",
        className,
      )}
    >
      <div aria-hidden="true" className="project-card-pink" />

      <div className="project-card-fg">
        {coverSrc && !imageBroken && (
          <div className="project-card-media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverSrc}
              alt={`${project.title} cover preview`}
              loading="lazy"
              decoding="async"
              onError={() => setImageBroken(true)}
              className="aspect-video w-full bg-[var(--bg-canvas)] object-contain"
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-block size-2 shrink-0 bg-[var(--accent-pink)]"
            />
            <span className="font-mono text-[length:var(--project-meta-size)] tabular-nums text-[var(--text-muted)]">
              {formattedIndex}
            </span>
            {project.category && (
              <span className="font-mono text-[length:var(--project-meta-size)] text-[var(--text-muted)]">
                · {project.category}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {project.status && (
              <span className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                {project.status}
              </span>
            )}
            {project.featured && (
              <span className="font-mono text-[length:var(--project-meta-size)] text-[var(--accent-amber)]">
                Featured
              </span>
            )}
          </div>
        </div>

        <h3 className="font-pixel text-[length:var(--project-title-size)] font-medium leading-[1.2] tracking-[-0.02em] text-[var(--text-primary)]">
          {project.title}
        </h3>

        {project.description && (
          <p className="line-clamp-2 text-[length:var(--project-body-size)] leading-[1.5] text-[var(--ink-secondary)]">
            {project.description}
          </p>
        )}

        {chipList.length > 0 && (
          <ul
            aria-label={`${project.title} stack`}
            className="flex flex-wrap gap-1.5"
          >
            {chipList.slice(0, 4).map((tag) => (
              <li
                key={tag}
                className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[length:var(--project-meta-size)] text-[var(--text-muted)]"
              >
                {tag}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-2">
          <span className="font-mono text-[length:var(--project-meta-size)] text-[var(--accent-pink)]">
            Inspect case study →
          </span>

          {hasLinks && (
            <div className="flex flex-wrap items-center gap-2.5">
              {project.deployedLink && (
                <a
                  data-external-link
                  href={project.deployedLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex min-h-8 items-center border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-[length:var(--project-meta-size)] text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--accent-pink)] hover:text-[var(--accent-pink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                >
                  Live
                </a>
              )}
              {project.github && (
                <a
                  data-external-link
                  href={project.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex min-h-8 items-center border border-[var(--border-subtle)] px-2.5 py-1 font-mono text-[length:var(--project-meta-size)] text-[var(--ink-secondary)] transition-colors duration-150 hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                >
                  Source
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export default ProjectCard;
