/** Lining a recording's timed words up with the words on the page.
 *
 * A reading never matches the text exactly: the reader skips words, adds a few, and the
 * transcriber mishears some. A global sequence alignment (Needleman-Wunsch) over normalized
 * words keeps the order and pairs the words that line up, mismatches included, so a misheard
 * word still carries its time. Words only on the page get no time; words only in the recording
 * are dropped. The search runs in a band around the diagonal, so a long post stays cheap. */

/** [word, start s, end s], as `npm run align` writes them. */
export type TimedWord = [string, number, number];

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

/** The words of a string with their offsets: hyphens split, apostrophes stay inside. */
export function words(text: string): { word: string; index: number }[] {
  return [...text.matchAll(WORD)].map((m) => ({ word: m[0], index: m.index }));
}

export const norm = (w: string) => w.toLowerCase().replace(/[’']/g, '');

/** A recording word can hold several page words ("read-aloud", "10:30"); split it and share
    its time out by length. */
export function splitTimed(timed: TimedWord[]): TimedWord[] {
  return timed.flatMap(([text, start, end]) => {
    const parts = words(text).map((p) => p.word);
    const total = parts.reduce((n, p) => n + p.length, 0);
    let at = start;
    return parts.map((p) => {
      const span = ((end - start) * p.length) / total;
      const out: TimedWord = [p, at, at + span];
      at += span;
      return out;
    });
  });
}

const MATCH = 2;
const NEAR = 1;
const MISMATCH = -1;
const GAP = -1;

/** Traceback moves: pair the two words, skip a page word, skip a recording word. */
const DIAG = 1;
const UP = 2;
const LEFT = 3;

/** Shared prefix of three letters or more: "synthesizer" and "synthesiser", "realise" and "realize". */
export const near = (a: string, b: string) => a.length > 3 && b.length > 3 && a.slice(0, 3) === b.slice(0, 3);

/** For each page word, the index of its recording word, or -1. Both lists are normalized words. */
export function align(page: string[], heard: string[]): Int32Array {
  const n = page.length;
  const m = heard.length;
  const out = new Int32Array(n).fill(-1);
  if (!n || !m) return out;
  // The band follows the diagonal from corner to corner, wide enough for a skipped section.
  const band = Math.max(200, Math.ceil(Math.max(n, m) * 0.15));
  const width = 2 * band + 1;
  const center = (i: number) => Math.round((i * m) / n);
  const move = new Uint8Array((n + 1) * width);
  let prev = new Float64Array(width).fill(-Infinity);
  let row = new Float64Array(width);
  const lo = (i: number) => center(i) - band;
  // Row 0: only recording words skipped.
  for (let k = 0; k < width; k++) {
    const j = lo(0) + k;
    if (j < 0 || j > m) continue;
    prev[k] = j * GAP;
    move[k] = LEFT;
  }
  for (let i = 1; i <= n; i++) {
    row.fill(-Infinity);
    const base = lo(i);
    const shift = base - lo(i - 1);
    const a = page[i - 1];
    for (let k = 0; k < width; k++) {
      const j = base + k;
      if (j < 0 || j > m) continue;
      let best = -Infinity;
      let dir = 0;
      // Up: (i-1, j) sits at k + shift in the previous row.
      const ku = k + shift;
      if (ku >= 0 && ku < width && prev[ku] + GAP > best) ((best = prev[ku] + GAP), (dir = UP));
      if (j > 0) {
        const kd = ku - 1;
        if (kd >= 0 && kd < width && prev[kd] > -Infinity) {
          const b = heard[j - 1];
          const s = prev[kd] + (a === b ? MATCH : near(a, b) ? NEAR : MISMATCH);
          if (s > best) ((best = s), (dir = DIAG));
        }
        if (k > 0 && row[k - 1] + GAP > best) ((best = row[k - 1] + GAP), (dir = LEFT));
      }
      row[k] = best;
      move[i * width + k] = dir;
    }
    [prev, row] = [row, prev];
  }
  // Trace back from the corner. A mismatch on the diagonal still pairs the two words.
  let i = n;
  let j = m;
  while (i > 0 && j >= 0) {
    const k = j - lo(i);
    const dir = k >= 0 && k < width ? move[i * width + k] : UP;
    if (dir === DIAG) out[--i] = --j;
    else if (dir === LEFT) j--;
    else i--;
  }
  return out;
}
