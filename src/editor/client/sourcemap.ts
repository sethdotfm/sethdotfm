/** Mapping between the preview's rendered text and the Markdown source.
 *
 * The editor's render marks each block with `data-src="start-end"`, its absolute offsets in the
 * source (api.mjs, sourceMap). Inside a block, `mapText` walks the rendered text and the source
 * together: every rendered character is matched to the source character it came from, and the
 * source characters in between are markup (`**`, `[`, `](url)`, `## `, tags, escapes). Smart
 * punctuation and entities are matched by what they render as. When the walk cannot place every
 * rendered character, the block is unmappable and callers fall back to coarser behaviour. */

/** Start and end offsets in the source. */
export type SrcRange = [number, number];

/** A block's rendered text placed in its source slice (`mapText`). */
export interface BlockMap {
  range: SrcRange;
  text: string;
  src: string;
  at: Int32Array;
  skipped: Uint8Array;
}

export const rangeOf = (el: Element): SrcRange | null => {
  const m = /^(\d+)-(\d+)$/.exec(el.getAttribute('data-src') ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
};

/** Blocks whose text is edited in place: no mapped block inside them, and not code. */
export const LEAF = 'p, h1, h2, h3, h4, h5, h6, li, th, td';
export const isLeaf = (el: Element) => el.matches(LEAF) && !el.querySelector('[data-src], pre, img, iframe, figure, input');

const SMART: Record<string, string[]> = {
  '‘': ["'"],
  '’': ["'"],
  '“': ['"'],
  '”': ['"'],
  '–': ['--'],
  '—': ['---', '--'],
  '…': ['...'],
  ' ': [' ', '&nbsp;'],
};

const ENTITY = /^&(#\d+|#x[0-9a-f]+|[a-z]+\d*);/i;
const decodeEntity = (e: string) => {
  const t = document.createElement('textarea');
  t.innerHTML = e;
  return t.value;
};

/** For each rendered character, the source offset it came from (relative to `src`), or null if the
    text cannot be placed. `skipped[k]` is true for source characters that are markup. */
export function mapText(text: string, src: string): { at: Int32Array; skipped: Uint8Array } | null {
  const at = new Int32Array(text.length);
  const skipped = new Uint8Array(src.length).fill(1);
  let j = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    let matched = false;
    while (j < src.length) {
      const s = src[j];
      if (s === c) {
        at[i] = j;
        skipped[j] = 0;
        j++;
        matched = true;
        break;
      }
      // Escaped punctuation: `\*` renders as `*`.
      if (s === '\\' && src[j + 1] === c) {
        j++;
        continue;
      }
      if (s === '&') {
        const m = ENTITY.exec(src.slice(j, j + 12));
        if (m && decodeEntity(m[0]) === c) {
          at[i] = j;
          for (let k = j; k < j + m[0].length; k++) skipped[k] = 0;
          j += m[0].length;
          matched = true;
          break;
        }
      }
      const alt = SMART[c]?.find((a) => src.startsWith(a, j));
      if (alt) {
        at[i] = j;
        for (let k = j; k < j + alt.length; k++) skipped[k] = 0;
        j += alt.length;
        matched = true;
        break;
      }
      // Markup the rendered text never shows: a link or image target, an image, a tag.
      if (s === ']' && src[j + 1] === '(') {
        const close = src.indexOf(')', j);
        if (close < 0) return null;
        j = close + 1;
        continue;
      }
      if (s === '!' && src[j + 1] === '[' && c !== '!') {
        const close = /^!\[[^\]]*\]\([^)]*\)/.exec(src.slice(j));
        if (close) {
          j += close[0].length;
          continue;
        }
      }
      if (s === '<' && c !== '<') {
        const tag = /^<\/?[a-z][^>]*>/i.exec(src.slice(j));
        if (tag) {
          j += tag[0].length;
          continue;
        }
      }
      j++;
    }
    if (!matched) return null;
  }
  return { at, skipped };
}

/** The block's text with the offset of each of its text nodes in it. */
export function textNodes(block: Element): { nodes: Text[]; starts: number[]; text: string } {
  const doc = block.ownerDocument;
  const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = '';
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    nodes.push(n);
    starts.push(text.length);
    text += n.data;
  }
  return { nodes, starts, text };
}

/** The offset in the block's text of a DOM position inside it. */
export function textOffset(block: Element, node: Node, offset: number): number {
  const { nodes, starts, text } = textNodes(block);
  if (node.nodeType === Node.TEXT_NODE) {
    const k = nodes.indexOf(node as Text);
    return k < 0 ? 0 : starts[k] + offset;
  }
  // An element position: count the text before its offset-th child.
  const r = block.ownerDocument.createRange();
  r.setStart(block, 0);
  try {
    r.setEnd(node, offset);
  } catch {
    return text.length;
  }
  return r.toString().length;
}

/** The DOM position of a text offset in the block. */
export function domPosition(block: Element, offset: number): { node: Node; offset: number } {
  const { nodes, starts } = textNodes(block);
  for (let k = nodes.length - 1; k >= 0; k--) {
    if (starts[k] <= offset) return { node: nodes[k], offset: Math.min(offset - starts[k], nodes[k].data.length) };
  }
  return { node: block, offset: 0 };
}

/** A block's mapping against the current source, or null when unmappable. `text` defaults to the
    block's live text; preview editing passes the text from before an input. */
export function blockMap(block: Element, source: string, text = textNodes(block).text): BlockMap | null {
  const range = rangeOf(block);
  if (!range) return null;
  const src = source.slice(range[0], range[1]);
  const map = mapText(text, src);
  return map && { range, text, src, ...map };
}

/** The absolute source offset of a text offset in a mapped block: a caret between two rendered
    characters sits right after the earlier one, so typing continues its formatting. */
export function sourceOffset(m: BlockMap, offset: number): number {
  if (!m.text.length) return m.range[0] + leadingMarkup(m.src);
  if (offset <= 0) return m.range[0] + m.at[0];
  return m.range[0] + m.at[Math.min(offset, m.text.length) - 1] + 1;
}

/** Where text starts in an empty block's source, past `## ` or `- `. */
const leadingMarkup = (src: string) => /^\s*(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)?/.exec(src)?.[0].length ?? 0;

/** The text offset nearest a source offset in a mapped block. */
export function textAt(m: BlockMap, abs: number): number {
  const rel = abs - m.range[0];
  for (let i = 0; i < m.text.length; i++) if (m.at[i] >= rel) return i;
  return m.text.length;
}
