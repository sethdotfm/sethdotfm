/** A recording's word times lined up with the words on the page (align.ts), built on first
 * play and replaced whole, never changed in place, so every reader sees a whole set or none. */

import { align, norm, splitTimed, words, type TimedWord } from './align';

/** Text the reader doesn't hear: code blocks, footnote marks, embeds. */
const SKIP = 'pre, sup, script, style, svg, iframe, .listen';

export interface PageWord {
  node: Text;
  start: number;
  end: number;
}

export interface Timings {
  /** Page words that got a time, in reading order, with their times alongside. */
  words: PageWord[];
  starts: Float64Array;
  ends: Float64Array;
  byNode: Map<Text, number[]>;
}

export const NO_TIMINGS: Timings = { words: [], starts: new Float64Array(0), ends: new Float64Array(0), byNode: new Map() };

/** The post's words in reading order: title, dek, then the prose. */
function pageWords(post: HTMLElement): PageWord[] {
  const out: PageWord[] = [];
  for (const root of post.querySelectorAll<HTMLElement>('.post-title, .post-dek, .prose')) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      for (const w of words(node.data)) out.push({ node, start: w.index, end: w.index + w.word.length });
    }
  }
  return out;
}

/** The page's words paired with a recording's: `pair[i]` is the heard word for page word i, or -1.
 * The editor's transcript review (src/editor) reads the same pairing as the player. */
export function matchWords(post: HTMLElement, timed: TimedWord[]) {
  const heard = splitTimed(timed);
  const page = pageWords(post);
  const pageNorm = page.map((w) => norm(w.node.data.slice(w.start, w.end)));
  const heardNorm = heard.map((w) => norm(w[0]));
  return { page, heard, pageNorm, heardNorm, pair: align(pageNorm, heardNorm) };
}

export async function loadTimings(url: string, post: HTMLElement): Promise<Timings> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status}`);
  const doc: { words: TimedWord[] } = await res.json();
  const { page, heard, pair } = matchWords(post, doc.words);
  const timed: PageWord[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  const byNode = new Map<Text, number[]>();
  for (const [i, j] of pair.entries()) {
    if (j < 0) continue;
    const w = page[i];
    const list = byNode.get(w.node) ?? [];
    list.push(timed.length);
    byNode.set(w.node, list);
    timed.push(w);
    starts.push(heard[j][1]);
    ends.push(heard[j][2]);
  }
  return { words: timed, starts: Float64Array.from(starts), ends: Float64Array.from(ends), byNode };
}

/** The last word that has started by time t, or -1 before the first. */
export function wordAt({ starts }: Timings, t: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= t) ((found = mid), (lo = mid + 1));
    else hi = mid - 1;
  }
  return found;
}

/** The timed word under a point, through whichever caret API the browser has. */
export function wordAtPoint({ words, byNode }: Timings, x: number, y: number): number | undefined {
  let node: Node | undefined;
  let offset = 0;
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    if (p) ((node = p.offsetNode), (offset = p.offset));
  } else {
    const r = document.caretRangeFromPoint?.(x, y);
    if (r) ((node = r.startContainer), (offset = r.startOffset));
  }
  if (!(node instanceof Text)) return undefined;
  return byNode.get(node)?.find((k) => words[k].end >= offset);
}

/** From the start of one word to the end of another. */
export function rangeOf(from: PageWord, to: PageWord = from): Range {
  const r = new Range();
  r.setStart(from.node, from.start);
  r.setEnd(to.node, to.end);
  return r;
}
