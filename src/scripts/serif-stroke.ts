// The serif tick crosses the main stroke, which hides more of it as the weight grows. Drawn at a
// steady pace it pops, stalls behind the main stroke, then pops again. When its write-on starts,
// retime it at the current weight so time follows the ink that actually shows.
const SAMPLES = 48;
const STEPS = 24;
// Floor on a hidden step's share of the time, so the dash never jumps.
const HIDDEN_PACE = 0.12;
// The pen-like ease-in-out the CSS uses for this stroke (DESIGN.md, Motion).
const ease = (t: number) => {
  const x1 = 0.4, y1 = 0, x2 = 0.2, y2 = 1;
  const bez = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (bez(x1, x2, mid) < t) lo = mid;
    else hi = mid;
  }
  return bez(y1, y2, (lo + hi) / 2);
};

export function retimeSerif(mark: SVGSVGElement) {
  const [main, serif] = mark.querySelectorAll('path');
  if (!main || !serif) return;
  serif.addEventListener(
    'animationstart',
    () => {
      const anim = serif.getAnimations()[0];
      if (!anim) return;
      const radius = Number(getComputedStyle(document.documentElement).getPropertyValue('--stroke')) / 2;
      const mainLen = main.getTotalLength();
      const mainPts = Array.from({ length: 300 }, (_, i) => main.getPointAtLength((mainLen * i) / 299));
      const len = serif.getTotalLength();
      // New ink per step: none on the main stroke's center line, all of it once the serif's
      // leading cap (radius r) clears the main stroke, at distance 2r.
      const weights = Array.from({ length: SAMPLES }, (_, i) => {
        const p = serif.getPointAtLength((len * (i + 0.5)) / SAMPLES);
        const d = Math.min(...mainPts.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
        return Math.max(HIDDEN_PACE, Math.min(1, d / (radius * 2)));
      });
      const cum = [0];
      for (const w of weights) cum.push(cum[cum.length - 1] + w);
      const total = cum[SAMPLES];
      const lengthAt = (v: number) => {
        let i = 0;
        while (i < SAMPLES - 1 && cum[i + 1] < v * total) i++;
        const span = cum[i + 1] - cum[i];
        return (i + (span ? (v * total - cum[i]) / span : 0)) / SAMPLES;
      };
      const frames: Keyframe[] = Array.from({ length: STEPS + 1 }, (_, k) => {
        const t = k / STEPS;
        return { offset: t, strokeDashoffset: String(1 - lengthAt(ease(t))), visibility: k ? 'visible' : 'hidden', easing: 'linear' };
      });
      (anim.effect as KeyframeEffect).setKeyframes(frames);
    },
    { once: true },
  );
}
