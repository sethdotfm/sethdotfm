export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Same curve as --ease-out in global.css, for the Web Animations API.
export const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';

// A CSS cubic-bezier() timing curve as a function, for curves the shorthands above don't cover.
export const cubicBezier = (x1: number, y1: number, x2: number, y2: number) => {
  const bez = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  return (t: number) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (bez(x1, x2, mid) < t) lo = mid;
      else hi = mid;
    }
    return bez(y1, y2, (lo + hi) / 2);
  };
};

export const easings = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  // Quick start and long settle, close to CSS `ease`; not an exact bezier match.
  ease: (t: number) => 1 - (1 - t) ** 2.3,
};

// Returns a cancel function, so each caller can stop its own tween without touching others.
// Under reduced motion the tween jumps to the end.
export const tween = (ms: number, step: (k: number) => void, done?: () => void, ease = easings.inOut) => {
  if (still || ms <= 0) {
    step(1);
    done?.();
    return () => {};
  }
  let id = 0;
  const start = performance.now();
  const frame = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    step(ease(t));
    if (t < 1) id = requestAnimationFrame(frame);
    else done?.();
  };
  id = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(id);
};
