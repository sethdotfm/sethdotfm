/** The transcript review in the tools column (Editor.astro, `#review`): loads the recording's word
 * timings, marks the differences review.ts finds in both panes, lists them, and steps through
 * them, playing the preview's player from just before each. */
import { EditorView } from '@codemirror/view';
import type { TimedWord } from '../../scripts/blog/align';
import { clock } from '../../scripts/blog/clock';
import { req } from '../../scripts/blog/dom';
import { paintPreview, review, setReviewMarks, type Item, type Kind } from './review';
import type { createScrollSync } from './scroll-sync';

interface Options {
  view: EditorView;
  frame: HTMLIFrameElement;
  sync: ReturnType<typeof createScrollSync>;
  /** The preview's live article. */
  article: () => HTMLElement | null;
}

const KIND_LABEL: Record<Kind, string> = { missed: 'Missed', added: 'Added', changed: 'Read as' };

export function createReviewPanel({ view, frame, sync, article }: Options) {
  const on = req<HTMLInputElement>(document, '#review-on');
  const counts = req<HTMLElement>(document, '#review-counts');
  const list = req<HTMLOListElement>(document, '#review-list');
  const prev = req<HTMLButtonElement>(document, '#review-prev');
  const next = req<HTMLButtonElement>(document, '#review-next');

  let timings: TimedWord[] | null = null;
  let items: Item[] = [];
  let itemAt = -1;

  /** Fetch the timings afresh; none (no recording, or no file yet) means no review. */
  async function load(words: string | undefined) {
    timings = null;
    if (!words) return;
    try {
      const res = await fetch(words, { cache: 'no-store' });
      if (res.ok) timings = ((await res.json()) as { words?: TimedWord[] }).words ?? null;
    } catch {} // shown as no review
  }

  /** Mark the differences against the preview as it is now. */
  function paint() {
    const win = frame.contentWindow;
    const post = article();
    if (!win || !post || !timings || !on.checked) {
      items = [];
      if (win) paintPreview(win, []);
      view.dispatch({ effects: setReviewMarks.of([]) });
      renderList();
      return;
    }
    items = review(post, timings, view.state.doc.toString());
    itemAt = Math.min(itemAt, items.length - 1);
    paintPreview(win, items, items[itemAt]);
    view.dispatch({ effects: setReviewMarks.of(items) });
    renderList();
  }

  function renderList() {
    const count = (k: Kind) => items.filter((i) => i.kind === k).length;
    counts.textContent = items.length
      ? `${count('missed')} missed · ${count('added')} added · ${count('changed')} changed`
      : timings
        ? 'The reading matches the text.'
        : '';
    list.replaceChildren(
      ...items.map((item, k) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.kind = item.kind;
        b.setAttribute('aria-current', String(k === itemAt));
        const what = item.kind === 'changed' ? `${item.text} → ${item.heard}` : item.text;
        b.innerHTML = `<span class="ed-review-kind"></span><span class="ed-review-text"></span><span class="ed-review-time"></span>`;
        req(b, '.ed-review-kind').textContent = KIND_LABEL[item.kind];
        req(b, '.ed-review-text').textContent = what;
        req(b, '.ed-review-time').textContent = clock(item.time);
        b.addEventListener('click', () => goTo(k));
        li.append(b);
        return li;
      }),
    );
    prev.disabled = next.disabled = !items.length;
  }

  /** Show a difference in both panes and play the recording from just before it. */
  function goTo(k: number) {
    const item = items[k];
    const win = frame.contentWindow;
    if (!item || !win) return;
    itemAt = k;
    paintPreview(win, items, item);
    for (const [n, b] of [...list.querySelectorAll('button')].entries()) b.setAttribute('aria-current', String(n === k));
    list.querySelectorAll('button')[k]?.scrollIntoView({ block: 'nearest' });
    if (item.from !== undefined) {
      sync.lead('source');
      view.dispatch({
        // A cursor, not a selection, which would put Vim in visual mode.
        selection: { anchor: item.from },
        effects: EditorView.scrollIntoView(item.from, { y: 'center' }),
      });
    } else {
      const rect = item.range.getBoundingClientRect();
      win.scrollBy({ top: rect.top - win.innerHeight / 3, behavior: 'instant' });
    }
    play(Math.max(0, item.time - 0.6));
  }

  /** The next or previous difference, wrapping; false when there are none. */
  function step(by: number) {
    if (!items.length) return false;
    goTo((itemAt + by + items.length) % items.length);
    return true;
  }

  /** The preview's own player: seek, then play if it's paused. Without a time, play or pause. */
  function play(time?: number) {
    const box = frame.contentDocument?.querySelector<HTMLElement>('.listen');
    const audio = box?.querySelector('audio');
    if (!box || !audio) return;
    if (time !== undefined) audio.currentTime = time;
    if (time === undefined || audio.paused) req<HTMLButtonElement>(box, '.listen-play').click();
  }

  next.addEventListener('click', () => step(1));
  prev.addEventListener('click', () => step(-1));
  on.addEventListener('change', paint);

  return {
    load,
    paint,
    step,
    play,
    hasTimings: () => timings !== null,
    /** A different post: nothing loaded, nothing chosen. */
    reset() {
      timings = null;
      items = [];
      itemAt = -1;
    },
  };
}
