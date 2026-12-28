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

export interface SocialEmailCandidate {
  label: string;
  url: string;
  platform: string;
  icon: string;
}

export const CONTACT_NAME_MAX = 120;
export const CONTACT_EMAIL_MAX = 180;
export const CONTACT_MESSAGE_MAX = 4000;

/**
 * Mirrors strict email validation with bounded ASCII domain labels and rejects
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

function stripMailtoPrefixAndQuery(raw: string): string {
  const trimmed = raw.trim().replace(/^mailto:/i, "");
  const queryIndex = trimmed.indexOf("?");
  return (queryIndex >= 0 ? trimmed.slice(0, queryIndex) : trimmed).trim();
}

/**
 * Resolves the recipient email address dynamically from the `email` entry in
 * `GET /api/v1/config` socials (accepting `mailto:` URLs or bare emails).
 * Strips `mailto:` and query parameters while preserving `+tag` sub-addresses.
 */
export function resolveRecipientEmail(
  socials: ReadonlyArray<SocialEmailCandidate>,
): string | null {
  for (const social of socials) {
    const url = typeof social.url === "string" ? social.url.trim() : "";
    const hint = `${social.icon} ${social.platform} ${social.label}`.toLowerCase();
    const isMailEntry =
      /^mailto:/i.test(url) || hint.includes("email") || hint.includes("mail");
    if (!isMailEntry || !url) continue;

    const candidate = stripMailtoPrefixAndQuery(url);
    if (isValidContactEmail(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Builds a `mailto:` href using `encodeURIComponent` so spaces encode strictly
 * as `%20` (never literal `+` in desktop mail apps) while preserving `+` tags
 * inside the recipient address.
 */
export function buildMailtoHref(
  recipient: string,
  payload: Pick<ContactPayload, "name" | "email" | "message">,
): string {
  const cleanRecipient = stripMailtoPrefixAndQuery(recipient);
  const cleanName = payload.name.trim();
  const cleanEmail = payload.email.trim();
  const cleanMessage = payload.message.trim();

  const subject = `Portfolio inquiry from ${cleanName}`;
  const body = `${cleanMessage}\n\n—\nFrom: ${cleanName} <${cleanEmail}>`;

  return `mailto:${cleanRecipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
