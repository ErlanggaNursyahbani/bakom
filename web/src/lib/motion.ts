import { gsap } from "gsap";

/**
 * The only door to GSAP. Import from client components only (inside effects). Every helper is a no-op under
 * prefers-reduced-motion and animates transform/opacity only. See DESIGN.md › Motion.
 */

export const DUR = { fast: 0.12, normal: 0.2, slow: 0.32, count: 0.9 } as const;
export const EASE = { out: "expo.out", in: "power2.in", inOut: "power2.inOut" } as const;
/** Per-item stagger; total stagger is capped so long lists don't make people wait. */
const STAGGER = 0.04;
const STAGGER_MAX = 0.3;

export function prefersReducedMotion(): boolean {
  return typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * True when the CSS safety net (globals.css) already revealed the element because hydration was slow:
 * visible, yet GSAP never wrote an inline visibility. Then we leave it alone instead of re-hiding it.
 */
function revealedByCss(el: HTMLElement): boolean {
  return !el.style.visibility && getComputedStyle(el).visibility === "visible";
}

/**
 * Section entrance: children of `container` (marked data-motion="reveal") rise 8px and fade in, staggered.
 * If the CSS safety net already revealed them (slow hydration), nothing moves.
 * Safe under StrictMode's mount → cleanup → mount: the second mount animates again.
 */
export function revealChildren(container: HTMLElement): () => void {
  const items = Array.from(container.children) as HTMLElement[];
  if (items.length === 0) return () => {};
  if (prefersReducedMotion() || revealedByCss(items[0])) {
    gsap.set(items, { autoAlpha: 1 });
    return () => {};
  }
  const each = Math.min(STAGGER, STAGGER_MAX / items.length);
  const tween = gsap.fromTo(
    items,
    { autoAlpha: 0, y: 8 },
    { autoAlpha: 1, y: 0, duration: DUR.slow, ease: EASE.out, stagger: each, clearProps: "transform" },
  );
  return () => {
    tween.kill();
    gsap.set(items, { autoAlpha: 1, clearProps: "transform" });
  };
}

/**
 * KPI count-up: tweens a number from 0 to `to`, writing `format(n)` into `el` each frame,
 * and lands exactly on `finalText` (the server-formatted value).
 */
export function countUp(el: HTMLElement, to: number, format: (n: number) => string, finalText: string): () => void {
  const show = () => {
    el.textContent = finalText;
    gsap.set(el, { autoAlpha: 1 });
  };
  if (prefersReducedMotion() || revealedByCss(el) || !Number.isFinite(to)) {
    show();
    return () => {};
  }
  const state = { n: 0 };
  el.textContent = format(0);
  gsap.set(el, { autoAlpha: 1 });
  const tween = gsap.to(state, {
    n: to,
    duration: DUR.count,
    ease: EASE.out,
    onUpdate: () => {
      el.textContent = format(state.n);
    },
    onComplete: () => {
      el.textContent = finalText;
    },
  });
  return () => {
    tween.kill();
    show();
  };
}

export type SlideFrom = "right" | "bottom" | "left";

const OFFSET: Record<SlideFrom, gsap.TweenVars> = {
  right: { x: 40 },
  left: { x: -40 },
  bottom: { y: 48 },
};

/** Drawer / sheet entrance. */
export function slideIn(el: HTMLElement, from: SlideFrom): void {
  if (prefersReducedMotion()) {
    gsap.set(el, { clearProps: "transform,opacity" });
    return;
  }
  gsap.fromTo(
    el,
    { ...OFFSET[from], opacity: 0 },
    { x: 0, y: 0, opacity: 1, duration: 0.28, ease: EASE.out, clearProps: "transform,opacity" },
  );
}

/** Drawer / sheet exit (faster than the entrance), then `done()`. Stays hidden until the next slideIn. */
export function slideOut(el: HTMLElement, from: SlideFrom, done: () => void): void {
  if (prefersReducedMotion()) {
    done();
    return;
  }
  gsap.to(el, {
    ...OFFSET[from],
    opacity: 0,
    duration: 0.16,
    ease: EASE.in,
    onComplete: done,
  });
}

/**
 * Endless ticker: slides `track` left by `distance` px (the width of one copy of its content) and loops.
 * The caller renders the content twice so the loop is seamless. Null under reduced motion (stays static).
 */
export function marquee(track: HTMLElement, distance: number, pxPerSecond = 40): gsap.core.Tween | null {
  if (prefersReducedMotion() || distance <= 0) return null;
  return gsap.fromTo(track, { x: 0 }, { x: -distance, duration: distance / pxPerSecond, ease: "none", repeat: -1 });
}
