"use client";

import { useState } from "react";
import type { ProjectItem } from "@/lib/about-core";
import { cn } from "@/lib/utils";

export interface ProjectCardProps {
  project: ProjectItem;
  index: number;
  className?: string;
}

/**
 * Print-press black-on-pink project card displaying verified backend project
 * metadata, monochrome preview media, stack tags, and external links.
 */
export function ProjectCard({ project, index, className }: ProjectCardProps) {
  const [imageBroken, setImageBroken] = useState(false);
  const formattedIndex = `[${String(index + 1).padStart(2, "0")}]`;
  const hasLinks = Boolean(project.liveUrl || project.repoUrl);

  return (
    <article
      data-project-card="true"
      data-grid-avoid
      className={cn("project-card", className)}
    >
      <div aria-hidden="true" className="project-card-pink" />

      <div className="project-card-fg">
        {project.imageUrl && !imageBroken && (
          <div className="project-card-media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={project.imageUrl}
              alt={`${project.title} preview`}
              loading="lazy"
              decoding="async"
              onError={() => setImageBroken(true)}
              className="aspect-video w-full object-cover"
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
          </div>

          {project.featured && (
            <span className="font-mono text-[length:var(--project-meta-size)] text-[var(--accent-amber)]">
              Featured
            </span>
          )}
        </div>

        <h3 className="font-pixel text-[length:var(--project-title-size)] font-medium leading-[1.2] tracking-[-0.02em] text-[var(--text-primary)]">
          {project.title}
        </h3>

        {project.description && (
          <p className="text-[length:var(--project-body-size)] leading-[1.55] text-[var(--ink-secondary)]">
            {project.description}
          </p>
        )}

        {project.tags.length > 0 && (
          <ul
            aria-label={`${project.title} technologies`}
            className="flex flex-wrap gap-1.5"
          >
            {project.tags.map((tag) => (
              <li
                key={tag}
                className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[length:var(--project-meta-size)] text-[var(--text-muted)]"
              >
                {tag}
              </li>
            ))}
          </ul>
        )}

        {hasLinks && (
          <div className="mt-auto flex flex-wrap items-center gap-4 pt-1">
            {project.liveUrl && (
              <a
                href={project.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1 font-mono text-[length:var(--project-meta-size)] text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--accent-pink)] hover:text-[var(--accent-pink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
              >
                Live
              </a>
            )}
            {project.repoUrl && (
              <a
                href={project.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center border border-[var(--border-subtle)] px-3 py-1 font-mono text-[length:var(--project-meta-size)] text-[var(--ink-secondary)] transition-colors duration-150 hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
              >
                Source
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default ProjectCard;
