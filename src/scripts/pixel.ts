import type { Effect } from './effect';

// The grid lives in bounding-box units, rewritten per element from its size, so cells stay 10px.
// WebKit blanks an element when a primitive has a subregion in user-space units, and at 3x it can
// stop painting the rest of the page too. In bounding-box units it paints the effect.
const CELL = 10;
let copies: SVGFilterElement[] = [];
let targets: Element[] = [];
// WebKit keeps a filter it already resolved, so each build uses fresh ids.
let build = 0;

const clear = () => {
  copies.forEach((f) => f.remove());
  targets.forEach((el) => ((el as HTMLElement).style.filter = ''));
  copies = [];
  targets = [];
};

const NS = 'http://www.w3.org/2000/svg';
const prim = (name: string, attrs: Record<string, string | number>) => {
  const p = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, String(v));
  return p;
};

const rebuild = () => {
  clear();
  const defs = document.querySelector('.fx-defs');
  if (!defs) return;
  build++;
  targets = [...document.querySelectorAll('.fx-target')];
  targets.forEach((el, i) => {
    const { width: w, height: h } = el.getBoundingClientRect();
    if (!w || !h) return;
    // The S's cells are 10 of its viewBox units, so they grow as it is drawn larger.
    const cell = el instanceof SVGSVGElement ? CELL * Math.min(w / el.viewBox.baseVal.width, h / el.viewBox.baseVal.height) : CELL;
    const fx = (n: number) => n / w;
    const fy = (n: number) => n / h;
    const f = prim('filter', { id: `fx-pixel-${build}-${i}`, x: 0, y: 0, width: '100%', height: '100%', primitiveUnits: 'objectBoundingBox' });
    f.append(
      prim('feFlood', { x: fx(cell * 0.4), y: fy(cell * 0.4), width: fx(cell * 0.2), height: fy(cell * 0.2) }),
      prim('feComposite', { width: fx(cell), height: fy(cell) }),
      prim('feTile', { result: 'grid' }),
      prim('feComposite', { in: 'SourceGraphic', in2: 'grid', operator: 'in' }),
      prim('feMorphology', { operator: 'dilate', radius: `${fx(cell / 2)} ${fy(cell / 2)}` }),
    );
    defs.append(f);
    copies.push(f);
    (el as HTMLElement).style.filter = `url(#${f.id})`;
  });
};

export const pixel: Effect = {
  snapColors: true,
  enter(signal) {
    rebuild();
    addEventListener('resize', rebuild, { signal });
    // The name changes size with the weight.
    document.getElementById('weight')?.addEventListener('input', rebuild, { signal });
  },
  leave: clear,
};
