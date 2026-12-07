# Engineering Napkin

## Architecture & Prompts

- **[2026-12-07] Preserve user-supplied prompts and reference code intact**
  - Do instead: Keep user-provided component code and integration instructions complete; adapt only CSS variable bindings and repo paths to satisfy `AGENTS.md`.

## Styling & Design Tokens

- **[2026-12-07] CSS variables only (`app/globals.css`)**
  - Do instead: Define all colors, shadows, radii, and type/spacing tokens as `--*` variables in `app/globals.css` and resolve canvas colors via `getComputedStyle(document.documentElement)` (zero raw `#hex` or `rgb()` literals in `.ts`/`.tsx`).

## Data Integrity

- **[2026-12-07] Fail-closed `TRUTH_SOURCE`**
  - Do instead: Never fall back to hardcoded personal copy when `TRUTH_SOURCE` is unset or unreachable; render `ConfigErrorScreen`.

## Scroll & Motion Performance

- **[2026-12-07] Manual scroll reset & 60fps gating**
  - Do instead: Keep `history.scrollRestoration = "manual"` with top-of-page reset on load, and pause offscreen/inactive `<canvas>` `rAF` loops.
