/** Transcript review: where the recording and the text part ways.
 *
 * The recording's timed words are lined up with the preview's rendered words by the same
 * alignment the read-aloud player uses (src/scripts/blog/align.ts). Then:
 * - missed: a word in the text that the reading skipped;
 * - added: words in the reading that aren't in the text (ad-libs, restarts), grouped by gap;
 * - changed: a word read differently from how it's written (or misheard).
 * Each is marked in the preview (CSS Custom Highlight API, so the post's DOM is untouched) and in
 * the source (CodeMirror decorations), and listed; an item plays the recording from its spot. */
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { align, norm, splitTimed, words, type TimedWord } from '../../scripts/blog/align';
import { blockMap, mapText, textNodes } from './sourcemap';

/** As listen.ts: text the reader doesn't hear. */
const SKIP = 'pre, sup, script, style, svg, iframe, .listen';

export type Kind = 'missed' | 'added' | 'changed';
export interface Item {
  kind: Kind;
  /** What the text says, or for added words, what the reading says. */
  text: string;
  /** For changed words, what the reading says. */
  heard?: string;
  time: number;
  /** Source range, when the word is in a mapped block. Added words have from === to. */
  from?: number;
  to?: number;
  /** Preview range. */
  range: Range;
}

interface PageWord {
  node: Text;
  start: number;
  end: number;
}

function pageWords(post: HTMLElement): PageWord[] {
  const out: PageWord[] = [];
  const doc = post.ownerDocument;
  for (const root of post.querySelectorAll<HTMLElement>('.post-title, .post-dek, .prose')) {
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      for (const w of words(node.data)) out.push({ node, start: w.index, end: w.index + w.word.length });
    }
  }
  return out;
}

const near = (a: string, b: string) => a.length > 3 && b.length > 3 && a.slice(0, 3) === b.slice(0, 3);

/** Source offsets of a page word, through its block's text map. */
function sourceRange(w: PageWord, source: string, cache: Map<Element, ReturnType<typeof blockMap>>): [number, number] | null {
  const head = w.node.parentElement?.closest('.post-title, .post-dek');
  const block = head ?? w.node.parentElement?.closest('[data-src]');
  if (!block) return null;
  if (!cache.has(block)) cache.set(block, head ? frontMatterMap(head, source) : blockMap(block, source));
  const m = cache.get(block);
  if (!m) return null;
  const { nodes, starts } = textNodes(block);
  const k = nodes.indexOf(w.node);
  if (k < 0) return null;
  const a = starts[k] + w.start;
  const b = starts[k] + w.end - 1;
  if (b >= m.at.length) return null;
  return [m.range[0] + m.at[a], m.range[0] + m.at[b] + 1];
}

/** The title and dek come from front matter: map them against their `title:` / `summary:` value. */
function frontMatterMap(el: Element, source: string): ReturnType<typeof blockMap> {
  const fm = /^---\r?\n[\s\S]*?\r?\n---/.exec(source)?.[0] ?? '';
  const key = el.classList.contains('post-title') ? 'title' : 'summary';
  const m = new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(fm);
  if (!m) return null;
  const start = m.index + m[0].length - m[1].length;
  const text = textNodes(el).text;
  const map = mapText(text, m[1]);
  return map && { range: [start, start + m[1].length], text, src: m[1], ...map };
}

export function review(post: HTMLElement, timed: TimedWord[], source: string): Item[] {
  const heard = splitTimed(timed);
  const page = pageWords(post);
  const pageNorm = page.map((w) => norm(w.node.data.slice(w.start, w.end)));
  const heardNorm = heard.map((w) => norm(w[0]));
  const map = align(pageNorm, heardNorm);
  const cache = new Map<Element, ReturnType<typeof blockMap>>();
  const doc = post.ownerDocument;
  const wordRange = (w: PageWord) => {
    const r = doc.createRange();
    r.setStart(w.node, w.start);
    r.setEnd(w.node, w.end);
    return r;
  };
  const items: Item[] = [];
  // The time around a page word with no partner: the end of the last heard word before it.
  let lastTime = 0;
  let nextHeard = 0;
  let lastMissed = -2;
  for (let i = 0; i < page.length; i++) {
    const j = map[i];
    // Recording words before this page word's partner, that no page word took: added.
    if (j >= 0 && j > nextHeard) {
      const extra = heard.slice(nextHeard, j);
      const prev = page[i - 1];
      const r = doc.createRange();
      // The gap between the previous word and this one.
      if (prev) r.setStart(prev.node, prev.end);
      else r.setStart(page[i].node, page[i].start);
      r.setEnd(page[i].node, page[i].start);
      const src = sourceRange(page[i], source, cache);
      items.push({
        kind: 'added',
        text: extra.map((w) => w[0]).join(' '),
        time: extra[0][1],
        from: src?.[0],
        to: src?.[0],
        range: r,
      });
    }
    if (j >= 0) {
      nextHeard = j + 1;
      lastTime = heard[j][2];
      if (pageNorm[i] !== heardNorm[j] && !near(pageNorm[i], heardNorm[j])) {
        const src = sourceRange(page[i], source, cache);
        items.push({
          kind: 'changed',
          text: page[i].node.data.slice(page[i].start, page[i].end),
          heard: heard[j][0],
          time: heard[j][1],
          from: src?.[0],
          to: src?.[1],
          range: wordRange(page[i]),
        });
      }
    } else {
      const src = sourceRange(page[i], source, cache);
      const prev = items[items.length - 1];
      const text = page[i].node.data.slice(page[i].start, page[i].end);
      // Consecutive missed words in one block read as one item.
      const adjacent = lastMissed === i - 1 && prev?.kind === 'missed' && prev.range.endContainer === page[i].node;
      lastMissed = i;
      if (adjacent && !!src === (prev.to !== undefined)) {
        prev.text += ` ${text}`;
        prev.range.setEnd(page[i].node, page[i].end);
        if (src) prev.to = src[1];
      } else {
        items.push({ kind: 'missed', text, time: lastTime, from: src?.[0], to: src?.[1], range: wordRange(page[i]) });
      }
    }
  }
  if (nextHeard < heard.length && page.length) {
    const last = page[page.length - 1];
    const r = doc.createRange();
    r.setStart(last.node, last.end);
    r.setEnd(last.node, last.end);
    const src = sourceRange(last, source, cache);
    const extra = heard.slice(nextHeard);
    items.push({ kind: 'added', text: extra.map((w) => w[0]).join(' '), time: extra[0][1], from: src?.[1], to: src?.[1], range: r });
  }
  return items;
}

/** Paint the items in the preview. */
export function paintPreview(win: Window, items: Item[], focus?: Item) {
  const highlights = (win as unknown as { CSS: typeof CSS }).CSS?.highlights;
  if (!highlights) return;
  const H = (win as unknown as { Highlight: typeof Highlight }).Highlight;
  for (const kind of ['missed', 'added', 'changed'] as Kind[]) {
    const ranges = items.filter((i) => i.kind === kind).map((i) => widen(i));
    if (ranges.length) highlights.set(`review-${kind}`, new H(...ranges));
    else highlights.delete(`review-${kind}`);
  }
  if (focus) {
    const h = new H(widen(focus));
    h.priority = 2;
    highlights.set('review-focus', h);
  } else highlights.delete('review-focus');
}

/** An added gap can be empty (no space between); show at least one character's width. */
function widen(item: Item): Range {
  const r = item.range.cloneRange();
  if (r.collapsed && r.startContainer.nodeType === Node.TEXT_NODE) {
    const t = r.startContainer as Text;
    if (r.startOffset > 0) r.setStart(t, r.startOffset - 1);
    else if (r.endOffset < t.data.length) r.setEnd(t, r.endOffset + 1);
  }
  return r;
}

export function clearPreview(win: Window) {
  const highlights = (win as unknown as { CSS: typeof CSS }).CSS?.highlights;
  for (const name of ['review-missed', 'review-added', 'review-changed', 'review-focus']) highlights?.delete(name);
}

// Source marks
class AddedWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(other: AddedWidget) {
    return other.text === this.text;
  }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-review-added';
    el.textContent = `+${this.text}`;
    el.title = `The reading adds: ${this.text}`;
    return el;
  }
}

export const setReviewMarks = StateEffect.define<Item[]>();

export const reviewMarks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    marks = marks.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(setReviewMarks)) continue;
      const len = tr.state.doc.length;
      const ranges = [];
      for (const i of e.value) {
        if (i.from === undefined || i.to === undefined || i.to > len) continue;
        if (i.kind === 'added') ranges.push(Decoration.widget({ widget: new AddedWidget(i.text), side: -1 }).range(i.from));
        else if (i.to > i.from) {
          ranges.push(
            Decoration.mark({
              class: `cm-review-${i.kind}`,
              attributes: { title: i.kind === 'missed' ? 'Not in the reading' : `Read as “${i.heard}”` },
            }).range(i.from, i.to),
          );
        }
      }
      marks = Decoration.set(ranges, true);
    }
    return marks;
  },
  provide: (f) => EditorView.decorations.from(f),
});

