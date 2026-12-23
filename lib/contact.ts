export interface ContactPayload {
  name: string;
  email: string;
  message: string;
  website?: string;
}

export interface ContactFieldErrors {
  name?: string;
  email?: string;
  message?: string;
}

export type ContactSubmitResult =
  | { ok: true; id: string | null }
  | {
      ok: false;
      status: number;
      kind: "validation" | "rate_limit" | "network" | "server";
      message: string;
      fieldErrors?: ContactFieldErrors;
    };

export const CONTACT_NAME_MAX = 120;
export const CONTACT_EMAIL_MAX = 180;
export const CONTACT_MESSAGE_MAX = 4000;

/**
 * Mirrors backend email validation with bounded ASCII domain labels and rejects
 * invalid path/control characters such as `/` or whitespace.
 */
export function isValidContactEmail(raw: string): boolean {
  const email = raw.trim();
  if (!email || email.length > CONTACT_EMAIL_MAX) return false;
  if (/[\s/\\<>()[\]:;,\"'\x00-\x1f\x7f]/.test(email)) return false;

  const parts = email.split("@");
  if (parts.length !== 2) return false;

  const [local, domain] = parts;
  if (!local || local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return false;
  }
  if (!/^[a-zA-Z0-9.!#$%&'*+=?^_`{|}~-]+$/.test(local)) return false;

  if (!domain || domain.length > 253 || !domain.includes(".")) return false;
  const labels = domain.split(".");
  if (labels.some((label) => !label || label.length > 63)) return false;
  for (const label of labels) {
    if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label)) {
      return false;
    }
  }
  const tld = labels[labels.length - 1];
  return tld.length >= 2 && /^[a-zA-Z]+$/.test(tld);
}

export function validateContactInput(input: ContactPayload): ContactFieldErrors {
  const errors: ContactFieldErrors = {};
  const name = input.name.trim();
  const email = input.email.trim();
  const message = input.message.trim();

  if (!name) {
    errors.name = "Enter your name.";
  } else if (name.length > CONTACT_NAME_MAX) {
    errors.name = `Name must be ${CONTACT_NAME_MAX} characters or fewer.`;
  }

  if (!email) {
    errors.email = "Enter your email address.";
  } else if (email.length > CONTACT_EMAIL_MAX) {
    errors.email = `Email must be ${CONTACT_EMAIL_MAX} characters or fewer.`;
  } else if (!isValidContactEmail(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (!message) {
    errors.message = "Enter a message.";
  } else if (message.length > CONTACT_MESSAGE_MAX) {
    errors.message = `Message must be ${CONTACT_MESSAGE_MAX} characters or fewer.`;
  }

  return errors;
}

function normalizeContactEndpoint(rawOrigin: string): string | null {
  const trimmed = rawOrigin.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    if (cleanPath.endsWith("/api/v1/contact")) {
      return parsed.toString();
    }
    if (cleanPath.endsWith("/api/v1")) {
      parsed.pathname = `${cleanPath}/contact`;
      return parsed.toString();
    }
    parsed.pathname = `${cleanPath}/api/v1/contact`;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Posts `{ name, email, message, website }` to `${TRUTH_SOURCE}/api/v1/contact`.
 * Returns distinct error categories for validation (`400`), rate limiting (`429`),
 * server faults, and network/CORS failures.
 */
export async function submitContactMessage(
  truthSourceOrigin: string,
  payload: ContactPayload,
): Promise<ContactSubmitResult> {
  const fieldErrors = validateContactInput(payload);
  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      status: 400,
      kind: "validation",
      message: "Check the highlighted fields and try again.",
      fieldErrors,
    };
  }

  const endpoint = normalizeContactEndpoint(truthSourceOrigin);
  if (!endpoint) {
    return {
      ok: false,
      status: 0,
      kind: "network",
      message: "Contact endpoint is not configured.",
    };
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        name: payload.name.trim(),
        email: payload.email.trim(),
        message: payload.message.trim(),
        website: typeof payload.website === "string" ? payload.website : "",
      }),
    });

    let body: Record<string, unknown> | null = null;
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch {
      body = null;
    }

    if (response.ok) {
      const rawId =
        body && typeof body.id === "string"
          ? body.id
          : body &&
              typeof body.data === "object" &&
              body.data !== null &&
              typeof (body.data as Record<string, unknown>).id === "string"
            ? ((body.data as Record<string, unknown>).id as string)
            : null;
      return { ok: true, id: rawId };
    }

    const serverMsg =
      body && typeof body.message === "string" && body.message.trim().length > 0
        ? body.message.trim()
        : null;

    if (response.status === 400) {
      return {
        ok: false,
        status: 400,
        kind: "validation",
        message:
          serverMsg ?? "Some fields are invalid. Check your input and try again.",
      };
    }

    if (response.status === 429) {
      return {
        ok: false,
        status: 429,
        kind: "rate_limit",
        message:
          serverMsg ??
          "Rate limit reached (5 messages per 15 minutes). Please try again later.",
      };
    }

    return {
      ok: false,
      status: response.status,
      kind: "server",
      message:
        serverMsg ?? "Could not send your message right now. Please try again.",
    };
  } catch {
    return {
      ok: false,
      status: 0,
      kind: "network",
      message:
        "Network error reaching the contact service. Check your connection and try again.",
    };
  }
}
