// Justified lines all start at the same box edge, but each line's first letter has its own
// side bearing, so the ink starts staggered. The syllable span that starts each line (see
// index.astro) shifts left by that bearing, position: relative so nothing reflows.
const ruler = document.createElement('canvas').getContext('2d')!;
const root = document.documentElement;

// Negative when the ink starts right of the pen, which is the usual case.
function inkLeft(ch: string, cs: CSSStyleDeclaration) {
  ruler.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  return ruler.measureText(ch).actualBoundingBoxLeft;
}

function align(p: HTMLElement) {
  // The runes and scatter effects rewrite this text while they're on.
  if (root.classList.contains('fx-runes') || root.classList.contains('fx-scatter')) return;
  const parts = [...p.querySelectorAll<HTMLElement>('.syl')];
  for (const s of parts) s.style.left = '';
  const cs = getComputedStyle(p);
  const edge = p.getBoundingClientRect().left + parseFloat(cs.paddingLeft);
  for (const s of parts) {
    const r = s.getClientRects()[0];
    if (!r || Math.abs(r.left - edge) > 1) continue;
    s.style.position = 'relative';
    s.style.left = `${inkLeft(s.textContent![0], cs).toFixed(2)}px`;
  }
}

export function alignLineStarts(p: HTMLElement | null) {
  if (!p) return;
  let frame = 0;
  const run = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => align(p));
  };
  run();
  document.fonts.ready.then(run);
  addEventListener('resize', run);
  // Effects that rewrite the text restore it on leave; realign after.
  new MutationObserver(run).observe(root, { attributes: true, attributeFilter: ['class'] });
}
