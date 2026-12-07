/** The spoken-word highlight, through the CSS Custom Highlight API so the post's DOM is never
 * touched: one Range covers everything already read, and the words around the voice sit in
 * tone steps that ramp up and fade out (listen.css, `::highlight(listen-read)` and `listen-1…`).
 * Without the API this does nothing and the player still plays. */

import { rangeOf, wordAt, type Timings } from './timings';

/** A word brightens over this lead before it starts and fades this long after it ends, in s. */
const RISE = 0.12;
const FALL = 0.6;
/** Tone steps from read to spoken. Keep in step with `::highlight(listen-1…6)` in listen.css. */
const STEPS = 6;
/** Only words near the voice can be lit; this many back is far more than FALL covers. */
const LOOKBACK = 64;

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** How lit word j is at time t, 0 to 1. */
function glow({ starts, ends }: Timings, j: number, t: number) {
  const s = starts[j];
  if (t < s) return ease(1 - (s - t) / RISE);
  return ease(1 - (t - Math.max(ends[j], s + 0.05)) / FALL);
}

export function createHighlight(still: MediaQueryList) {
  const highlights = typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null;
  // What was last painted, so frames that change nothing cost nothing.
  let painted = '';

  const paint = (timings: Timings, t: number) => {
    if (!highlights) return;
    const read = wordAt(timings, t);
    const lit = new Map<number, number>();
    if (still.matches) {
      if (read >= 0) lit.set(read, STEPS);
    } else {
      for (let j = wordAt(timings, t + RISE); j >= 0 && j > read - LOOKBACK; j--) {
        const level = Math.round(glow(timings, j, t) * STEPS);
        if (level > 0) lit.set(j, level);
      }
    }
    const key = `${read}|${[...lit].join(',')}`;
    if (key === painted) return;
    painted = key;
    highlights.delete('listen-read');
    for (let l = 1; l <= STEPS; l++) highlights.delete(`listen-${l}`);
    const { words } = timings;
    if (!words.length) return;
    if (read >= 0) highlights.set('listen-read', new Highlight(rangeOf(words[0], words[read])));
    const byLevel = new Map<number, Range[]>();
    for (const [j, l] of lit) byLevel.set(l, [...(byLevel.get(l) ?? []), rangeOf(words[j])]);
    for (const [l, ranges] of byLevel) {
      const h = new Highlight(...ranges);
      h.priority = 1;
      highlights.set(`listen-${l}`, h);
    }
  };

  return {
    paint,
    /** Another post's player may have painted over the shared highlights since. */
    invalidate: () => (painted = ''),
  };
}
