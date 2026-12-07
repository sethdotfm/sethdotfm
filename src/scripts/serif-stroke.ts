// The serif crosses the main stroke, and heavier weights hide more of it. At a constant speed,
// the serif appears, stops behind the main stroke, then appears again. When the animation starts,
// this sets new keyframes for the current weight, so the time follows the visible ink.
import { cubicBezier } from './motion';

const SAMPLES = 48;
const STEPS = 24;
// The minimum time for a hidden step, so the dash does not jump.
const HIDDEN_PACE = 0.12;
// The same curve as the CSS animation of the serif in index.astro.
const ease = cubicBezier(0.4, 0, 0.2, 1);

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
      // New ink per step: zero on the center line of the main stroke, and all new ink when the
      // leading cap (radius r) is clear of the main stroke, at distance 2r.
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
