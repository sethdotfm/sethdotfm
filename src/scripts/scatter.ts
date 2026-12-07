// Scatter: letters flee the cursor.
import type { Effect } from './effect';
import { restoreText, splitChars, textTargets } from './split-text';

let chars: HTMLElement[] = [];
let pointer = { x: -1e4, y: -1e4 };
let frame = 0;

const tick = () => {
  frame = 0;
  const reach = 140;
  chars.forEach((c, i) => {
    const r = c.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const dx = r.left + r.width / 2 - pointer.x;
    const dy = r.top + r.height / 2 - pointer.y;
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
  },
};
