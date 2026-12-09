export interface ScrollLockOptions {
  /** Force and hold window.scrollY at 0 for the duration of the lock (used by initial loader). */
  pinToTop?: boolean;
  /** CSS selector for an inner scrollable element allowed to scroll without chaining to document. */
  allowScrollInsideSelector?: string;
}

interface ActiveLockEntry {
  id: number;
  options: ScrollLockOptions;
}

interface SavedScrollStyles {
  htmlOverflow: string;
  htmlOverscroll: string;
  bodyOverflow: string;
  bodyOverscroll: string;
  bodyPaddingRight: string;
}

let nextLockId = 1;
const activeLocks: ActiveLockEntry[] = [];
let savedStyles: SavedScrollStyles | null = null;
let listenersAttached = false;

const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

function hasPinToTopLock(): boolean {
  return activeLocks.some((entry) => entry.options.pinToTop);
}

function shouldBlockScrollEvent(event: WheelEvent | TouchEvent): boolean {
  if (hasPinToTopLock()) return true;

  const target = event.target;
  if (!(target instanceof Element)) return true;

  for (const entry of activeLocks) {
    const selector = entry.options.allowScrollInsideSelector;
    if (!selector) continue;

    const scrollContainer = target.closest<HTMLElement>(selector);
    if (!scrollContainer) continue;

    const canScroll =
      scrollContainer.scrollHeight > scrollContainer.clientHeight + 1;
    if (!canScroll) continue;

    if ("deltaY" in event) {
      const atTop = scrollContainer.scrollTop <= 0 && event.deltaY < 0;
      const atBottom =
        scrollContainer.scrollTop + scrollContainer.clientHeight >=
          scrollContainer.scrollHeight - 1 && event.deltaY > 0;
      if (atTop || atBottom) continue;
    }

    return false;
  }

  return true;
}

function handleWheel(event: WheelEvent): void {
  if (shouldBlockScrollEvent(event)) {
    event.preventDefault();
  }
}

function handleTouchMove(event: TouchEvent): void {
  if (shouldBlockScrollEvent(event)) {
    event.preventDefault();
  }
}

function handleKeyDown(event: KeyboardEvent): void {
  if (!SCROLL_KEYS.has(event.key)) return;
  if (
    event.key === " " &&
    event.target instanceof Element &&
    event.target.closest("button, a, input, textarea, select")
  ) {
    return;
  }
  event.preventDefault();
}

function handleWindowScroll(): void {
  if (hasPinToTopLock() && window.scrollY !== 0) {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }
}

function applyRootLock(): void {
  if (savedStyles !== null) return;

  const html = document.documentElement;
  const body = document.body;
  const scrollbarWidth = window.innerWidth - html.clientWidth;
  const computedBodyPad = Number.parseFloat(getComputedStyle(body).paddingRight) || 0;

  savedStyles = {
    htmlOverflow: html.style.overflow,
    htmlOverscroll: html.style.overscrollBehavior,
    bodyOverflow: body.style.overflow,
    bodyOverscroll: body.style.overscrollBehavior,
    bodyPaddingRight: body.style.paddingRight,
  };

  html.style.overflow = "hidden";
  html.style.overscrollBehavior = "none";
  body.style.overflow = "hidden";
  body.style.overscrollBehavior = "none";
  if (scrollbarWidth > 0) {
    body.style.paddingRight = `${computedBodyPad + scrollbarWidth}px`;
  }

  if (!listenersAttached) {
    window.addEventListener("wheel", handleWheel, {
      passive: false,
      capture: true,
    });
    window.addEventListener("touchmove", handleTouchMove, {
      passive: false,
      capture: true,
    });
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    window.addEventListener("scroll", handleWindowScroll, { passive: true });
    listenersAttached = true;
  }
}

function releaseRootLock(): void {
  if (listenersAttached) {
    window.removeEventListener("wheel", handleWheel, { capture: true });
    window.removeEventListener("touchmove", handleTouchMove, { capture: true });
    window.removeEventListener("keydown", handleKeyDown, { capture: true });
    window.removeEventListener("scroll", handleWindowScroll);
    listenersAttached = false;
  }

  if (savedStyles) {
    const html = document.documentElement;
    const body = document.body;
    html.style.overflow = savedStyles.htmlOverflow;
    html.style.overscrollBehavior = savedStyles.htmlOverscroll;
    body.style.overflow = savedStyles.bodyOverflow;
    body.style.overscrollBehavior = savedStyles.bodyOverscroll;
    body.style.paddingRight = savedStyles.bodyPaddingRight;
    savedStyles = null;
  }
}

/**
 * Ref-counted document scroll lock shared across the initial loader and modals.
 * Locks html/body overflow + overscroll, compensates scrollbar-width shift, and
 * isolates wheel/touchmove/keyboard scrolling until all locks release.
 */
export function acquireScrollLock(options: ScrollLockOptions = {}): () => void {
  const id = nextLockId++;
  activeLocks.push({ id, options });
  applyRootLock();

  if (options.pinToTop) {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    const idx = activeLocks.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      activeLocks.splice(idx, 1);
    }
    if (activeLocks.length === 0) {
      releaseRootLock();
    }
  };
}

/** Force-clears every active document scroll lock (used when bypassing the boot loader on in-app return). */
export function releaseAllScrollLocks(): void {
  activeLocks.length = 0;
  releaseRootLock();
  const html = document.documentElement;
  const body = document.body;
  html.style.overflow = "";
  html.style.overscrollBehavior = "";
  body.style.overflow = "";
  body.style.overscrollBehavior = "";
  body.style.paddingRight = "";
}
