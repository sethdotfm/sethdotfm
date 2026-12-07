// Shared by runes and scatter: per-letter spans, and the original markup back afterward.

// Text-only targets; contacts stay real links in every effect.
export const textTargets = () => [...document.querySelectorAll<HTMLElement>('.name, .lede')];

const textNodes = (el: HTMLElement) => {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
};

const originals = new Map<HTMLElement, string>();

// Words stay unbreakable spans so line wrapping and justification still work.
export const splitChars = (el: HTMLElement) => {
  const out: HTMLElement[] = [];
  originals.set(el, el.innerHTML);
  for (const n of textNodes(el)) {
    const frag = document.createDocumentFragment();
    for (const part of n.data.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        frag.append(part);
        continue;
      }
      const word = document.createElement('span');
      word.className = 'fx-word';
      for (const ch of part) {
        const c = document.createElement('span');
        c.className = 'fx-ch';
        c.textContent = ch;
        word.append(c);
        out.push(c);
      }
      frag.append(word);
    }
    n.replaceWith(frag);
  }
  return out;
};

export const restoreText = () => {
  for (const [el, html] of originals) el.innerHTML = html;
  originals.clear();
};
