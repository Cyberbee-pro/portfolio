import { connection } from "next/server";

export interface PublicSkill {
  id: string;
  name: string;
  type: string | null;
  logoUrl: string | null;
  featured: boolean;
  weight: number;
}

export interface ProjectContributor {
  id: string;
  name: string;
  role: string;
  avatarUrl: string | null;
  url: string | null;
}

export interface ProjectSocialLink {
  label: string;
  url: string;
}

export interface Project3DHotspot {
  id: string;
  label: string;
  spec: string;
  x?: number;
  y?: number;
  z?: number;
}

export interface Project3DAsset {
  url: string;
  initialRotation?: [number, number, number];
  enableExplodedView?: boolean;
  hotspots: Project3DHotspot[];
}

export interface ProjectGalleryEntry {
  image: string;
  title: string;
  caption?: string;
  href?: string;
}

export interface ProjectItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string | null;
  tags: string[];
  skills: string[];
  status: string | null;
  featured: boolean;
  order: number;
  startDate: string | null;
  endDate: string | null;
  creator: ProjectContributor | null;
  forkedFrom: { name: string; url: string | null } | null;
  deployedLink: string | null;
  github: string | null;
  liveUrl: string | null;
  repoUrl: string | null;
  coverImage: string | null;
  imageUrl: string | null;
  video: { url: string; poster: string | null } | null;
  model3d: Project3DAsset | null;
  gallery: ProjectGalleryEntry[];
  socials: ProjectSocialLink[];
  contributors: ProjectContributor[];
}

export interface CertificateItem {
  id: string;
  title: string;
  description: string;
  credentialUri: string | null;
  organization: string;
  weight: number;
  featured?: boolean;
  createdAt: string | null;
  image: string | null;
}

export interface PublicSocialLink {
  id: string;
  label: string;
  url: string;
  platform: string;
  icon: string;
  order: number;
  visible: boolean;
}

export interface PublicResumeMeta {
  url: string | null;
  fileName: string;
  updatedAt: string | null;
}

export interface PublicSiteConfig {
  name: string;
  jobTitles: string[];
  statusMessage: string;
  bio: string;
  bioSummary: string;
  pfpUrl: string | null;
  resumeUrl: string | null;
  resume: PublicResumeMeta;
  socials: PublicSocialLink[];
  projects?: ProjectItem[];
  certificates?: CertificateItem[];
}

export type ConfigFailureReason =
  | "missing_truth_source"
  | "invalid_truth_source"
  | "unreachable"
  | "invalid_response";

export type PublicSiteConfigResult =
  | { ok: true; config: PublicSiteConfig }
  | { ok: false; reason: ConfigFailureReason };

export type PublicProjectBySlugResult =
  | { ok: true; project: ProjectItem; config: PublicSiteConfig }
  | { ok: false; reason: ConfigFailureReason | "not_found" };

/**
 * Normalizes TRUTH_SOURCE into a verified GET /api/v1/{resource} endpoint URL.
 * Returns null when unset or not a valid http/https origin.
 */
function resolveApiEndpoint(
  rawTruthSource: string | undefined,
  resource: "config" | "skills" | "projects" | "certificates",
): {
  endpoint: string | null;
  origin: string | null;
  reason?: "missing_truth_source" | "invalid_truth_source";
} {
  const trimmed = rawTruthSource?.trim();
  if (!trimmed) {
    return { endpoint: null, origin: null, reason: "missing_truth_source" };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { endpoint: null, origin: null, reason: "invalid_truth_source" };
    }

    const origin = parsed.origin;
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    if (
      cleanPath.endsWith("/api/v1/config") ||
      cleanPath.endsWith("/api/v1/skills") ||
      cleanPath.endsWith("/api/v1/projects") ||
      cleanPath.endsWith("/api/v1/certificates")
    ) {
      parsed.pathname = cleanPath.replace(
        /\/(config|skills|projects|certificates)$/,
        `/${resource}`,
      );
    } else if (cleanPath.endsWith("/api/v1")) {
      parsed.pathname = `${cleanPath}/${resource}`;
    } else {
      parsed.pathname = `${cleanPath}/api/v1/${resource}`;
    }

    return { endpoint: parsed.toString(), origin };
  } catch {
    return { endpoint: null, origin: null, reason: "invalid_truth_source" };
  }
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function slugifyText(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function asSafeHttpUrl(
  value: unknown,
  apiOrigin?: string | null,
): string | null {
  let raw =
    asNonEmptyString(value) ??
    (typeof value === "object" && value !== null
      ? (asNonEmptyString((value as Record<string, unknown>).url) ??
        asNonEmptyString((value as Record<string, unknown>).src) ??
        asNonEmptyString((value as Record<string, unknown>).secure_url) ??
        asNonEmptyString((value as Record<string, unknown>).href) ??
        asNonEmptyString((value as Record<string, unknown>).link) ??
        asNonEmptyString((value as Record<string, unknown>).value))
      : null);
  if (!raw) return null;

  if (raw.startsWith("/")) {
    if (raw.startsWith("/assets/")) return raw;
    if (apiOrigin) {
      try {
        return new URL(raw, apiOrigin).toString();
      } catch {
        return null;
      }
    }
    return raw;
  }

  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw) && !raw.startsWith("//")) {
    if (
      /^(?:www\.)?[a-zA-Z0-9-]+\.(?:com|org|net|io|dev|ai|app|co|gg|me|xyz|in|edu|tv)(?:\/.*)?$/i.test(
        raw,
      )
    ) {
      raw = `https://${raw}`;
    } else if (apiOrigin) {
      try {
        return new URL(raw.replace(/^\.\//, ""), apiOrigin).toString();
      } catch {
        return null;
      }
    }
  }

  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function inferLabelFromUrl(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./i, "").toLowerCase();
    if (host.includes("github.com")) return "GitHub";
    if (host === "x.com" || host.includes("twitter.com")) return "X";
    if (host.includes("youtube.com") || host === "youtu.be") return "YouTube";
    if (host.includes("linkedin.com")) return "LinkedIn";
    if (host.includes("discord.gg") || host.includes("discord.com")) return "Discord";
    if (host.includes("instagram.com")) return "Instagram";
    if (host.includes("npmjs.com")) return "npm";
    const stem = host.split(".")[0];
    return stem ? stem.charAt(0).toUpperCase() + stem.slice(1) : "Link";
  } catch {
    return "Link";
  }
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => {
      if (typeof item === "string") return item.trim();
      if (typeof item === "object" && item !== null) {
        const obj = item as Record<string, unknown>;
        return asNonEmptyString(obj.name) ?? asNonEmptyString(obj.title) ?? "";
      }
      return "";
    })
    .filter((item) => item.length > 0);
}

function parseDateValue(value: unknown): string | null {
  if (typeof value === "string") {
    return asNonEmptyString(value);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function parseContributor(
  value: unknown,
  fallbackId: string,
  defaultRole: string,
  apiOrigin?: string | null,
): ProjectContributor | null {
  if (typeof value === "string") {
    const name = asNonEmptyString(value);
    if (!name) return null;
    return {
      id: fallbackId,
      name,
      role: defaultRole,
      avatarUrl: null,
      url: null,
    };
  }
  if (typeof value !== "object" || value === null) return null;
  const obj = value as Record<string, unknown>;
  const name =
    asNonEmptyString(obj.name) ??
    asNonEmptyString(obj.username) ??
    asNonEmptyString(obj.handle);
  if (!name) return null;
  const role =
    asNonEmptyString(obj.role) ??
    asNonEmptyString(obj.designation) ??
    asNonEmptyString(obj.title) ??
    defaultRole;
  const avatarUrl =
    asSafeHttpUrl(obj.avatarUrl, apiOrigin) ??
    asSafeHttpUrl(obj.avatar, apiOrigin) ??
    asSafeHttpUrl(obj.image, apiOrigin) ??
    asSafeHttpUrl(obj.imageUrl, apiOrigin);
  const url =
    asSafeHttpUrl(obj.url, apiOrigin) ??
    asSafeHttpUrl(obj.href, apiOrigin) ??
    asSafeHttpUrl(obj.github, apiOrigin) ??
    asSafeHttpUrl(obj.profileUrl, apiOrigin);
  return {
    id:
      asNonEmptyString(obj.id) ??
      asNonEmptyString(obj._id) ??
      `${fallbackId}-${slugifyText(name) || "member"}`,
    name,
    role,
    avatarUrl,
    url,
  };
}

function parseContributors(
  value: unknown,
  apiOrigin?: string | null,
): ProjectContributor[] {
  if (!Array.isArray(value)) return [];
  const list: ProjectContributor[] = [];
  value.forEach((entry, index) => {
    const parsed = parseContributor(
      entry,
      `contributor-${index}`,
      "Contributor",
      apiOrigin,
    );
    if (parsed) list.push(parsed);
  });
  return list;
}

function parseSocials(
  value: unknown,
  apiOrigin?: string | null,
): ProjectSocialLink[] {
  if (Array.isArray(value)) {
    const out: ProjectSocialLink[] = [];
    value.forEach((entry) => {
      if (typeof entry === "string") {
        const url = asSafeHttpUrl(entry, apiOrigin);
        if (url) {
          out.push({ label: inferLabelFromUrl(url), url });
        }
        return;
      }
      if (typeof entry !== "object" || entry === null) return;
      const obj = entry as Record<string, unknown>;
      const url =
        asSafeHttpUrl(obj.url, apiOrigin) ??
        asSafeHttpUrl(obj.href, apiOrigin) ??
        asSafeHttpUrl(obj.link, apiOrigin) ??
        asSafeHttpUrl(obj.value, apiOrigin);
      if (!url) return;
      const label =
        asNonEmptyString(obj.label) ??
        asNonEmptyString(obj.platform) ??
        asNonEmptyString(obj.name) ??
        asNonEmptyString(obj.title) ??
        asNonEmptyString(obj.network) ??
        asNonEmptyString(obj.type) ??
        asNonEmptyString(obj.site) ??
        inferLabelFromUrl(url);
      out.push({ label, url });
    });
    return out;
  }
  if (typeof value === "object" && value !== null) {
    const out: ProjectSocialLink[] = [];
    for (const [key, rawUrl] of Object.entries(
      value as Record<string, unknown>,
    )) {
      const url = asSafeHttpUrl(rawUrl, apiOrigin);
      if (url) {
        out.push({
          label: key.charAt(0).toUpperCase() + key.slice(1),
          url,
        });
      }
    }
    return out;
  }
  return [];
}

function extractNestedLinks(
  value: unknown,
  apiOrigin?: string | null,
): {
  github: string | null;
  deployedLink: string | null;
  socials: ProjectSocialLink[];
} {
  if (!value) {
    return { github: null, deployedLink: null, socials: [] };
  }

  let github: string | null = null;
  let deployedLink: string | null = null;
  const socials: ProjectSocialLink[] = [];

  if (Array.isArray(value)) {
    for (const entry of parseSocials(value, apiOrigin)) {
      if (!github && /^(?:github|repo|repository|source|git)$/i.test(entry.label)) {
        github = entry.url;
      } else if (
        !deployedLink &&
        /^(?:deployed|deployedlink|live|demo|website|site|homepage|app|visit)$/i.test(
          entry.label,
        )
      ) {
        deployedLink = entry.url;
      } else {
        socials.push(entry);
      }
    }
    return { github, deployedLink, socials };
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    github =
      asSafeHttpUrl(obj.github, apiOrigin) ??
      asSafeHttpUrl(obj.githubUrl, apiOrigin) ??
      asSafeHttpUrl(obj.repo, apiOrigin) ??
      asSafeHttpUrl(obj.repoUrl, apiOrigin) ??
      asSafeHttpUrl(obj.repository, apiOrigin) ??
      asSafeHttpUrl(obj.repositoryUrl, apiOrigin) ??
      asSafeHttpUrl(obj.source, apiOrigin) ??
      asSafeHttpUrl(obj.sourceUrl, apiOrigin);
    deployedLink =
      asSafeHttpUrl(obj.deployedLink, apiOrigin) ??
      asSafeHttpUrl(obj.deployed, apiOrigin) ??
      asSafeHttpUrl(obj.liveUrl, apiOrigin) ??
      asSafeHttpUrl(obj.live, apiOrigin) ??
      asSafeHttpUrl(obj.demoUrl, apiOrigin) ??
      asSafeHttpUrl(obj.demo, apiOrigin) ??
      asSafeHttpUrl(obj.website, apiOrigin) ??
      asSafeHttpUrl(obj.homepageUrl, apiOrigin) ??
      asSafeHttpUrl(obj.homepage, apiOrigin) ??
      asSafeHttpUrl(obj.url, apiOrigin);

    const reservedKeys = new Set([
      "github",
      "githuburl",
      "repo",
      "repourl",
      "repository",
      "repositoryurl",
      "source",
      "sourceurl",
      "deployedlink",
      "deployed",
      "liveurl",
      "live",
      "demourl",
      "demo",
      "homepageurl",
      "homepage",
      "website",
      "url",
    ]);

    for (const [key, rawUrl] of Object.entries(obj)) {
      if (reservedKeys.has(key.toLowerCase())) continue;
      const url = asSafeHttpUrl(rawUrl, apiOrigin);
      if (url) {
        socials.push({
          label: key.charAt(0).toUpperCase() + key.slice(1),
          url,
        });
      }
    }
  }

  return { github, deployedLink, socials };
}

function parseForkedFrom(
  value: unknown,
  apiOrigin?: string | null,
): { name: string; url: string | null } | null {
  if (typeof value === "string") {
    const name = asNonEmptyString(value);
    return name ? { name, url: null } : null;
  }
  if (typeof value !== "object" || value === null) return null;
  const obj = value as Record<string, unknown>;
  const name =
    asNonEmptyString(obj.name) ??
    asNonEmptyString(obj.title) ??
    asNonEmptyString(obj.repo);
  const url =
    asSafeHttpUrl(obj.url, apiOrigin) ??
    asSafeHttpUrl(obj.link, apiOrigin) ??
    asSafeHttpUrl(obj.href, apiOrigin);
  if (!name && !url) return null;
  return { name: name ?? url ?? "Upstream", url };
}

function parseVideoAsset(
  value: unknown,
  fallbackPoster: string | null,
  apiOrigin?: string | null,
): { url: string; poster: string | null } | null {
  const directUrl = asSafeHttpUrl(value, apiOrigin);
  if (!directUrl) return null;
  const poster =
    typeof value === "object" && value !== null
      ? (asSafeHttpUrl((value as Record<string, unknown>).poster, apiOrigin) ??
        asSafeHttpUrl(
          (value as Record<string, unknown>).thumbnail,
          apiOrigin,
        ) ??
        fallbackPoster)
      : fallbackPoster;
  return { url: directUrl, poster };
}

const MODEL_3D_EXT_RE = /\.(?:glb|gltf)(?:$|\?)/i;

function is3DAssetUrl(url: string): boolean {
  return MODEL_3D_EXT_RE.test(url);
}

function parseInitialRotation(
  value: unknown,
): [number, number, number] | undefined {
  if (!Array.isArray(value) || value.length < 3) return undefined;
  const x = Number(value[0]);
  const y = Number(value[1]);
  const z = Number(value[2]);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return undefined;
  }
  return [x, y, z];
}

function parse3DAsset(
  value: unknown,
  apiOrigin?: string | null,
): Project3DAsset | null {
  if (!value) return null;
  if (typeof value === "string") {
    const url = asSafeHttpUrl(value, apiOrigin);
    return url ? { url, hotspots: [] } : null;
  }
  if (typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const url =
      asSafeHttpUrl(obj.fileUrl, apiOrigin) ??
      asSafeHttpUrl(obj.url, apiOrigin) ??
      asSafeHttpUrl(obj.model, apiOrigin) ??
      asSafeHttpUrl(obj.modelUrl, apiOrigin) ??
      asSafeHttpUrl(obj.glbUrl, apiOrigin) ??
      asSafeHttpUrl(obj.gltfUrl, apiOrigin) ??
      asSafeHttpUrl(obj.glb, apiOrigin) ??
      asSafeHttpUrl(obj.gltf, apiOrigin) ??
      asSafeHttpUrl(obj.file, apiOrigin) ??
      asSafeHttpUrl(obj.assetUrl, apiOrigin) ??
      asSafeHttpUrl(obj.src, apiOrigin);
    if (!url) return null;

    const initialRotation = parseInitialRotation(obj.initialRotation);
    const enableExplodedView = obj.enableExplodedView === true;

    const hotspotsRaw = Array.isArray(obj.hotspots) ? obj.hotspots : [];
    const hotspots: Project3DHotspot[] = [];
    hotspotsRaw.forEach((entry, index) => {
      if (typeof entry !== "object" || entry === null) return;
      const h = entry as Record<string, unknown>;
      const label = asNonEmptyString(h.label) ?? asNonEmptyString(h.title);
      const spec =
        asNonEmptyString(h.spec) ?? asNonEmptyString(h.description) ?? "";
      if (!label) return;
      hotspots.push({
        id: asNonEmptyString(h.id) ?? `hotspot-${index + 1}`,
        label,
        spec,
        x: typeof h.x === "number" && Number.isFinite(h.x) ? h.x : undefined,
        y: typeof h.y === "number" && Number.isFinite(h.y) ? h.y : undefined,
        z: typeof h.z === "number" && Number.isFinite(h.z) ? h.z : undefined,
      });
    });
    return {
      url,
      initialRotation,
      enableExplodedView,
      hotspots,
    };
  }
  return null;
}

function extract3DFromMediaList(
  value: unknown,
  apiOrigin?: string | null,
): Project3DAsset | null {
  if (!Array.isArray(value)) {
    return null;
  }
  for (const entry of value) {
    if (typeof entry === "string") {
      const url = asSafeHttpUrl(entry, apiOrigin);
      if (url && is3DAssetUrl(url)) {
        return { url, hotspots: [] };
      }
      continue;
    }
    if (typeof entry === "object" && entry !== null) {
      const obj = entry as Record<string, unknown>;
      const entryType = asNonEmptyString(obj.type) ?? "";
      const url =
        asSafeHttpUrl(obj.fileUrl, apiOrigin) ??
        asSafeHttpUrl(obj.url, apiOrigin) ??
        asSafeHttpUrl(obj.modelUrl, apiOrigin) ??
        asSafeHttpUrl(obj.glbUrl, apiOrigin) ??
        asSafeHttpUrl(obj.gltfUrl, apiOrigin) ??
        asSafeHttpUrl(obj.glb, apiOrigin) ??
        asSafeHttpUrl(obj.gltf, apiOrigin) ??
        asSafeHttpUrl(obj.src, apiOrigin) ??
        asSafeHttpUrl(obj.file, apiOrigin);
      if (url && (is3DAssetUrl(url) || /^(?:3d|model|glb|gltf)$/i.test(entryType))) {
        return parse3DAsset({ ...obj, fileUrl: url }, apiOrigin);
      }
    }
  }
  return null;
}

function parseGalleryEntries(
  value: unknown,
  fallbackTitle: string,
  apiOrigin?: string | null,
): ProjectGalleryEntry[] {
  if (!Array.isArray(value)) return [];
  const items: ProjectGalleryEntry[] = [];
  value.forEach((entry, index) => {
    if (typeof entry === "string") {
      const image = asSafeHttpUrl(entry, apiOrigin);
      if (image && !is3DAssetUrl(image)) {
        items.push({
          image,
          title: `${fallbackTitle} #${String(index + 1).padStart(2, "0")}`,
        });
      }
      return;
    }
    if (typeof entry !== "object" || entry === null) return;
    const obj = entry as Record<string, unknown>;
    const entryType = asNonEmptyString(obj.type) ?? "";
    const image =
      asSafeHttpUrl(obj.image, apiOrigin) ??
      asSafeHttpUrl(obj.url, apiOrigin) ??
      asSafeHttpUrl(obj.src, apiOrigin) ??
      asSafeHttpUrl(obj.imageUrl, apiOrigin);
    if (!image || is3DAssetUrl(image) || /^(?:3d|model|glb|gltf)$/i.test(entryType)) {
      return;
    }
    const title =
      asNonEmptyString(obj.title) ??
      asNonEmptyString(obj.label) ??
      asNonEmptyString(obj.alt) ??
      `${fallbackTitle} #${String(index + 1).padStart(2, "0")}`;
    const caption =
      asNonEmptyString(obj.caption) ?? asNonEmptyString(obj.description);
    const href = asSafeHttpUrl(obj.href, apiOrigin) ?? asSafeHttpUrl(obj.link, apiOrigin);
    items.push({
      image,
      title,
      caption: caption ?? undefined,
      href: href ?? undefined,
    });
  });
  return items;
}

function parseSingleProject(
  entry: unknown,
  index: number,
  apiOrigin?: string | null,
): ProjectItem | null {
  if (typeof entry !== "object" || entry === null) return null;
  const item = entry as Record<string, unknown>;
  const title = asNonEmptyString(item.title) ?? asNonEmptyString(item.name);
  if (!title) return null;

  const id =
    asNonEmptyString(item._id) ??
    asNonEmptyString(item.id) ??
    asNonEmptyString(item.slug) ??
    `${slugifyText(title) || "project"}-${index}`;
  const slug =
    asNonEmptyString(item.slug) ?? slugifyText(title) ?? id;
  const description =
    asNonEmptyString(item.description) ??
    asNonEmptyString(item.summary) ??
    asNonEmptyString(item.subtitle) ??
    "";
  const category =
    asNonEmptyString(item.category) ?? asNonEmptyString(item.type);
  const tags = asStringArray(
    item.tags ?? item.technologies ?? item.techStack ?? item.stack,
  );
  const skills = asStringArray(item.skills);
  const status = asNonEmptyString(item.status);
  const startDate = parseDateValue(item.startDate ?? item.startedAt);
  const endDate = parseDateValue(item.endDate ?? item.endedAt ?? item.completedAt);

  const nestedLinks = extractNestedLinks(item.links ?? item.urls, apiOrigin);
  const combinedSocials = [
    ...parseSocials(item.socials, apiOrigin),
    ...parseSocials(item.socialLinks, apiOrigin),
    ...parseSocials(item.social, apiOrigin),
    ...parseSocials(item.externalLinks, apiOrigin),
    ...nestedLinks.socials,
  ];
  const socialGithub = combinedSocials.find((entry) =>
    /^(?:github|repo|repository|source|git)$/i.test(entry.label),
  )?.url;
  const heuristicGithubKey = Object.keys(item).find((k) =>
    /^(?:git(?:hub)?|repo(?:sitory)?|source(?:code)?|code)(?:url|link)?$/i.test(
      k,
    ),
  );
  const heuristicGithub = heuristicGithubKey
    ? asSafeHttpUrl(item[heuristicGithubKey], apiOrigin)
    : null;

  const deployedLink =
    asSafeHttpUrl(item.deployedLink, apiOrigin) ??
    asSafeHttpUrl(item.liveUrl, apiOrigin) ??
    asSafeHttpUrl(item.live, apiOrigin) ??
    asSafeHttpUrl(item.demoUrl, apiOrigin) ??
    asSafeHttpUrl(item.demo, apiOrigin) ??
    asSafeHttpUrl(item.url, apiOrigin) ??
    asSafeHttpUrl(item.homepageUrl, apiOrigin) ??
    asSafeHttpUrl(item.website, apiOrigin) ??
    nestedLinks.deployedLink;
  const github =
    asSafeHttpUrl(item.github, apiOrigin) ??
    asSafeHttpUrl(item.gitHub, apiOrigin) ??
    asSafeHttpUrl(item.githubUrl, apiOrigin) ??
    asSafeHttpUrl(item.gitHubUrl, apiOrigin) ??
    asSafeHttpUrl(item.githubLink, apiOrigin) ??
    asSafeHttpUrl(item.repoUrl, apiOrigin) ??
    asSafeHttpUrl(item.repoLink, apiOrigin) ??
    asSafeHttpUrl(item.repositoryUrl, apiOrigin) ??
    asSafeHttpUrl(item.repository, apiOrigin) ??
    asSafeHttpUrl(item.repo, apiOrigin) ??
    asSafeHttpUrl(item.sourceUrl, apiOrigin) ??
    asSafeHttpUrl(item.sourceCode, apiOrigin) ??
    asSafeHttpUrl(item.source, apiOrigin) ??
    asSafeHttpUrl(item.gitUrl, apiOrigin) ??
    nestedLinks.github ??
    socialGithub ??
    heuristicGithub ??
    null;

  const seenSocialUrls = new Set<string>(
    [deployedLink, github].filter((u): u is string => Boolean(u)),
  );
  const socials: ProjectSocialLink[] = [];
  for (const entry of combinedSocials) {
    if (seenSocialUrls.has(entry.url)) continue;
    seenSocialUrls.add(entry.url);
    socials.push(entry);
  }
  const coverImage =
    asSafeHttpUrl(item.coverImage, apiOrigin) ??
    asSafeHttpUrl(item.cover, apiOrigin) ??
    asSafeHttpUrl(item.imageUrl, apiOrigin) ??
    asSafeHttpUrl(item.image, apiOrigin) ??
    asSafeHttpUrl(item.thumbnailUrl, apiOrigin) ??
    asSafeHttpUrl(item.thumbnail, apiOrigin) ??
    asSafeHttpUrl(item.coverUrl, apiOrigin) ??
    asSafeHttpUrl(item.previewUrl, apiOrigin);

  const creator = parseContributor(
    item.creator ?? item.host ?? item.author,
    `${id}-creator`,
    item.host ? "Host" : "Creator",
    apiOrigin,
  );
  const forkedFrom = parseForkedFrom(item.forkedFrom, apiOrigin);
  const contributors = parseContributors(item.contributors, apiOrigin);
  const video = parseVideoAsset(item.video, coverImage, apiOrigin);
  const heuristic3DKey = Object.keys(item).find((k) =>
    /^(?:3d|three_?d|model3?d?|glb|gltf)(?:_?(?:url|file|asset|model))?$/i.test(
      k,
    ),
  );
  const directModel3d = parse3DAsset(
    item.threeDModel ??
      item.model3d ??
      item["3d"] ??
      item["3dModel"] ??
      item.model3D ??
      item.threeD ??
      item.modelUrl ??
      item.glbUrl ??
      item.gltfUrl ??
      item.glb ??
      item.gltf ??
      item.asset3d ??
      (heuristic3DKey ? item[heuristic3DKey] : null),
    apiOrigin,
  );
  const model3d =
    directModel3d ??
    extract3DFromMediaList(item.media, apiOrigin) ??
    extract3DFromMediaList(item.assets, apiOrigin) ??
    extract3DFromMediaList(item.files, apiOrigin) ??
    null;
  const gallery = parseGalleryEntries(item.gallery, title, apiOrigin);

  const featured = item.featured === true;
  const order =
    typeof item.order === "number" && Number.isFinite(item.order)
      ? item.order
      : typeof item.weight === "number" && Number.isFinite(item.weight)
        ? -item.weight
        : index;

  return {
    id,
    slug,
    title,
    description,
    category,
    tags,
    skills,
    status,
    featured,
    order,
    startDate,
    endDate,
    creator,
    forkedFrom,
    deployedLink,
    github,
    liveUrl: deployedLink,
    repoUrl: github,
    coverImage,
    imageUrl: coverImage,
    video,
    model3d,
    gallery,
    socials,
    contributors,
  };
}

function parseProjectEntries(
  value: unknown,
  apiOrigin?: string | null,
): ProjectItem[] {
  const list = Array.isArray(value)
    ? value
    : typeof value === "object" && value !== null
      ? ((value as Record<string, unknown>).projects ??
        (value as Record<string, unknown>).items)
      : null;
  if (!Array.isArray(list)) {
    return [];
  }

  const parsed: ProjectItem[] = [];
  list.forEach((entry, index) => {
    const project = parseSingleProject(entry, index, apiOrigin);
    if (project) parsed.push(project);
  });

  parsed.sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if (a.order !== b.order) return a.order - b.order;
    return a.title.localeCompare(b.title);
  });

  return parsed;
}

function parseSkillEntries(value: unknown): PublicSkill[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const parsed: PublicSkill[] = [];
  value.forEach((entry, index) => {
    if (typeof entry === "string") {
      const name = asNonEmptyString(entry);
      if (name) {
        parsed.push({
          id: `${name}-${index}`,
          name,
          type: null,
          logoUrl: null,
          featured: false,
          weight: 0,
        });
      }
      return;
    }

    if (typeof entry !== "object" || entry === null) {
      return;
    }
    const item = entry as Record<string, unknown>;
    const name = asNonEmptyString(item.name);
    if (!name) {
      return;
    }
    const rawId = asNonEmptyString(item._id) ?? asNonEmptyString(item.id);
    const rawType =
      asNonEmptyString(item.type) ??
      asNonEmptyString(item.category) ??
      asNonEmptyString(item.tag);
    const logoUrl = asNonEmptyString(item.logoUrl);
    const featured = item.featured === true;
    const weight =
      typeof item.weight === "number" && Number.isFinite(item.weight)
        ? item.weight
        : 0;

    parsed.push({
      id: rawId ?? `${name}-${index}`,
      name,
      type: rawType ? rawType.toLowerCase() : null,
      logoUrl,
      featured,
      weight,
    });
  });

  parsed.sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if (a.weight !== b.weight) return b.weight - a.weight;
    return a.name.localeCompare(b.name);
  });

  return parsed;
}

function parseSingleCertificate(
  entry: unknown,
  index: number,
  apiOrigin?: string | null,
): CertificateItem | null {
  if (typeof entry !== "object" || entry === null) {
    return null;
  }

  const item = entry as Record<string, unknown>;
  const title = asNonEmptyString(item.title) ?? asNonEmptyString(item.name);
  if (!title) {
    return null;
  }

  const id =
    asNonEmptyString(item._id) ??
    asNonEmptyString(item.id) ??
    `${slugifyText(title) || "certificate"}-${index}`;

  const description =
    asNonEmptyString(item.description) ??
    asNonEmptyString(item.summary) ??
    asNonEmptyString(item.detail) ??
    "";

  const credentialUri =
    asSafeHttpUrl(item.credentialUri, apiOrigin) ??
    asSafeHttpUrl(item.credentialUrl, apiOrigin) ??
    asSafeHttpUrl(item.verifyUrl, apiOrigin) ??
    asSafeHttpUrl(item.verificationUrl, apiOrigin) ??
    asSafeHttpUrl(item.link, apiOrigin) ??
    asSafeHttpUrl(item.url, apiOrigin);

  const organization =
    asNonEmptyString(item.organization) ??
    asNonEmptyString(item.issuer) ??
    asNonEmptyString(item.org) ??
    asNonEmptyString(item.provider) ??
    "";

  const weight =
    typeof item.weight === "number" && Number.isFinite(item.weight)
      ? item.weight
      : typeof item.order === "number" && Number.isFinite(item.order)
        ? item.order
        : 0;

  const featured = item.featured === true;

  const createdAt = parseDateValue(
    item.createdAt ?? item.issuedAt ?? item.date ?? item.completedAt,
  );

  const image =
    asSafeHttpUrl(item.image, apiOrigin) ??
    asSafeHttpUrl(item.mediaUrl, apiOrigin) ??
    asSafeHttpUrl(item.imageUrl, apiOrigin) ??
    asSafeHttpUrl(item.certUrl, apiOrigin) ??
    asSafeHttpUrl(item.fileUrl, apiOrigin) ??
    asSafeHttpUrl(item.media, apiOrigin);

  return {
    id,
    title,
    description,
    credentialUri,
    organization,
    weight,
    featured,
    createdAt,
    image,
  };
}

function parseCertificateEntries(
  value: unknown,
  apiOrigin?: string | null,
): CertificateItem[] {
  const list = Array.isArray(value)
    ? value
    : typeof value === "object" && value !== null
      ? ((value as Record<string, unknown>).certificates ??
        (value as Record<string, unknown>).items)
      : null;
  if (!Array.isArray(list)) {
    return [];
  }

  const parsed: CertificateItem[] = [];
  list.forEach((entry, index) => {
    const cert = parseSingleCertificate(entry, index, apiOrigin);
    if (cert) parsed.push(cert);
  });

  parsed.sort((a, b) => {
    const featDiff = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
    if (featDiff !== 0) return featDiff;
    if (a.weight !== b.weight) return a.weight - b.weight;
    return a.title.localeCompare(b.title);
  });

  return parsed;
}

const SERVER_CACHE_TTL_MS = 0;
const globalForCache = globalThis as typeof globalThis & {
  __aboutCoreServerCache?: Map<string, { value: unknown; expiresAt: number }>;
};
const serverCache =
  globalForCache.__aboutCoreServerCache ??
  (globalForCache.__aboutCoreServerCache = new Map());

function readServerCache<T>(key: string): T | null {
  if (SERVER_CACHE_TTL_MS <= 0) return null;
  const entry = serverCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    serverCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function writeServerCache<T>(key: string, value: T): void {
  if (SERVER_CACHE_TTL_MS <= 0) return;
  serverCache.set(key, {
    value,
    expiresAt: Date.now() + SERVER_CACHE_TTL_MS,
  });
}

function asSafeSocialUrl(
  value: unknown,
  apiOrigin?: string | null,
): string | null {
  const raw = asNonEmptyString(value);
  if (!raw) return null;
  if (/[\s\x00-\x1f\x7f]/.test(raw)) return null;

  if (raw.toLowerCase().startsWith("mailto:")) {
    const address = raw.slice(7).split("?")[0]?.trim() ?? "";
    if (
      !address ||
      address.length > 180 ||
      !/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(address)
    ) {
      return null;
    }
    return raw;
  }

  return asSafeHttpUrl(raw, apiOrigin);
}

function parsePublicSocialLinks(
  value: unknown,
  apiOrigin?: string | null,
): PublicSocialLink[] {
  if (!Array.isArray(value)) return [];
  const list: PublicSocialLink[] = [];

  value.forEach((entry, index) => {
    if (typeof entry !== "object" || entry === null) return;
    const obj = entry as Record<string, unknown>;
    if (obj.visible === false) return;

    const label = asNonEmptyString(obj.label);
    const url = asSafeSocialUrl(obj.url, apiOrigin);
    if (!label || !url) return;

    const platform =
      asNonEmptyString(obj.platform) ?? asNonEmptyString(obj.icon) ?? "link";
    const icon = asNonEmptyString(obj.icon) ?? platform;
    const order =
      typeof obj.order === "number" && Number.isFinite(obj.order)
        ? obj.order
        : index;
    const id =
      asNonEmptyString(obj.id) ??
      asNonEmptyString(obj._id) ??
      `${slugifyText(platform) || "social"}-${index}`;

    list.push({
      id,
      label,
      url,
      platform,
      icon,
      order,
      visible: true,
    });
  });

  list.sort((a, b) => a.order - b.order);
  return list;
}

function parsePublicResume(
  topLevelResume: unknown,
  dataResume: unknown,
  fallbackResumeUrl: string | null,
  data: Record<string, unknown>,
  apiOrigin?: string | null,
): PublicResumeMeta {
  const source =
    typeof dataResume === "object" && dataResume !== null
      ? (dataResume as Record<string, unknown>)
      : typeof topLevelResume === "object" && topLevelResume !== null
        ? (topLevelResume as Record<string, unknown>)
        : null;

  const rawUrl = source ? source.url : undefined;
  const resolvedUrl =
    rawUrl === null
      ? null
      : (asSafeHttpUrl(rawUrl, apiOrigin) ?? fallbackResumeUrl);

  const fileName =
    (source ? asNonEmptyString(source.fileName) : null) ??
    asNonEmptyString(data.resumeFileName) ??
    "resume.pdf";

  const updatedAt =
    (source ? parseDateValue(source.updatedAt) : null) ??
    parseDateValue(data.resumeUpdatedAt);

  return {
    url: resolvedUrl,
    fileName,
    updatedAt,
  };
}

/**
 * Exposes the validated http/https origin of TRUTH_SOURCE on the server so
 * client forms can POST directly to `${origin}/api/v1/contact`.
 */
export function getPublicTruthSourceOrigin(): string {
  if (typeof window !== "undefined") {
    throw new Error("getPublicTruthSourceOrigin must only run on the server");
  }
  return resolveApiEndpoint(process.env.TRUTH_SOURCE, "config").origin ?? "";
}

/**
 * Reads global portfolio metadata from TRUTH_SOURCE (about-core GET /api/v1/config).
 * Single public read returning unified `socials` and `resume` alongside SiteConfig.
 * Fails closed without personal copy fallbacks if TRUTH_SOURCE is missing or unreachable.
 */
export async function getPublicSiteConfig(): Promise<PublicSiteConfigResult> {
  if (typeof window !== "undefined") {
    throw new Error("getPublicSiteConfig must only run on the server");
  }

  await connection();

  const resolved = resolveApiEndpoint(process.env.TRUTH_SOURCE, "config");
  if (!resolved.endpoint) {
    return {
      ok: false,
      reason: resolved.reason ?? "missing_truth_source",
    };
  }

  const cacheKey = `config:${resolved.endpoint}`;
  const cached = readServerCache<PublicSiteConfigResult>(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(resolved.endpoint, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    });

    if (!response.ok) {
      return { ok: false, reason: "unreachable" };
    }

    const payload: unknown = await response.json();
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("success" in payload) ||
      payload.success !== true ||
      !("data" in payload) ||
      typeof payload.data !== "object" ||
      payload.data === null
    ) {
      return { ok: false, reason: "invalid_response" };
    }

    const data = payload.data as Record<string, unknown>;
    const name = asNonEmptyString(data.name);
    if (!name) {
      return { ok: false, reason: "invalid_response" };
    }

    const statusMessage = asNonEmptyString(data.statusMessage) ?? "";
    const bio = asNonEmptyString(data.bio) ?? statusMessage;
    const topLevel = payload as Record<string, unknown>;
    const rawResumeUrl = asSafeHttpUrl(data.resumeUrl, resolved.origin);
    const resume = parsePublicResume(
      topLevel.resume,
      data.resume,
      rawResumeUrl,
      data,
      resolved.origin,
    );
    const socials = parsePublicSocialLinks(
      Array.isArray(data.socials) ? data.socials : topLevel.socials,
      resolved.origin,
    );

    const result: PublicSiteConfigResult = {
      ok: true,
      config: {
        name,
        jobTitles: asStringArray(data.jobTitles),
        statusMessage,
        bio,
        bioSummary: asNonEmptyString(data.bioSummary) ?? "",
        pfpUrl: asSafeHttpUrl(data.pfpUrl, resolved.origin),
        resumeUrl: resume.url,
        resume,
        socials,
        projects: parseProjectEntries(data.projects, resolved.origin),
        certificates: parseCertificateEntries(data.certificates, resolved.origin),
      },
    };
    writeServerCache(cacheKey, result);
    return result;
  } catch {
    return { ok: false, reason: "unreachable" };
  }
}

async function fetchTruthResource<T>(
  resource: "skills" | "projects" | "certificates",
  parser: (data: unknown, origin: string | null) => T[],
): Promise<T[]> {
  if (typeof window !== "undefined") {
    throw new Error(`getPublic${resource} must only run on the server`);
  }

  await connection();

  const resolved = resolveApiEndpoint(process.env.TRUTH_SOURCE, resource);
  if (!resolved.endpoint) {
    return [];
  }

  const cacheKey = `${resource}:${resolved.endpoint}`;
  const cached = readServerCache<T[]>(cacheKey);
  if (cached) {
    return cached;
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(resolved.endpoint, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(3500),
      });

      if ((response.status === 429 || response.status === 503) && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 280));
        continue;
      }

      if (!response.ok) {
        return [];
      }

      const payload: unknown = await response.json();
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("success" in payload) ||
        payload.success !== true ||
        !("data" in payload)
      ) {
        return [];
      }

      const parsed = parser(payload.data, resolved.origin);
      writeServerCache(cacheKey, parsed);
      return parsed;
    } catch {
      if (attempt === 1) return [];
    }
  }
  return [];
}

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

function resolveProjectMetadata(
  project: ProjectItem,
  skillNameById: Map<string, string>,
  ownerName?: string,
): ProjectItem {
  const resolvedSkills = project.skills
    .map((entry) => skillNameById.get(entry.toLowerCase()) ?? entry)
    .filter((entry) => !OBJECT_ID_REGEX.test(entry));

  const resolvedCreator =
    project.creator &&
    ownerName &&
    project.creator.name.toLowerCase() === "self"
      ? { ...project.creator, name: ownerName }
      : project.creator;

  return {
    ...project,
    skills: resolvedSkills,
    creator: resolvedCreator,
  };
}

/**
 * Resolves unpopulated skill ObjectIds and owner self-references cleanly
 * without firing redundant backend API requests.
 */
export function resolveProjectsMetadata(
  projects: ProjectItem[],
  skills: PublicSkill[],
  ownerName?: string,
): ProjectItem[] {
  const skillNameById = new Map(
    skills.map((skill) => [skill.id.toLowerCase(), skill.name]),
  );
  return projects.map((project) =>
    resolveProjectMetadata(project, skillNameById, ownerName),
  );
}

/**
 * Reads structured skills from TRUTH_SOURCE (about-core GET /api/v1/skills).
 * Returns [] if unpopulated or unavailable so no hardcoded fallback skills leak.
 */
export async function getPublicSkills(): Promise<PublicSkill[]> {
  return fetchTruthResource("skills", (data) => parseSkillEntries(data));
}

/**
 * Reads curated projects from TRUTH_SOURCE (about-core GET /api/v1/projects).
 * Returns [] when empty or unavailable so zero placeholder projects are invented.
 */
export async function getPublicProjects(): Promise<ProjectItem[]> {
  return fetchTruthResource("projects", (data, origin) =>
    parseProjectEntries(data, origin),
  );
}

/**
 * Reads certificates from TRUTH_SOURCE (about-core GET /api/v1/certificates).
 * Returns [] when empty or unavailable so zero placeholder certificates are invented.
 */
export async function getPublicCertificates(): Promise<CertificateItem[]> {
  return fetchTruthResource("certificates", (data, origin) =>
    parseCertificateEntries(data, origin),
  );
}

/**
 * Reads a single project by slug or id from TRUTH_SOURCE while enforcing
 * fail-closed site configuration checks.
 */
export async function getPublicProjectBySlug(
  rawSlug: string,
): Promise<PublicProjectBySlugResult> {
  if (typeof window !== "undefined") {
    throw new Error("getPublicProjectBySlug must only run on the server");
  }

  const slug = decodeURIComponent(rawSlug).trim();
  if (!slug) {
    return { ok: false, reason: "not_found" };
  }

  const [configResult, skillsList, projectsList] = await Promise.all([
    getPublicSiteConfig(),
    getPublicSkills(),
    fetchTruthResource("projects", (data, origin) =>
      parseProjectEntries(data, origin),
    ),
  ]);

  if (!configResult.ok) {
    return { ok: false, reason: configResult.reason };
  }

  const skillNameById = new Map(
    skillsList.map((skill) => [skill.id.toLowerCase(), skill.name]),
  );
  const ownerName = configResult.config.name;

  const resolved = resolveApiEndpoint(process.env.TRUTH_SOURCE, "projects");
  const detailCacheKey = `project:${resolved.endpoint ?? "none"}:${slug.toLowerCase()}`;
  const cachedSingle = readServerCache<ProjectItem>(detailCacheKey);
  if (cachedSingle) {
    return {
      ok: true,
      project: resolveProjectMetadata(
        cachedSingle,
        skillNameById,
        ownerName,
      ),
      config: configResult.config,
    };
  }

  if (resolved.endpoint) {
    try {
      const detailUrl = `${resolved.endpoint.replace(/\/+$/, "")}/${encodeURIComponent(slug)}`;
      const detailRes = await fetch(detailUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(3500),
      });
      if (detailRes.ok) {
        const detailJson: unknown = await detailRes.json();
        if (
          typeof detailJson === "object" &&
          detailJson !== null &&
          "success" in detailJson &&
          detailJson.success === true &&
          "data" in detailJson
        ) {
          const rawDetail =
            typeof detailJson.data === "object" &&
            detailJson.data !== null &&
            "project" in detailJson.data &&
            typeof (detailJson.data as Record<string, unknown>).project ===
              "object" &&
            (detailJson.data as Record<string, unknown>).project !== null
              ? (detailJson.data as Record<string, unknown>).project
              : detailJson.data;
          const single = parseSingleProject(
            rawDetail,
            0,
            resolved.origin,
          );
          if (single) {
            writeServerCache(detailCacheKey, single);
            return {
              ok: true,
              project: resolveProjectMetadata(
                single,
                skillNameById,
                ownerName,
              ),
              config: configResult.config,
            };
          }
        }
      }
    } catch {
      // Fall back to already fetched project list below
    }
  }

  const candidates =
    projectsList.length > 0 ? projectsList : (configResult.config.projects ?? []);
  const matched = candidates.find(
    (item) =>
      item.slug.toLowerCase() === slug.toLowerCase() ||
      item.id.toLowerCase() === slug.toLowerCase(),
  );

  if (!matched) {
    return { ok: false, reason: "not_found" };
  }

  return {
    ok: true,
    project: resolveProjectMetadata(matched, skillNameById, ownerName),
    config: configResult.config,
  };
}
