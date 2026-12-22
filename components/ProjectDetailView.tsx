"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import type { ProjectItem, ProjectSocialLink } from "@/lib/about-core";
import { AnimatedTooltip } from "@/components/ui/animated-tooltip";
import { ArcGallery } from "@/components/ui/arc-gallery";
import { AsciiDitherMedia } from "@/components/ui/background-ascii-dither";
import { Pragen3DShowcase } from "@/components/ui/Pragen3DShowcase";
import {
  GithubIcon,
  LinkedinBoxLineIcon,
  ThreadsIcon,
  TwitterIcon,
} from "@/components/ui/ProjectIcons";
import { readCssDurationMs } from "@/components/ui/PixelSkillsBanner";
import { SkillLabel } from "@/components/ui/SkillLabel";
import { useSideShutter } from "@/components/ui/SideShutterTransition";
import { cacheProjectDetail } from "@/lib/portfolio-cache";

function renderSocialBrandIcon(social: ProjectSocialLink) {
  const haystack = `${social.label} ${social.url}`.toLowerCase();
  if (haystack.includes("linkedin") || haystack.includes("lnkd.in")) {
    return <LinkedinBoxLineIcon size={16} aria-hidden="true" className="shrink-0" />;
  }
  if (haystack.includes("threads")) {
    return <ThreadsIcon size={16} aria-hidden="true" className="shrink-0" />;
  }
  if (
    haystack.includes("twitter") ||
    haystack.includes("tweeter") ||
    haystack.includes("x.com/")
  ) {
    return <TwitterIcon size={16} aria-hidden="true" className="shrink-0" />;
  }
  if (haystack.includes("github")) {
    return <GithubIcon size={16} aria-hidden="true" className="shrink-0" />;
  }
  return null;
}

export interface ProjectDetailViewProps {
  project: ProjectItem;
}

type MediaTabId = "cover" | "video" | "model3d" | "gallery";

interface MediaTabOption {
  id: MediaTabId;
  label: string;
}

function formatSingleDate(raw: string): string {
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return raw;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed));
}

function formatDateSpan(
  startDate: string | null,
  endDate: string | null,
): string | null {
  if (!startDate && !endDate) return null;
  if (startDate && endDate) {
    return `${formatSingleDate(startDate)} — ${formatSingleDate(endDate)}`;
  }
  if (startDate) return `${formatSingleDate(startDate)} — Present`;
  return endDate ? formatSingleDate(endDate) : null;
}

type ProjectNavigationOrigin = "home" | "all-projects";

const subscribeOriginStore = (callback: () => void) => {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("portfolio:origin-change", callback);
  return () => {
    window.removeEventListener("portfolio:origin-change", callback);
  };
};
function readOriginSnapshot(): ProjectNavigationOrigin {
  if (typeof window === "undefined") return "home";
  try {
    return window.sessionStorage.getItem("portfolio:project-origin") ===
      "all-projects"
      ? "all-projects"
      : "home";
  } catch {
    return "home";
  }
}
const readServerOriginSnapshot = (): ProjectNavigationOrigin => "home";

/**
 * Split Selected Project Page: left metadata blocks & chips wrapped in `SkillLabel`
 * with mirrored `SkillLabel` Back button; right column unified `SkillLabel` media
 * tab switcher toggling cleanly between Cover, Video, 3D, and Gallery.
 */
export function ProjectDetailView({ project }: ProjectDetailViewProps) {
  const router = useRouter();
  const { navigateWithShutter, isTransitioning } = useSideShutter();
  const [coverBroken, setCoverBroken] = useState(false);
  const tabListRef = useRef<HTMLDivElement>(null);
  const origin = useSyncExternalStore(
    subscribeOriginStore,
    readOriginSnapshot,
    readServerOriginSnapshot,
  );

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [project.slug]);

  useEffect(() => {
    cacheProjectDetail(project);
    router.prefetch(origin === "all-projects" ? "/projects" : "/");
  }, [project, router, origin]);

  const availableTabs = useMemo<MediaTabOption[]>(() => {
    const tabs: MediaTabOption[] = [];
    if (project.coverImage && !coverBroken) {
      tabs.push({ id: "cover", label: "Cover" });
    }
    if (project.video) {
      tabs.push({ id: "video", label: "Video" });
    }
    if (project.model3d?.url) {
      tabs.push({ id: "model3d", label: "3D" });
    }
    if (project.gallery.length > 0) {
      tabs.push({ id: "gallery", label: "Gallery" });
    }
    return tabs;
  }, [project.coverImage, project.video, project.model3d, project.gallery.length, coverBroken]);

  const [selectedTab, setSelectedTab] = useState<MediaTabId | null>(
    availableTabs[0]?.id ?? null,
  );
  const [hasSwitchedTab, setHasSwitchedTab] = useState(false);
  const [panelSettled, setPanelSettled] = useState(true);
  const activeTab =
    availableTabs.find((t) => t.id === selectedTab)?.id ??
    availableTabs[0]?.id ??
    null;

  const switchToTab = (nextId: MediaTabId) => {
    if (nextId === activeTab) return;
    setHasSwitchedTab(true);
    setPanelSettled(false);
    setSelectedTab(nextId);
  };

  useEffect(() => {
    if (!activeTab) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const settleMs = reduced
      ? 0
      : readCssDurationMs(
          getComputedStyle(document.documentElement),
          "--media-switch-ms",
          280,
        ) + 24;

    const timer = window.setTimeout(() => {
      setPanelSettled(true);
      window.dispatchEvent(new Event("resize"));
    }, settleMs);

    return () => window.clearTimeout(timer);
  }, [activeTab]);

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLElement>,
    currentIndex: number,
  ) => {
    if (availableTabs.length <= 1) return;
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % availableTabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + availableTabs.length) % availableTabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = availableTabs.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const targetTab = availableTabs[nextIndex];
    if (!targetTab) return;
    switchToTab(targetTab.id);
    const nextBtn = tabListRef.current?.querySelector<HTMLElement>(
      `#media-tab-${targetTab.id}`,
    );
    nextBtn?.focus();
  };

  const dateSpan = formatDateSpan(project.startDate, project.endDate);
  const contributorItems = project.contributors.map((person, idx) => ({
    id: idx + 1,
    name: person.name,
    designation: person.role,
    image: person.avatarUrl ?? undefined,
    href: person.url ?? undefined,
  }));

  const hasAttribution = Boolean(project.creator || project.forkedFrom);

  const backLabel =
    origin === "all-projects" ? "Back to all projects" : "Back to portfolio";

  const handleBackToOrigin = () => {
    if (isTransitioning) return;
    let resolvedOrigin: ProjectNavigationOrigin = origin;
    try {
      resolvedOrigin =
        window.sessionStorage.getItem("portfolio:project-origin") ===
        "all-projects"
          ? "all-projects"
          : "home";
      if (resolvedOrigin === "home") {
        window.sessionStorage.setItem("portfolio:return-target", "projects");
      }
    } catch {
      // Proceed cleanly even when storage is restricted
    }
    navigateWithShutter(
      resolvedOrigin === "all-projects" ? "/projects" : "/#projects",
      "reverse",
    );
  };

  return (
    <main
      data-project-detail
      className="relative isolate min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--ink-primary)] lg:h-[100svh] lg:overflow-hidden"
    >
      <div
        aria-hidden="true"
        data-project-ascii-bg
        className="pointer-events-none fixed inset-0 z-0 opacity-[var(--ascii-backdrop-opacity)]"
      >
        <AsciiDitherMedia mode="ascii" cellSize={16} cursorRadius={160} />
      </div>

      <div
        data-project-detail-content
        className="relative z-10 mx-auto flex w-full max-w-[var(--project-detail-max-w)] flex-col px-[var(--stage-inset)] py-[var(--frame-pad)] lg:h-full lg:min-h-0"
      >
        <div className="mb-6 flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <SkillLabel
            as="button"
            mirrored
            data-project-back
            aria-label={backLabel}
            onClick={handleBackToOrigin}
          >
            <span
              aria-hidden="true"
              className="font-mono text-xs text-[var(--accent-pink)]"
            >
              ←
            </span>
            <span className="font-mono text-xs text-[var(--ink-primary)]">
              {backLabel}
            </span>
            <span
              aria-hidden="true"
              className="inline-block size-2 shrink-0 bg-[var(--accent-pink)]"
            />
          </SkillLabel>

          {project.category && (
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {project.category}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-[var(--project-detail-gap)] lg:min-h-0 lg:flex-1 lg:grid-cols-12 lg:items-stretch">
          {/* Left column: All metadata blocks & chips in SkillLabel */}
          <div
            data-project-detail-left
            className="project-detail-pane flex flex-col gap-6 pb-8 lg:col-span-5 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-3"
          >
            {(project.status || project.featured || dateSpan) && (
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
            )}

            <SkillLabel block data-project-title-box>
              <h1 className="font-pixel text-[length:var(--project-detail-title-size)] font-medium leading-[1.08] tracking-[-0.025em] text-[var(--ink-primary)]">
                {project.title}
              </h1>
            </SkillLabel>

            {project.description && (
              <SkillLabel block data-project-desc-box>
                <p className="text-base leading-[1.6] text-[var(--ink-secondary)]">
                  {project.description}
                </p>
              </SkillLabel>
            )}

            {hasAttribution && (
              <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                {project.creator && (
                  <SkillLabel block data-project-host-box>
                    <div className="flex flex-col gap-1 font-mono text-xs">
                      <span className="text-[var(--text-muted)]">
                        {project.creator.role}
                      </span>
                      <span className="text-[var(--ink-primary)]">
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
                      </span>
                    </div>
                  </SkillLabel>
                )}

                {project.forkedFrom && (
                  <SkillLabel block data-project-forked-box>
                    <div className="flex flex-col gap-1 font-mono text-xs">
                      <span className="text-[var(--text-muted)]">
                        Forked from
                      </span>
                      <span className="text-[var(--ink-primary)]">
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
                      </span>
                    </div>
                  </SkillLabel>
                )}
              </div>
            )}

            {contributorItems.length > 0 && (
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <h2 className="mb-6 font-mono text-xs text-[var(--text-muted)]">
                  Contributors
                </h2>
                <AnimatedTooltip
                  items={contributorItems}
                  className="pl-1 pt-2"
                />
              </div>
            )}

            {project.skills.length > 0 && (
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <h2 className="mb-3 font-mono text-xs text-[var(--text-muted)]">
                  Tech Stack
                </h2>
                <ul className="flex flex-wrap gap-4" data-project-skills-list>
                  {project.skills.map((skillName, idx) => (
                    <li key={skillName} className="inline-flex">
                      <SkillLabel
                        skill={{
                          id: skillName,
                          name: skillName,
                          type: "project",
                          logoUrl: null,
                          featured: false,
                          weight: 0,
                        }}
                        index={idx}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {project.tags.length > 0 && (
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <h2 className="mb-3 font-mono text-xs text-[var(--text-muted)]">
                  Tags
                </h2>
                <ul className="flex flex-wrap gap-4" data-project-tags-list>
                  {project.tags.map((tag) => (
                    <li key={tag} className="inline-flex">
                      <SkillLabel as="span" label={tag} />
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
                    data-project-deploy-link
                    className="inline-flex min-h-10 items-center gap-2 border border-[var(--accent-pink)] bg-[var(--accent-pink)] px-4 py-2 font-mono text-xs font-medium text-[var(--bg-canvas)] transition-opacity duration-150 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                  >
                    <span>Open Deployment</span>
                    <span aria-hidden="true" className="leading-none">
                      ↗
                    </span>
                  </a>
                )}

                {project.github && (
                  <a
                    href={project.github}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-project-github-link
                    className="inline-flex min-h-10 items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 font-mono text-xs text-[var(--ink-primary)] transition-colors duration-150 hover:border-[var(--accent-pink)] hover:text-[var(--accent-pink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                  >
                    <GithubIcon size={16} aria-hidden="true" className="shrink-0" />
                    <span>Github</span>
                    <span aria-hidden="true" className="leading-none">
                      ↗
                    </span>
                  </a>
                )}

                {project.socials.map((social) => (
                  <a
                    key={`${social.label}-${social.url}`}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-project-social-link
                    className="inline-flex min-h-10 items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--ink-secondary)] transition-colors duration-150 hover:border-[var(--text-primary)] hover:text-[var(--ink-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                  >
                    {renderSocialBrandIcon(social)}
                    <span>{social.label}</span>
                    <span aria-hidden="true" className="leading-none">
                      ↗
                    </span>
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Right column: Single unified showcase powered by SkillLabel switcher */}
          <div
            data-project-detail-right
            className="project-detail-pane flex flex-col gap-5 pb-8 lg:col-span-7 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-2"
          >
            {availableTabs.length > 0 && activeTab ? (
              <>
                <div
                  ref={tabListRef}
                  role="tablist"
                  aria-label="Project visual media switcher"
                  data-media-tablist
                  className="flex flex-wrap items-center gap-4"
                >
                  {availableTabs.map((tab, idx) => {
                    const isSelected = tab.id === activeTab;
                    return (
                      <SkillLabel
                        key={tab.id}
                        as="button"
                        id={`media-tab-${tab.id}`}
                        role="tab"
                        aria-selected={isSelected}
                        aria-controls={`media-panel-${tab.id}`}
                        tabIndex={isSelected ? 0 : -1}
                        active={isSelected}
                        data-media-tab={tab.id}
                        onClick={() => switchToTab(tab.id)}
                        onKeyDown={(e) => handleTabKeyDown(e, idx)}
                      >
                        <span
                          aria-hidden="true"
                          className={`inline-block size-2 shrink-0 ${
                            isSelected
                              ? "bg-[var(--accent-pink)]"
                              : "bg-[var(--text-muted)]"
                          }`}
                        />
                        <span
                          className={`font-mono text-xs ${
                            isSelected
                              ? "text-[var(--ink-primary)]"
                              : "text-[var(--ink-secondary)]"
                          }`}
                        >
                          {tab.label}
                        </span>
                      </SkillLabel>
                    );
                  })}
                </div>

                <div
                  id={`media-panel-${activeTab}`}
                  role="tabpanel"
                  aria-labelledby={`media-tab-${activeTab}`}
                  data-media-tabpanel={activeTab}
                  className="w-full overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                >
                  <div
                    key={activeTab}
                    data-media-slide
                    data-animate={hasSwitchedTab ? "true" : "false"}
                    data-settled={panelSettled ? "true" : "false"}
                    onAnimationEnd={() => {
                      setPanelSettled(true);
                      window.dispatchEvent(new Event("resize"));
                    }}
                    className="media-panel-slide w-full"
                  >
                    {activeTab === "cover" && project.coverImage && (
                      <figure className="w-full bg-[var(--bg-canvas)]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={project.coverImage}
                          alt={`${project.title} cover image`}
                          onError={() => setCoverBroken(true)}
                          className="block max-h-[34rem] w-full object-contain"
                        />
                      </figure>
                    )}

                    {activeTab === "video" && project.video && (
                      <video
                        controls
                        playsInline
                        preload="metadata"
                        poster={project.video.poster ?? undefined}
                        src={project.video.url}
                        className="block max-h-[34rem] w-full bg-[var(--bg-canvas)] object-contain"
                      />
                    )}

                    {activeTab === "model3d" && project.model3d?.url && (
                      <Pragen3DShowcase
                        asset={project.model3d}
                        projectTitle={project.title}
                        className="border-0"
                      />
                    )}

                    {activeTab === "gallery" && project.gallery.length > 0 && (
                      <div className="pt-3">
                        <div className="flex items-center justify-between px-4 pb-1 font-mono text-xs text-[var(--text-muted)]">
                          <span>Gallery</span>
                          <span>Drag, scroll, or use arrow keys</span>
                        </div>
                        <ArcGallery
                          key={`${project.slug}-gallery`}
                          items={project.gallery}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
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
