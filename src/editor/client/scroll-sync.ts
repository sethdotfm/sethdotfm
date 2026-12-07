/** Scroll sync between the source and the preview, by position: the source line at the top of
 * the editor and the block at the top of the preview stay level, both ways.
 *
 * Anchors pair a block's source offset with its rendered top: the start of the document with the
 * top of the article, the start of the body with the top of the prose, then every block the render
 * marked with `data-src`. Between anchors, scroll positions are interpolated in pixels on both
 * sides. Whichever pane the reader last touched leads, and only its scrolls are followed, so the
 * scrolls this module causes in the other pane never echo back. */
import type { EditorView } from '@codemirror/view';
import { rangeOf } from './sourcemap';

type Pane = 'source' | 'preview';

export function createScrollSync(view: EditorView, frame: HTMLIFrameElement, bodyOffset: () => number) {
  let anchors: { src: number; top: number }[] | null = null;
  let leader: Pane = 'source';

  const doc = () => frame.contentDocument;
  const win = () => frame.contentWindow;

  function build() {
    const d = doc();
    const article = d?.querySelector('article');
    if (!d || !article) return [];
    const y = win()!.scrollY;
    const top = (el: Element) => el.getBoundingClientRect().top + y;
    const out = [{ src: 0, top: 0 }];
    const prose = article.querySelector('.prose');
    if (prose) out.push({ src: bodyOffset(), top: top(prose) });
    for (const el of article.querySelectorAll('[data-src]')) {
      const r = rangeOf(el);
      if (r) out.push({ src: r[0], top: top(el) });
    }
    // Keep a monotone chain: nested blocks (a list and its first item) share a start.
    out.sort((a, b) => a.src - b.src || a.top - b.top);
    const chain: typeof out = [];
    for (const a of out) {
      const last = chain[chain.length - 1];
      if (!last || (a.src > last.src && a.top > last.top)) chain.push(a);
    }
    return chain;
  }

  const sourceY = (offset: number) => view.lineBlockAt(Math.min(offset, view.state.doc.length)).top;

  /** Piecewise-linear map from one side's pixels to the other's. */
  function mapY(y: number, from: Pane): number | null {
    anchors ??= build();
    if (!anchors.length) return null;
    const pts = anchors.map((a) => ({ s: sourceY(a.src), p: a.top }));
    // The source side can lag for blocks on one line; keep it monotone too.
    for (let i = 1; i < pts.length; i++) pts[i].s = Math.max(pts[i].s, pts[i - 1].s);
    const key = from === 'source' ? 's' : 'p';
    const other = from === 'source' ? 'p' : 's';
    let i = 0;
    while (i + 1 < pts.length && pts[i + 1][key] <= y) i++;
    const a = pts[i];
    const b = pts[i + 1];
    if (!b || b[key] === a[key]) return a[other] + (y - a[key]);
    return a[other] + ((y - a[key]) / (b[key] - a[key])) * (b[other] - a[other]);
  }

  function fromSource() {
    const w = win();
    if (!w || frame.offsetParent === null) return;
    // The editor's top padding sits above line one.
    const y = mapY(view.scrollDOM.scrollTop - view.documentPadding.top, 'source');
    if (y === null) return;
    w.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  }

  function fromPreview() {
    const w = win();
    if (!w) return;
    const y = mapY(w.scrollY, 'preview');
    if (y === null) return;
    view.scrollDOM.scrollTop = Math.max(0, y + view.documentPadding.top);
  }

  view.scrollDOM.addEventListener('scroll', () => {
    if (leader === 'source') fromSource();
  });
  const lead = (pane: Pane) => () => (leader = pane);
  for (const type of ['wheel', 'pointerdown', 'keydown', 'touchstart']) {
    view.scrollDOM.addEventListener(type, lead('source'), { passive: true, capture: true });
  }

  /** Hooks the frame's document; call after each frame load. */
  function attachFrame() {
    const w = win();
    if (!w) return;
    w.addEventListener('scroll', () => {
      if (leader === 'preview') fromPreview();
    });
    for (const type of ['wheel', 'pointerdown', 'keydown', 'touchstart']) {
      w.addEventListener(type, lead('preview'), { passive: true, capture: true });
    }
    new (w as Window & typeof globalThis).ResizeObserver(() => (anchors = null)).observe(w.document.body);
  }

  return {
    attachFrame,
    /** The preview's content moved (a new render): rebuild anchors and re-level from the leader. */
    refresh() {
      anchors = null;
      if (leader === 'source') fromSource();
    },
    invalidate: () => (anchors = null),
    lead: (pane: Pane) => (leader = pane),
    leader: () => leader,
  };
}
