"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createTimeline, cubicBezier, type Timeline } from "animejs";
import type { PublicResumeMeta, PublicSocialLink } from "@/lib/about-core";
import {
  CONTACT_EMAIL_MAX,
  CONTACT_MESSAGE_MAX,
  CONTACT_NAME_MAX,
  submitContactMessage,
  type ContactFieldErrors,
} from "@/lib/contact";
import { GridPulse } from "@/components/ui/grid-pulse";
import { readCssFloat } from "@/components/ui/PixelSkillsBanner";
import {
  GithubIcon,
  LinkedinBoxLineIcon,
  ThreadsIcon,
  TwitterIcon,
} from "@/components/ui/ProjectIcons";
import { SkillLabel } from "@/components/ui/SkillLabel";
import { cn } from "@/lib/utils";

export interface ConnectFooterSectionProps {
  socials: PublicSocialLink[];
  resume: PublicResumeMeta;
  truthSourceOrigin: string;
  copyrightYear: number;
  className?: string;
}

type JumpTarget = "start" | "skills" | "projects" | "certificates" | "connect";

const JUMP_LINKS: Array<{ id: JumpTarget; label: string }> = [
  { id: "start", label: "Start" },
  { id: "skills", label: "Skills" },
  { id: "projects", label: "Projects" },
  { id: "certificates", label: "Certificates" },
  { id: "connect", label: "Connect" },
];

function formatResumeDate(raw: string | null): string | null {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return raw;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed));
}

function GlobeFallbackIcon() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8" />
      <path d="M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18" />
    </svg>
  );
}

function MailFallbackIcon() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}

function ResumeDocIcon() {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="square"
      aria-hidden="true"
      className="shrink-0 text-[var(--accent-pink)]"
    >
      <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z" />
      <path d="M14 3v5h5" />
      <path d="M9 13h6M9 17h4" />
    </svg>
  );
}

function renderSocialIcon(social: PublicSocialLink) {
  const hint = `${social.icon} ${social.platform} ${social.label}`.toLowerCase();
  if (hint.includes("github")) {
    return <GithubIcon size={16} aria-hidden="true" className="shrink-0" />;
  }
  if (hint.includes("linkedin")) {
    return (
      <LinkedinBoxLineIcon size={16} aria-hidden="true" className="shrink-0" />
    );
  }
  if (hint.includes("threads")) {
    return <ThreadsIcon size={16} aria-hidden="true" className="shrink-0" />;
  }
  if (hint.includes("twitter") || hint.includes("tweeter") || hint === "x") {
    return <TwitterIcon size={16} aria-hidden="true" className="shrink-0" />;
  }
  if (
    social.url.toLowerCase().startsWith("mailto:") ||
    hint.includes("mail") ||
    hint.includes("email")
  ) {
    return <MailFallbackIcon />;
  }
  return <GlobeFallbackIcon />;
}

/**
 * Combined Get in Touch / Footer (`#connect`) stage unveiled by
 * `CertificatesToConnectShutter` over an intensified `<GridPulse />` backdrop.
 */
export function ConnectFooterSection({
  socials,
  resume,
  truthSourceOrigin,
  copyrightYear,
  className,
}: ConnectFooterSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const revealTlRef = useRef<Timeline | null>(null);
  const hasEnteredRef = useRef(false);
  const hasCompletedRevealRef = useRef(false);
  const [isInView, setIsInView] = useState(false);
  const [isBoundaryRevealed, setIsBoundaryRevealed] = useState(true);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    const sectionEl = sectionRef.current;
    if (!sectionEl) return;

    const boundaryHost = sectionEl.closest<HTMLElement>(
      "[data-connect-boundary-shell]",
    );

    const syncViewportState = () => {
      const rect = sectionEl.getBoundingClientRect();
      setIsInView(rect.top < window.innerHeight * 0.96 && rect.bottom > 0);
    };

    const syncBoundary = () => {
      syncViewportState();
      if (!boundaryHost) {
        setIsBoundaryRevealed(true);
        return;
      }
      setIsBoundaryRevealed(
        boundaryHost.getAttribute("data-boundary-revealed") === "true",
      );
    };

    syncBoundary();

    const observer = new IntersectionObserver(
      (entries) => {
        setIsInView(entries.some((entry) => entry.isIntersecting));
      },
      { threshold: 0.01 },
    );
    observer.observe(sectionEl);

    const boundaryObserver = boundaryHost
      ? new MutationObserver(syncBoundary)
      : null;
    if (boundaryHost && boundaryObserver) {
      boundaryObserver.observe(boundaryHost, {
        attributes: true,
        attributeFilter: ["data-boundary-revealed"],
      });
    }

    window.addEventListener("scroll", syncBoundary, { passive: true });
    return () => {
      observer.disconnect();
      boundaryObserver?.disconnect();
      window.removeEventListener("scroll", syncBoundary);
    };
  }, []);

  useEffect(() => {
    const sectionEl = sectionRef.current;
    if (!sectionEl) return;

    const targets = [
      ...sectionEl.querySelectorAll<HTMLElement>("[data-connect-reveal]"),
    ];
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const clearInline = () => {
      for (const el of targets) {
        el.style.transform = "";
        el.style.opacity = "";
        el.style.pointerEvents = "";
      }
    };

    const setRevealed = (revealed: boolean) => {
      for (const el of targets) {
        el.dataset.revealed = revealed ? "true" : "false";
      }
    };

    const isInstantReturn =
      sectionEl
        .closest("[data-connect-boundary-shell]")
        ?.getAttribute("data-instant-reveal") === "true";

    revealTlRef.current?.cancel();
    revealTlRef.current = null;

    if (reduced || (isInView && isBoundaryRevealed && isInstantReturn)) {
      hasEnteredRef.current = true;
      hasCompletedRevealRef.current = true;
      setRevealed(true);
      clearInline();
      return;
    }

    if (!isInView || !isBoundaryRevealed) {
      if (!isBoundaryRevealed) {
        hasEnteredRef.current = false;
        hasCompletedRevealRef.current = false;
        setRevealed(false);
        clearInline();
      } else if (!hasEnteredRef.current) {
        setRevealed(false);
        clearInline();
      }
      return;
    }

    if (hasEnteredRef.current) {
      if (hasCompletedRevealRef.current) {
        setRevealed(true);
        clearInline();
      }
      return;
    }
    hasEnteredRef.current = true;
    hasCompletedRevealRef.current = false;

    const styles = getComputedStyle(document.documentElement);
    const ease = cubicBezier(
      readCssFloat(styles, "--ease-mechanical-p1", 0.23),
      readCssFloat(styles, "--ease-mechanical-p2", 1),
      readCssFloat(styles, "--ease-mechanical-p3", 0.32),
      readCssFloat(styles, "--ease-mechanical-p4", 1),
    );
    const enterY = readCssFloat(styles, "--project-enter-y", 22);
    const enterMs = readCssFloat(styles, "--project-enter-ms", 340);
    const staggerMs = readCssFloat(styles, "--project-stagger-ms", 48);

    setRevealed(false);
    const tl = createTimeline({
      defaults: { ease },
      onComplete: () => {
        if (!hasEnteredRef.current) return;
        hasCompletedRevealRef.current = true;
        setRevealed(true);
        clearInline();
      },
    });

    targets.forEach((el, idx) => {
      tl.add(
        el,
        {
          translateY: [enterY, 0],
          opacity: [0, 1],
          duration: enterMs,
          onBegin: () => {
            el.style.pointerEvents = "auto";
          },
        },
        idx * staggerMs,
      );
    });

    revealTlRef.current = tl;

    return () => {
      if (!hasCompletedRevealRef.current) {
        hasEnteredRef.current = false;
      }
      revealTlRef.current?.cancel();
      revealTlRef.current = null;
    };
  }, [isInView, isBoundaryRevealed]);

  const handleDownloadResume = useCallback(async () => {
    if (!resume.url || downloading) return;
    setDownloading(true);
    try {
      const response = await fetch(resume.url, { mode: "cors" });
      if (!response.ok) throw new Error("download_failed");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = resume.fileName || "resume.pdf";
      anchor.rel = "noopener noreferrer";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch {
      window.open(resume.url, "_blank", "noopener,noreferrer");
    } finally {
      setDownloading(false);
    }
  }, [resume.url, resume.fileName, downloading]);

  const handleJump = useCallback((target: JumpTarget) => {
    const scrollRunway = document.querySelector<HTMLElement>(".hero-scroll-runway");
    const certRunway = document.querySelector<HTMLElement>(
      "[data-cert-boundary-runway]",
    );
    const connectRunway = document.querySelector<HTMLElement>(
      "[data-connect-boundary-runway]",
    );

    const styles = getComputedStyle(document.documentElement);
    const heroMaxScroll = scrollRunway
      ? Math.max(0, scrollRunway.offsetHeight - window.innerHeight)
      : 0;
    const skillsStart = readCssFloat(styles, "--skills-runway-start", 0.25);
    const skillsSpan = readCssFloat(styles, "--skills-runway-span", 0.25);
    const projectsStart = readCssFloat(styles, "--projects-runway-start", 0.5);
    const projectsSpan = readCssFloat(styles, "--projects-runway-span", 0.25);
    const threshold = Math.min(
      1,
      Math.max(0.05, readCssFloat(styles, "--stage-shutter-threshold", 1)),
    );

    let top = 0;
    if (target === "start") {
      top = 0;
    } else if (target === "skills") {
      top = Math.min(
        heroMaxScroll,
        Math.ceil(heroMaxScroll * (skillsStart + skillsSpan * threshold)) + 2,
      );
    } else if (target === "projects") {
      top = Math.min(
        heroMaxScroll,
        Math.ceil(heroMaxScroll * (projectsStart + projectsSpan * threshold)) + 2,
      );
    } else if (target === "certificates" && certRunway) {
      top = Math.max(
        0,
        Math.ceil(certRunway.getBoundingClientRect().top + window.scrollY) + 1,
      );
    } else if (target === "connect" && connectRunway) {
      top = Math.max(
        0,
        Math.ceil(connectRunway.getBoundingClientRect().top + window.scrollY) + 1,
      );
    }

    window.scrollTo({ top, left: 0, behavior: "instant" });
    window.dispatchEvent(new Event("portfolio:jump-sync"));
    window.dispatchEvent(new Event("scroll"));
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setFeedback(null);
    setFieldErrors({});

    const result = await submitContactMessage(truthSourceOrigin, {
      name,
      email,
      message,
      website,
    });

    setSubmitting(false);

    if (result.ok) {
      setName("");
      setEmail("");
      setMessage("");
      setWebsite("");
      setFeedback({
        kind: "success",
        text: "Message sent. I will get back to you soon.",
      });
      return;
    }

    if (result.fieldErrors) {
      setFieldErrors(result.fieldErrors);
    }
    setFeedback({
      kind: "error",
      text: result.message,
    });
  };

  const formattedUpdatedAt = formatResumeDate(resume.updatedAt);

  return (
    <section
      ref={sectionRef}
      id="connect"
      aria-label="Get in touch and footer"
      data-connect-section
      className={cn(
        "relative flex min-h-[100svh] w-full flex-col justify-between overflow-x-clip border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]",
        className,
      )}
    >
      <GridPulse
        skipIntro
        density={2.2}
        paused={!isInView || !isBoundaryRevealed}
      />

      <div className="relative z-10 mx-auto flex min-h-[100svh] w-full max-w-[var(--connect-section-max-w)] flex-1 flex-col gap-[var(--connect-gap)] px-[var(--stage-inset)] pt-[var(--projects-stage-pad-top)] pb-6">
        {/* Main two-column stage */}
        <div className="my-auto grid grid-cols-1 items-start gap-[var(--connect-gap)] lg:grid-cols-12">
          {/* Left column: Get in Touch header + DB socials + compact resume card */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            <div data-connect-reveal className="w-fit">
              <SkillLabel
                data-grid-avoid
                data-grid-block
                fgClassName="px-[var(--card-pad-x)] py-[var(--burin-card-pad-y)] gap-3"
              >
                <span
                  aria-hidden="true"
                  className="inline-block size-2.5 shrink-0 bg-[var(--accent-pink)]"
                />
                <h2 className="font-pixel text-[length:var(--connect-heading-size)] font-medium leading-[1.08] tracking-[-0.025em] text-[var(--text-primary)]">
                  Get in Touch
                </h2>
              </SkillLabel>
            </div>

            {/* DB Social Links */}
            <div
              data-connect-reveal
              data-connect-socials
              data-grid-avoid
              data-grid-block
              className="flex flex-col gap-3"
            >
              <span className="font-mono text-xs text-[var(--text-muted)]">
                Socials
              </span>
              {socials.length === 0 ? (
                <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 font-mono text-xs text-[var(--text-muted)]">
                  No social links published yet.
                </div>
              ) : (
                <ul className="flex flex-wrap gap-3">
                  {socials.map((social) => {
                    const isMailto = social.url
                      .toLowerCase()
                      .startsWith("mailto:");
                    return (
                      <li key={social.id} className="inline-flex">
                        <a
                          href={social.url}
                          target={isMailto ? undefined : "_blank"}
                          rel={isMailto ? undefined : "noopener noreferrer"}
                          data-connect-social-link
                          className="inline-flex min-h-10 items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 font-mono text-xs text-[var(--ink-primary)] transition-colors duration-150 hover:border-[var(--accent-pink)] hover:text-[var(--accent-pink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                        >
                          {renderSocialIcon(social)}
                          <span>{social.label}</span>
                          {!isMailto && (
                            <span aria-hidden="true" className="leading-none">
                              ↗
                            </span>
                          )}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Compact resume.pdf card modeled on CertificateCard */}
            <article
              data-connect-reveal
              data-connect-resume-card
              data-grid-avoid
              data-grid-block
              className="certificate-card max-w-md text-left"
            >
              <div aria-hidden="true" className="certificate-card-pink" />
              <div className="certificate-card-fg">
                <div className="connect-resume-preview">
                  <div className="flex min-w-0 items-center gap-3">
                    <ResumeDocIcon />
                    <div className="min-w-0">
                      <p className="truncate font-pixel text-[length:var(--skill-name-size)] font-medium leading-tight text-[var(--text-primary)]">
                        {resume.fileName}
                      </p>
                      <p className="mt-0.5 font-mono text-[length:var(--project-meta-size)] text-[var(--text-muted)]">
                        {resume.url
                          ? formattedUpdatedAt
                            ? `Updated ${formattedUpdatedAt}`
                            : "PDF Document"
                          : "No resume uploaded"}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--accent-amber)]">
                    PDF
                  </span>
                </div>

                {resume.url ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={resume.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-resume-open
                      className="inline-flex min-h-10 items-center gap-2 border border-[var(--accent-pink)] bg-[var(--accent-pink)] px-4 py-2 font-mono text-xs font-medium leading-none text-[var(--bg-canvas)] transition-opacity duration-150 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
                    >
                      <span>Open</span>
                      <span aria-hidden="true" className="leading-none">
                        ↗
                      </span>
                    </a>
                    <button
                      type="button"
                      onClick={handleDownloadResume}
                      disabled={downloading}
                      data-resume-download
                      className="inline-flex min-h-10 cursor-pointer items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 font-mono text-xs font-medium leading-none text-[var(--ink-primary)] transition-colors duration-150 hover:border-[var(--accent-pink)] hover:text-[var(--accent-pink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)] disabled:cursor-wait disabled:opacity-60"
                    >
                      <span>{downloading ? "Downloading..." : "Download"}</span>
                      <span aria-hidden="true" className="leading-none">
                        ↓
                      </span>
                    </button>
                  </div>
                ) : (
                  <p className="font-mono text-xs text-[var(--text-muted)]">
                    No resume uploaded
                  </p>
                )}
              </div>
            </article>
          </div>

          {/* Right column: SkillLabel-framed Contact Me form */}
          <div data-connect-reveal className="lg:col-span-7">
            <SkillLabel
              block
              data-contact-box
              data-grid-avoid
              data-grid-block
              fgClassName="flex-col items-stretch gap-[var(--connect-form-gap)]"
            >
              <div className="flex w-full items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="inline-block size-2 shrink-0 bg-[var(--accent-pink)]"
                  />
                  <h3 className="font-pixel text-[length:var(--project-title-size)] font-medium leading-[1.1] tracking-[-0.02em] text-[var(--text-primary)]">
                    Contact Me
                  </h3>
                </div>
                <span className="font-mono text-[length:var(--project-meta-size)] tabular-nums text-[var(--text-muted)]">
                  {message.length}/{CONTACT_MESSAGE_MAX}
                </span>
              </div>

              <form
                onSubmit={handleSubmit}
                noValidate
                data-contact-form
                className="flex w-full flex-col gap-[var(--connect-form-gap)]"
              >
                {/* Visually hidden honeypot field */}
                <input
                  type="text"
                  name="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  tabIndex={-1}
                  aria-hidden="true"
                  autoComplete="off"
                  className="connect-honeypot"
                />

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="contact-message" className="sr-only">
                    Message
                  </label>
                  <textarea
                    id="contact-message"
                    name="message"
                    rows={5}
                    maxLength={CONTACT_MESSAGE_MAX}
                    placeholder="enter your message"
                    value={message}
                    onChange={(e) => {
                      setMessage(e.target.value);
                      if (fieldErrors.message) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          message: undefined,
                        }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.message)}
                    aria-describedby={
                      fieldErrors.message ? "contact-message-error" : undefined
                    }
                    className="connect-input min-h-32 resize-y"
                  />
                  {fieldErrors.message && (
                    <span
                      id="contact-message-error"
                      className="font-mono text-xs text-[var(--connect-status-err)]"
                    >
                      {fieldErrors.message}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-[var(--connect-form-gap)] sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="contact-name" className="sr-only">
                      Name
                    </label>
                    <input
                      id="contact-name"
                      name="name"
                      type="text"
                      maxLength={CONTACT_NAME_MAX}
                      autoComplete="name"
                      placeholder="your name?"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (fieldErrors.name) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            name: undefined,
                          }));
                        }
                      }}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={
                        fieldErrors.name ? "contact-name-error" : undefined
                      }
                      className="connect-input"
                    />
                    {fieldErrors.name && (
                      <span
                        id="contact-name-error"
                        className="font-mono text-xs text-[var(--connect-status-err)]"
                      >
                        {fieldErrors.name}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="contact-email" className="sr-only">
                      Email
                    </label>
                    <input
                      id="contact-email"
                      name="email"
                      type="email"
                      maxLength={CONTACT_EMAIL_MAX}
                      autoComplete="email"
                      placeholder="your email id?"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            email: undefined,
                          }));
                        }
                      }}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={
                        fieldErrors.email ? "contact-email-error" : undefined
                      }
                      className="connect-input"
                    />
                    {fieldErrors.email && (
                      <span
                        id="contact-email-error"
                        className="font-mono text-xs text-[var(--connect-status-err)]"
                      >
                        {fieldErrors.email}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="min-h-5 flex-1">
                    {feedback && (
                      <p
                        role={feedback.kind === "error" ? "alert" : "status"}
                        data-contact-feedback={feedback.kind}
                        className={cn(
                          "font-mono text-xs",
                          feedback.kind === "success"
                            ? "text-[var(--connect-status-ok)]"
                            : "text-[var(--connect-status-err)]",
                        )}
                      >
                        {feedback.text}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    data-contact-submit
                    className="inline-flex min-h-10 cursor-pointer items-center gap-2 border border-[var(--accent-pink)] bg-[var(--accent-pink)] px-5 py-2 font-mono text-xs font-medium leading-none text-[var(--bg-canvas)] transition-opacity duration-150 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)] disabled:cursor-wait disabled:opacity-60"
                  >
                    <span>{submitting ? "Sending..." : "Send Message"}</span>
                    <span aria-hidden="true" className="leading-none">
                      ↗
                    </span>
                  </button>
                </div>
              </form>
            </SkillLabel>
          </div>
        </div>

        {/* Integrated footer bar */}
        <footer
          data-connect-reveal
          data-grid-avoid
          data-grid-block
          className="mt-auto flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] pt-5"
        >
          <nav aria-label="Section navigation" data-footer-nav>
            <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {JUMP_LINKS.map((link) => (
                <li key={link.id}>
                  <button
                    type="button"
                    data-footer-jump={link.id}
                    onClick={() => handleJump(link.id)}
                    className="cursor-pointer font-mono text-xs text-[var(--ink-secondary)] transition-colors duration-150 hover:text-[var(--accent-pink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-pink)]"
                  >
                    {link.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <p
            data-footer-copyright
            className="font-mono text-xs text-[var(--text-muted)]"
          >
            © {copyrightYear} Shibraj Das aka Cyberbee-pro
          </p>
        </footer>
      </div>
    </section>
  );
}

export default ConnectFooterSection;
