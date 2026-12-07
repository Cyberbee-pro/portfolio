<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Styling & Design Tokens

- All colors, shadows, radii, spacing, and type scales must live in `app/globals.css` as `--*` custom properties.
- Components and library modules under `app/`, `components/`, and `lib/` must consume `var(--*)` (or `getComputedStyle(document.documentElement)` when passing colors to Canvas/Three.js) and must never hardcode `#hex`, `rgb()`, `rgba()`, or raw shadow literals.

## Truth Source & Fail-Closed Data

- Never fall back to hardcoded personal copy (such as a fallback name or bio) when `process.env.TRUTH_SOURCE` is missing, invalid, or unreachable.
- Fail closed onto `ConfigErrorScreen` whenever `TRUTH_SOURCE` is unset or `GET /api/v1/config` fails.
