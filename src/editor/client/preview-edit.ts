/** Editing the rendered preview in place.
 *
 * Each mappable text block (a paragraph, heading, list item or table cell whose rendered text
 * `mapText` can place in the source) becomes contenteditable. An input is diffed against the
 * block's previous text, and the changed characters are written to the same characters in the
 * Markdown, so markup around them is never touched. The source cursor follows the caret. Edits
 * that would cut through markup (deleting across the end of a bold run, say) are not applied
 * in the preview: the preview re-renders from the source instead. Blocks that can't be mapped
 * (code, embeds, tables of raw HTML) aren't editable; clicking one puts the source cursor there.
 *
 * While a block has the caret, new renders wait (the editor holds them) so the caret isn't lost;
 * the block ranges after an edit are shifted by hand until then. */
import { EditorView } from '@codemirror/view';
import { redo, undo } from '@codemirror/commands';
import { blockMap, domPosition, isLeaf, mapText, rangeOf, sourceOffset, textAt, textNodes, textOffset } from './sourcemap';

interface Options {
  view: EditorView;
  frame: HTMLIFrameElement;
  /** The preview has started or stopped holding the caret. */
  onEditing: (editing: boolean) => void;
  /** Render the current source into the preview now, whatever the caret. */
  renderNow: () => Promise<void>;
  /** The preview led a change; scroll sync should follow the preview. */
  onLead: () => void;
}

const LIST_MARKER = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?/;

export function createPreviewEdit({ view, frame, onEditing, renderNow, onLead }: Options) {
  let block: HTMLElement | null = null;
  let lastText = '';
  const doc = () => frame.contentDocument!;
  const source = () => view.state.doc.toString();

  /** Mark the blocks of a fresh render. */
  function prepare() {
    const article = doc()?.querySelector('article');
    if (!article) return;
    const src = source();
    for (const el of article.querySelectorAll<HTMLElement>('[data-src]')) {
      if (!isLeaf(el) || !blockMap(el, src)) continue;
      try {
        el.contentEditable = 'plaintext-only';
      } catch {
        el.contentEditable = 'true';
      }
      el.spellcheck = true;
    }
  }

  /** Move the source cursor without taking focus from the preview. */
  function follow(offset: number) {
    onLead();
    view.dispatch({
      selection: { anchor: offset },
      effects: EditorView.scrollIntoView(offset, { y: 'nearest', yMargin: 48 }),
    });
  }

  /** Re-render now and put the caret back at a source offset. */
  async function resync(caret: number) {
    await renderNow();
    const article = doc().querySelector('article');
    let best: HTMLElement | null = null;
    for (const el of article?.querySelectorAll<HTMLElement>('[contenteditable]') ?? []) {
      const r = rangeOf(el);
      if (r && r[0] <= caret && caret <= r[1] && (!best || r[1] - r[0] < rangeOf(best)![1] - rangeOf(best)![0])) best = el;
    }
    if (!best) return;
    const m = blockMap(best, source());
    if (!m) return;
    best.focus();
    const pos = domPosition(best, textAt(m, caret));
    doc().getSelection()?.collapse(pos.node, pos.offset);
  }

  /** Shift the ranges of every block after an edit at [from, to) by delta. */
  function shift(from: number, to: number, delta: number) {
    for (const el of doc().querySelectorAll('article [data-src]')) {
      const r = rangeOf(el)!;
      if (r[0] > from) r[0] += delta;
      if (r[1] >= to) r[1] += delta;
      el.setAttribute('data-src', `${r[0]}-${Math.max(r[0], r[1])}`);
    }
  }

  function caretText(el: HTMLElement): number | null {
    const sel = doc().getSelection();
    if (!sel?.rangeCount || !el.contains(sel.anchorNode)) return null;
    return textOffset(el, sel.anchorNode!, sel.anchorOffset);
  }

  function onInput() {
    if (!block) return;
    const text = textNodes(block).text;
    const src = source();
    // Map the text as it was before this input against the source as it still is.
    const range = rangeOf(block);
    const m = range && blockMapFor(lastText, src, range);
    if (!m) return void resync(range?.[0] ?? 0);
    // Browsers type a trailing space as a no-break space and swap it back on the next key; compare
    // and insert plain spaces, so neither the diff nor the Markdown sees the swap.
    const was = lastText.replace(/\u00a0/g, ' ');
    const now = text.replace(/\u00a0/g, ' ');
    let p = 0;
    while (p < was.length && p < now.length && was[p] === now[p]) p++;
    let sfx = 0;
    while (sfx < was.length - p && sfx < now.length - p && was[was.length - 1 - sfx] === now[now.length - 1 - sfx]) sfx++;
    const delEnd = was.length - sfx;
    const insert = now.slice(p, now.length - sfx);
    let from: number;
    let to: number;
    if (delEnd > p) {
      from = m.at[p];
      to = m.at[delEnd - 1] + 1;
      // A deletion that reaches across markup (out of a bold run, say) removes only the characters
      // that were on screen and keeps every bit of markup; then the preview is redrawn from the source.
      if (m.skipped.subarray(from, to).some((x) => x === 1)) {
        const changes: { from: number; to: number; insert?: string }[] = [];
        for (let k = from; k < to; k++) {
          if (m.skipped[k]) continue;
          const last = changes[changes.length - 1];
          if (last && last.to === range[0] + k) last.to++;
          else changes.push({ from: range[0] + k, to: range[0] + k + 1 });
        }
        if (changes.length) changes[0].insert = insert;
        lastText = text;
        view.dispatch({ changes, userEvent: 'input.type.preview' });
        void resync((changes[0]?.from ?? range[0] + from) + insert.length);
        return;
      }
      from += range[0];
      to += range[0];
    } else {
      from = to = sourceOffset(m, p);
    }
    view.dispatch({
      changes: { from, to, insert },
      userEvent: 'input.type.preview',
      selection: { anchor: from + insert.length },
      effects: EditorView.scrollIntoView(from + insert.length, { y: 'nearest', yMargin: 48 }),
    });
    onLead();
    lastText = text;
    // A line break pasted in changes the blocks; re-render around it.
    if (insert.includes('\n')) return void resync(from + insert.length);
    shift(from, to, insert.length - (to - from));
  }

  /** Apply a change the preview can't keep in step with, then re-render. */
  function applyAndResync(from: number, to: number, insert: string) {
    view.dispatch({ changes: { from, to, insert }, userEvent: 'input.type.preview' });
    void resync(from + insert.length);
  }

  function onEnter(e: InputEvent) {
    if (!block) return;
    e.preventDefault();
    const range = rangeOf(block);
    const m = range && blockMapFor(textNodes(block).text, source(), range);
    const at = caretText(block);
    if (!m || at === null) return;
    const offset = sourceOffset(m, at);
    const src = source();
    // A list item continues the list with the same marker; anything else starts a paragraph.
    let insert = '\n\n';
    if (block.tagName === 'LI') {
      const lineStart = src.lastIndexOf('\n', range[0] - 1) + 1;
      const marker = LIST_MARKER.exec(src.slice(lineStart));
      if (marker) insert = `\n${marker[1]}${marker[2]}${marker[3]}`;
    }
    applyAndResync(offset, offset, insert);
  }

  function attach() {
    const d = doc();
    d.addEventListener('focusin', (e) => {
      const el = (e.target as HTMLElement).closest?.<HTMLElement>('[contenteditable]');
      if (!el) return;
      block = el;
      lastText = textNodes(el).text;
      onEditing(true);
    });
    d.addEventListener('focusout', (e) => {
      const to = e.relatedTarget as HTMLElement | null;
      block = null;
      if (to?.closest?.('[contenteditable]')) return;
      onEditing(false);
    });
    d.addEventListener('beforeinput', (e) => {
      if (!block) return;
      if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') return onEnter(e);
      if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
        e.preventDefault();
        (e.inputType === 'historyUndo' ? undo : redo)(view);
        return void resync(view.state.selection.main.head);
      }
      if (e.inputType.startsWith('format')) return e.preventDefault();
      // Backspace at the very start would merge two blocks; leave that to the source.
      const sel = d.getSelection();
      if (e.inputType === 'deleteContentBackward' && sel?.isCollapsed && caretText(block) === 0) e.preventDefault();
    });
    d.addEventListener('input', onInput);
    d.addEventListener('keydown', (e) => {
      // Undo and redo go to the source's history, which holds the preview's edits too.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && block) {
        e.preventDefault();
        (e.shiftKey ? redo : undo)(view);
        void resync(view.state.selection.main.head);
      }
    });
    d.addEventListener('selectionchange', () => {
      if (!block) return;
      const at = caretText(block);
      const range = rangeOf(block);
      const m = range && blockMapFor(textNodes(block).text, source(), range);
      if (at !== null && m) follow(sourceOffset(m, at));
    });
    // Anything else in the article puts the source cursor at its block and hands over the keys.
    d.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('[contenteditable], a, button, input, .listen')) return;
      const el = target.closest('[data-src]');
      const head = target.closest('.post-head');
      let offset: number | null = null;
      if (el) offset = rangeOf(el)![0];
      else if (target.closest('.prose')) {
        // Highlighted code loses its position in the render: start from the block before it.
        let prev = target.closest('.prose > *')?.previousElementSibling;
        while (prev && !prev.hasAttribute('data-src')) prev = prev.previousElementSibling;
        const after = prev ? rangeOf(prev)![1] : 0;
        const next = /\S/.exec(source().slice(after));
        offset = after + (next?.index ?? 0);
      }
      else if (head) offset = Math.max(0, source().search(/^title:/m));
      if (offset === null) return;
      onLead();
      view.dispatch({ selection: { anchor: offset }, effects: EditorView.scrollIntoView(offset, { y: 'center' }) });
      view.focus();
    });
  }

  return { attach, prepare, editing: () => block !== null };
}

/** blockMap for a given text rather than the block's live text. */
function blockMapFor(text: string, source: string, range: [number, number]) {
  const src = source.slice(range[0], range[1]);
  const m = mapText(text, src);
  return m && { range, text, src, ...m };
}
