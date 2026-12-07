/** Length of the eased half-screen scroll on d and u. */
const GLIDE_MS = 480;
/** A footnote jump takes at least GLIDE_MS, adds this much per px of travel, and stops at the cap. */
const FOOTNOTE_BASE_MS = 300;
const FOOTNOTE_PX_PER_MS = 4;
const FOOTNOTE_MAX_MS = 900;

// Native smooth scroll starts abruptly, so d and u ease in and out. A press mid-glide extends to
// the new target; a wheel or touch takes over.
export function createGlide(still: MediaQueryList) {
  let end = 0;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  const to = (top: number, ms = GLIDE_MS) => {
    const max = document.documentElement.scrollHeight - innerHeight;
    end = Math.max(0, Math.min(max, top));
    if (still.matches) return void window.scrollTo({ top: end, behavior: 'instant' });
    stop();
    const from = scrollY;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      window.scrollTo({ top: from + (end - from) * e, behavior: 'instant' });
      frame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
  };
  // Lands the element a third of the way down by default so the eye has context; `offset` puts it
  // that many px from the top instead. Longer travel takes longer.
  const toElement = (el: Element, offset = innerHeight / 3) => {
    const top = el.getBoundingClientRect().top + scrollY - offset;
    const travel = Math.abs(top - scrollY);
    to(top, Math.min(FOOTNOTE_MAX_MS, Math.max(GLIDE_MS, FOOTNOTE_BASE_MS + travel / FOOTNOTE_PX_PER_MS)));
    return travel;
  };
  const by = (dy: number) => to((frame ? end : scrollY) + dy);
  addEventListener('wheel', stop, { passive: true });
  addEventListener('touchstart', stop, { passive: true });
  return { by, to, toElement, stop };
}
