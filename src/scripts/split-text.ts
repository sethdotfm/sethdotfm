// Text only. The links stay real links, because only their text nodes are split.
export const textTargets = () => [...document.querySelectorAll<HTMLElement>('.name, .lede, .contact-value, .foot-link')];

const textNodes = (el: HTMLElement) => {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
};

const originals = new Map<HTMLElement, string>();

// Each word is one span that does not break, so line wrapping and justification continue to work.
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
