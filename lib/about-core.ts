import { cacheLife } from "next/cache";

export interface PublicSiteConfig {
  name: string;
  jobTitles: string[];
  statusMessage: string;
  bioSummary: string;
  pfpUrl: string | null;
  resumeUrl: string | null;
  source: "truth-source" | "fallback";
}

const FALLBACK_SITE_CONFIG: PublicSiteConfig = {
  name: "Shibraj",
  jobTitles: [],
  statusMessage: "",
  bioSummary: "",
  pfpUrl: null,
  resumeUrl: null,
  source: "fallback",
};

/**
 * Normalizes TRUTH_SOURCE into the verified public GET /api/v1/config URL.
 * Returns null when unset or not a valid http/https origin.
 */
function resolveConfigEndpoint(rawTruthSource: string | undefined): string | null {
  const trimmed = rawTruthSource?.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    if (cleanPath.endsWith("/api/v1/config")) {
      parsed.pathname = cleanPath;
    } else if (cleanPath.endsWith("/api/v1")) {
      parsed.pathname = `${cleanPath}/config`;
    } else {
      parsed.pathname = `${cleanPath}/api/v1/config`;
    }

    return parsed.toString();
  } catch {
    return null;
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

async function fetchCachedSiteConfig(endpoint: string): Promise<PublicSiteConfig> {
  "use cache";
  cacheLife("minutes");

  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(3500),
    });

    if (!response.ok) {
      return FALLBACK_SITE_CONFIG;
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
      return FALLBACK_SITE_CONFIG;
    }

    const data = payload.data as Record<string, unknown>;
    const name = asNonEmptyString(data.name) ?? FALLBACK_SITE_CONFIG.name;

    return {
      name,
      jobTitles: asStringArray(data.jobTitles),
      statusMessage: asNonEmptyString(data.statusMessage) ?? "",
      bioSummary: asNonEmptyString(data.bioSummary) ?? "",
      pfpUrl: asNonEmptyString(data.pfpUrl),
      resumeUrl: asNonEmptyString(data.resumeUrl),
      source: "truth-source",
    };
  } catch {
    return FALLBACK_SITE_CONFIG;
  }
}

/**
 * Reads global portfolio metadata from TRUTH_SOURCE (about-core GET /api/v1/config)
 * with an automatic safe fallback when unreachable or unconfigured.
 */
export async function getPublicSiteConfig(): Promise<PublicSiteConfig> {
  if (typeof window !== "undefined") {
    throw new Error("getPublicSiteConfig must only run on the server");
  }

  const endpoint = resolveConfigEndpoint(process.env.TRUTH_SOURCE);
  if (!endpoint) {
    return FALLBACK_SITE_CONFIG;
  }

  return fetchCachedSiteConfig(endpoint);
}
