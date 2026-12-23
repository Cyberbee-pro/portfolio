import { readCssFloat } from "@/components/ui/PixelSkillsBanner";

export const STAGE_IDS = [
  "start",
  "bio",
  "skills",
  "projects",
  "certificates",
  "connect",
] as const;

export type StageId = (typeof STAGE_IDS)[number];

export interface StageStops {
  vh: number;
  heroMax: number;
  bio: number;
  skills: number;
  projects: number;
  certificates: number;
  connect: number;
  maxScroll: number;
  /** Normalized ratios inside `.hero-scroll-runway` (0..1) */
  entryEndRatio: number;
  bioSwapStartRatio: number;
  bioSwapSpanRatio: number;
  skillsStartRatio: number;
  skillsSpanRatio: number;
  projectsStartRatio: number;
  projectsSpanRatio: number;
}

export function isStageId(raw: string): raw is StageId {
  return (STAGE_IDS as readonly string[]).includes(raw);
}

export function parseStageHash(rawHash?: string): StageId | null {
  const source =
    rawHash !== undefined
      ? rawHash
      : typeof window !== "undefined"
        ? window.location.hash
        : "";
  const cleaned = source.replace(/^#/, "").trim().toLowerCase();
  return isStageId(cleaned) ? cleaned : null;
}

export function stageIndexOf(id: StageId): number {
  return STAGE_IDS.indexOf(id);
}

/**
 * Compute live pixel `scrollY` stops and normalized HeroRevealStage ratios
 * directly from CSS custom properties (`--hero-scrub-vh`, `--hero-entry-vh`,
 * `--stage-anchor-vh`) and mounted boundary runway DOM geometry.
 */
export function getStageStops(): StageStops {
  const vh = Math.max(1, window.innerHeight);
  const styles = getComputedStyle(document.documentElement);
  const heroEntryVh = Math.max(60, readCssFloat(styles, "--hero-entry-vh", 135));
  const heroScrubVh = Math.max(
    heroEntryVh,
    readCssFloat(styles, "--hero-scrub-vh", 160),
  );
  const anchorVh = Math.max(10, readCssFloat(styles, "--stage-anchor-vh", 25));

  const heroRunway = document.querySelector<HTMLElement>(".hero-scroll-runway");
  const certRunway = document.querySelector<HTMLElement>(
    "[data-cert-boundary-runway]",
  );
  const connectRunway = document.querySelector<HTMLElement>(
    "[data-connect-boundary-runway]",
  );

  const heroMax = heroRunway
    ? Math.max(1, heroRunway.offsetHeight - vh)
    : Math.max(1, Math.round((vh * (heroScrubVh + anchorVh * 3)) / 100));

  const totalRunwayVh = heroScrubVh + anchorVh * 3;
  const entryEndRatio = heroEntryVh / totalRunwayVh;
  const bioSwapStartRatio = (heroEntryVh + 3) / totalRunwayVh;
  const bioSwapSpanRatio = Math.max(
    0.04,
    Math.max(8, heroScrubVh - heroEntryVh - 5) / totalRunwayVh,
  );
  const skillsStartRatio = heroScrubVh / totalRunwayVh;
  const skillsSpanRatio = anchorVh / totalRunwayVh;
  const projectsStartRatio = (heroScrubVh + anchorVh) / totalRunwayVh;
  const projectsSpanRatio = anchorVh / totalRunwayVh;

  const bio = Math.round(heroMax * skillsStartRatio);
  const skills = Math.min(
    heroMax,
    Math.round(heroMax * (skillsStartRatio + skillsSpanRatio)) + 1,
  );
  const projects = Math.min(
    heroMax,
    Math.round(heroMax * (projectsStartRatio + projectsSpanRatio)) + 1,
  );
  const certificates = certRunway
    ? Math.max(
        0,
        Math.round(certRunway.getBoundingClientRect().top + window.scrollY) + 1,
      )
    : heroMax + 1;
  const connect = connectRunway
    ? Math.max(
        0,
        Math.round(connectRunway.getBoundingClientRect().top + window.scrollY) +
          1,
      )
    : certificates + Math.round((vh * anchorVh) / 100);
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);

  return {
    vh,
    heroMax,
    bio,
    skills,
    projects,
    certificates,
    connect,
    maxScroll,
    entryEndRatio,
    bioSwapStartRatio,
    bioSwapSpanRatio,
    skillsStartRatio,
    skillsSpanRatio,
    projectsStartRatio,
    projectsSpanRatio,
  };
}

export function getStageScrollY(id: StageId, stops = getStageStops()): number {
  switch (id) {
    case "start":
      return 0;
    case "bio":
      return stops.bio;
    case "skills":
      return stops.skills;
    case "projects":
      return stops.projects;
    case "certificates":
      return stops.certificates;
    case "connect":
      return Math.min(stops.connect, stops.maxScroll);
  }
}

export function resolveStageIdAtScrollY(
  scrollY: number,
  stops = getStageStops(),
): StageId {
  const tolerance = 16;
  if (scrollY >= stops.connect - tolerance) return "connect";
  if (scrollY >= stops.certificates - tolerance) return "certificates";
  if (scrollY >= stops.projects - tolerance) return "projects";
  if (scrollY >= stops.skills - tolerance) return "skills";
  if (scrollY >= stops.bio - tolerance) return "bio";
  return "start";
}

/**
 * Passively updates the URL fragment via `history.replaceState` without
 * pushing history entries or triggering native browser hash scrolling.
 */
export function replaceStageHash(id: StageId): void {
  if (typeof window === "undefined") return;
  const nextHash = `#${id}`;
  if (window.location.hash === nextHash) return;
  try {
    window.history.replaceState(null, "", nextHash);
  } catch {
    // Ignore restricted history contexts
  }
}

/**
 * Jump instantaneously to a canonical stage stop, sync URL hash, and notify
 * all stage shells/shutters/indicators via `portfolio:jump-sync`.
 */
export function jumpToStageInstant(id: StageId): number {
  const stops = getStageStops();
  const top = getStageScrollY(id, stops);
  window.scrollTo({ top, left: 0, behavior: "instant" });
  replaceStageHash(id);
  window.dispatchEvent(new Event("portfolio:jump-sync"));
  window.dispatchEvent(new Event("scroll"));
  return top;
}

/**
 * Step to an adjacent stage WITHOUT dispatching `portfolio:jump-sync` so the
 * matching inter-stage 10-stripe shutter sweeps cleanly over `StageSoftKeysDock`.
 */
export function stepToStageWithShutter(id: StageId): number {
  const stops = getStageStops();
  const top = getStageScrollY(id, stops);
  window.scrollTo({ top, left: 0, behavior: "instant" });
  replaceStageHash(id);
  window.dispatchEvent(new Event("scroll"));
  return top;
}

/**
 * Read any pending one-shot return target stored before navigating back to `/`.
 */
export function consumePendingReturnStage(): StageId | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem("portfolio:return-target");
    if (!raw) return null;
    window.sessionStorage.removeItem("portfolio:return-target");
    if (raw === "hero") return "start";
    return isStageId(raw) ? raw : null;
  } catch {
    return null;
  }
}
