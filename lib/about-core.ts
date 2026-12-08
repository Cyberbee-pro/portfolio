import { connection } from "next/server";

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
 * Normalizes TRUTH_SOURCE into the verified public GET /api/v1/config URL.
 * Returns null when unset or not a valid http/https origin.
 */
function resolveConfigEndpoint(
  rawTruthSource: string | undefined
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
    if (cleanPath.endsWith("/api/v1/config")) {
      parsed.pathname = cleanPath;
    } else if (cleanPath.endsWith("/api/v1")) {
      parsed.pathname = `${cleanPath}/config`;
    } else {
      parsed.pathname = `${cleanPath}/api/v1/config`;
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

/**
 * Reads global portfolio metadata from TRUTH_SOURCE (about-core GET /api/v1/config).
 * Fails closed without personal copy fallbacks if TRUTH_SOURCE is missing or unreachable.
 */
export async function getPublicSiteConfig(): Promise<PublicSiteConfigResult> {
  if (typeof window !== "undefined") {
    throw new Error("getPublicSiteConfig must only run on the server");
  }

  await connection();

  const resolved = resolveConfigEndpoint(process.env.TRUTH_SOURCE);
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
