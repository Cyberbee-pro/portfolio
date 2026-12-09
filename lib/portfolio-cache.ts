"use client";

import type {
  ProjectItem,
  PublicSiteConfig,
  PublicSkill,
} from "@/lib/about-core";

export interface PortfolioCacheSnapshot {
  siteConfig: PublicSiteConfig;
  skills: PublicSkill[];
  projects: ProjectItem[];
  savedAt: number;
}

const STORAGE_KEY = "portfolio:cache:v1";
const PROJECT_STORAGE_PREFIX = "portfolio:project:v1:";

let memorySnapshot: PortfolioCacheSnapshot | null = null;
const memoryProjectsBySlug = new Map<string, ProjectItem>();

export function persistPortfolioCache(
  siteConfig: PublicSiteConfig,
  skills: PublicSkill[],
  projects: ProjectItem[],
): void {
  const snapshot: PortfolioCacheSnapshot = {
    siteConfig,
    skills,
    projects,
    savedAt: Date.now(),
  };
  memorySnapshot = snapshot;

  for (const project of projects) {
    memoryProjectsBySlug.set(project.slug.toLowerCase(), project);
    memoryProjectsBySlug.set(project.id.toLowerCase(), project);
  }

  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function readPortfolioCache(): PortfolioCacheSnapshot | null {
  if (memorySnapshot) return memorySnapshot;
  if (typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PortfolioCacheSnapshot>;
    if (!parsed.siteConfig || !Array.isArray(parsed.projects)) return null;
    const restored: PortfolioCacheSnapshot = {
      siteConfig: parsed.siteConfig,
      skills: Array.isArray(parsed.skills) ? parsed.skills : [],
      projects: parsed.projects,
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : Date.now(),
    };
    memorySnapshot = restored;
    for (const project of restored.projects) {
      memoryProjectsBySlug.set(project.slug.toLowerCase(), project);
      memoryProjectsBySlug.set(project.id.toLowerCase(), project);
    }
    return restored;
  } catch {
    return null;
  }
}

export function cacheProjectDetail(project: ProjectItem): void {
  const slugKey = project.slug.toLowerCase();
  const idKey = project.id.toLowerCase();
  memoryProjectsBySlug.set(slugKey, project);
  memoryProjectsBySlug.set(idKey, project);

  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${PROJECT_STORAGE_PREFIX}${slugKey}`,
      JSON.stringify(project),
    );
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function readCachedProjectBySlug(slug: string): ProjectItem | null {
  const normalized = slug.trim().toLowerCase();
  const fromMem = memoryProjectsBySlug.get(normalized);
  if (fromMem) return fromMem;

  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(
      `${PROJECT_STORAGE_PREFIX}${normalized}`,
    );
    if (raw) {
      const parsed = JSON.parse(raw) as ProjectItem;
      if (parsed && typeof parsed.slug === "string") {
        memoryProjectsBySlug.set(normalized, parsed);
        return parsed;
      }
    }
  } catch {
    // Fall through to list snapshot lookup
  }

  const snap = readPortfolioCache();
  return (
    snap?.projects.find(
      (item) =>
        item.slug.toLowerCase() === normalized ||
        item.id.toLowerCase() === normalized,
    ) ?? null
  );
}
