// Scatter: letters flee the cursor.
import type { Effect } from './effect';
import { restoreText, splitChars, textTargets } from './split-text';

let chars: HTMLElement[] = [];
// Resting centers in page coordinates. Measured with no transforms applied, so a letter's push
// is figured from where it sits, not where it has been pushed to.
let homes: { x: number; y: number }[] = [];
let pointer = { x: -1e4, y: -1e4 };
let frame = 0;

const measure = () => {
  chars.forEach((c) => (c.style.transform = ''));
  homes = chars.map((c) => {
    const r = c.getBoundingClientRect();
    return { x: r.left + r.width / 2 + scrollX, y: r.top + r.height / 2 + scrollY };
  });
};

const tick = () => {
  frame = 0;
  const reach = 140;
  const px = pointer.x + scrollX;
  const py = pointer.y + scrollY;
  chars.forEach((c, i) => {
    const dx = homes[i].x - px;
    const dy = homes[i].y - py;
    const d = Math.hypot(dx, dy) || 1;
    const push = Math.max(0, reach - d) / reach;
    c.style.transform = push
      ? `translate(${((dx / d) * push * 34).toFixed(1)}px, ${((dy / d) * push * 34).toFixed(1)}px) rotate(${(push * Math.sin(i) * 25).toFixed(1)}deg)`
      : '';
  });
};
const queue = () => {
  if (!frame) frame = requestAnimationFrame(tick);
};

export const scatter: Effect = {
  enter(signal) {
    chars = textTargets().flatMap(splitChars);
    measure();
    const remeasure = () => {
      measure();
      queue();
    };
    // The weight slider reflows the name, so its letters move too.
    addEventListener('resize', remeasure, { signal });
    document.getElementById('weight')?.addEventListener('input', remeasure, { signal });
    addEventListener(
      'pointermove',
      (e) => {
        pointer = { x: e.clientX, y: e.clientY };
        queue();
      },
      { signal },
    );
    document.addEventListener(
      'pointerleave',
      () => {
        pointer = { x: -1e4, y: -1e4 };
        queue();
      },
      { signal },
    );
  },
  leave() {
    cancelAnimationFrame(frame);
    frame = 0;
    restoreText();
    chars = [];
    homes = [];
  },
};
