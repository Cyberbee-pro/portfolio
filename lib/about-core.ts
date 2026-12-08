import { connection } from "next/server";

export interface PublicSkill {
  id: string;
  name: string;
  type: string | null;
  logoUrl: string | null;
  featured: boolean;
  weight: number;
}

export interface PublicSiteConfig {
  name: string;
  jobTitles: string[];
  statusMessage: string;
  bio: string;
  bioSummary: string;
  pfpUrl: string | null;
  resumeUrl: string | null;
}

export type ConfigFailureReason =
  | "missing_truth_source"
  | "invalid_truth_source"
  | "unreachable"
  | "invalid_response";

export type PublicSiteConfigResult =
  | { ok: true; config: PublicSiteConfig }
  | { ok: false; reason: ConfigFailureReason };

/**
 * Normalizes TRUTH_SOURCE into a verified GET /api/v1/{resource} endpoint URL.
 * Returns null when unset or not a valid http/https origin.
 */
function resolveApiEndpoint(
  rawTruthSource: string | undefined,
  resource: "config" | "skills"
): { endpoint: string | null; reason?: "missing_truth_source" | "invalid_truth_source" } {
  const trimmed = rawTruthSource?.trim();
  if (!trimmed) {
    return { endpoint: null, reason: "missing_truth_source" };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { endpoint: null, reason: "invalid_truth_source" };
    }

    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    if (cleanPath.endsWith("/api/v1/config") || cleanPath.endsWith("/api/v1/skills")) {
      parsed.pathname = cleanPath.replace(/\/(config|skills)$/, `/${resource}`);
    } else if (cleanPath.endsWith("/api/v1")) {
      parsed.pathname = `${cleanPath}/${resource}`;
    } else {
      parsed.pathname = `${cleanPath}/api/v1/${resource}`;
    }

    return { endpoint: parsed.toString() };
  } catch {
    return { endpoint: null, reason: "invalid_truth_source" };
  }
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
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

/**
 * Reads global portfolio metadata from TRUTH_SOURCE (about-core GET /api/v1/config).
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

    return {
      ok: true,
      config: {
        name,
        jobTitles: asStringArray(data.jobTitles),
        statusMessage,
        bio,
        bioSummary: asNonEmptyString(data.bioSummary) ?? "",
        pfpUrl: asNonEmptyString(data.pfpUrl),
        resumeUrl: asNonEmptyString(data.resumeUrl),
      },
    };
  } catch {
    return { ok: false, reason: "unreachable" };
  }
}

/**
 * Reads structured skills from TRUTH_SOURCE (about-core GET /api/v1/skills).
 * Returns [] if unpopulated or unavailable so no hardcoded fallback skills leak.
 */
export async function getPublicSkills(): Promise<PublicSkill[]> {
  if (typeof window !== "undefined") {
    throw new Error("getPublicSkills must only run on the server");
  }

  await connection();

  const resolved = resolveApiEndpoint(process.env.TRUTH_SOURCE, "skills");
  if (!resolved.endpoint) {
    return [];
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

    return parseSkillEntries(payload.data);
  } catch {
    return [];
  }
}
