import type { Effect } from './effect';

// A canvas mosaic over the page. Each .fx-target is drawn again on a small canvas (text, borders,
// underlines and SVG paths, which is all the targets hold), and each cell takes the most opaque
// color in a dot at its center. SVG filters did this at about a second a pass on phones.
const CELL = 10;
// Sample pixels per cell edge; the center dot is the middle fifth.
const SUB = 25;
const DOT = [10, 15];

type Rect = { x: number; y: number; w: number; h: number };

const alpha = (css: string) => {
  if (!css || css === 'none' || css === 'transparent') return 0;
  const m = css.match(/[\d.]+%?/g) ?? [];
  const a = m[3];
  return a === undefined ? 1 : a.endsWith('%') ? parseFloat(a) / 100 : Number(a);
};

const drawBorders = (ctx: CanvasRenderingContext2D, el: Element) => {
  const s = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const sides = [
    ['top', r.left, r.top, r.width, 0],
    ['bottom', r.left, r.bottom, r.width, 0],
    ['left', r.left, r.top, 0, r.height],
    ['right', r.right, r.top, 0, r.height],
  ] as const;
  for (const [side, x, y, w, h] of sides) {
    const width = parseFloat(s.getPropertyValue(`border-${side}-width`));
    const color = s.getPropertyValue(`border-${side}-color`);
    if (!width || s.getPropertyValue(`border-${side}-style`) === 'none' || !alpha(color)) continue;
    ctx.fillStyle = color;
    ctx.fillRect(x - (side === 'right' ? width : 0), y - (side === 'bottom' ? width : 0), w || width, h || width);
  }
};

const range = document.createRange();

const drawText = (ctx: CanvasRenderingContext2D, node: Text) => {
  const parent = node.parentElement;
  if (!parent) return;
  const s = getComputedStyle(parent);
  if (s.visibility !== 'visible') return;
  ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  ctx.fillStyle = s.color;
  const m = ctx.measureText('x');
  const ascent = m.fontBoundingBoxAscent;
  const contentHeight = ascent + m.fontBoundingBoxDescent;
  const under = s.textDecorationLine.includes('underline') && alpha(s.textDecorationColor) > 0;
  const upper = s.textTransform === 'uppercase';
  let i = 0;
  for (const ch of node.data) {
    const start = i;
    i += ch.length;
    if (/\s/.test(ch)) continue;
    range.setStart(node, start);
    range.setEnd(node, i);
    const r = range.getClientRects()[0];
    if (!r) continue;
    // The range's box is the font's content area, so the baseline sits at its ascent.
    const baseline = r.top + (r.height - contentHeight) / 2 + ascent;
    ctx.fillText(upper ? ch.toUpperCase() : ch, r.left, baseline);
    if (under) {
      ctx.save();
      ctx.fillStyle = s.textDecorationColor;
      // A dotted line covers about half its length.
      if (s.textDecorationStyle === 'dotted') ctx.globalAlpha = 0.5;
      ctx.fillRect(r.left, baseline + (parseFloat(s.textUnderlineOffset) || 0), r.width, parseFloat(s.textDecorationThickness) || 1);
      ctx.restore();
    }
  }
};

const drawPath = (ctx: CanvasRenderingContext2D, path: SVGPathElement) => {
  const s = getComputedStyle(path);
  const m = path.getScreenCTM();
  if (!m || s.visibility !== 'visible' || path.closest('defs')) return;
  const shape = new Path2D(path.getAttribute('d') ?? '');
  ctx.save();
  ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
  if (alpha(s.fill)) {
    ctx.fillStyle = s.fill;
    ctx.fill(shape, s.fillRule === 'evenodd' ? 'evenodd' : 'nonzero');
  }
  if (alpha(s.stroke)) {
    ctx.strokeStyle = s.stroke;
    ctx.lineWidth = parseFloat(s.strokeWidth);
    ctx.lineCap = s.strokeLinecap as CanvasLineCap;
    ctx.lineJoin = s.strokeLinejoin as CanvasLineJoin;
    ctx.stroke(shape);
  }
  ctx.restore();
};

const scratch = document.createElement('canvas');
const sctx = scratch.getContext('2d', { willReadFrequently: true })!;

// One color per cell, row by row, as RGBA bytes.
const sample = (el: Element, box: Rect, cell: number) => {
  const k = SUB / cell;
  scratch.width = Math.ceil(box.w * k);
  scratch.height = Math.ceil(box.h * k);
  sctx.setTransform(k, 0, 0, k, -k * box.x, -k * box.y);
  drawBorders(sctx, el);
  el.querySelectorAll('*').forEach((d) => drawBorders(sctx, d));
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) drawText(sctx, walker.currentNode as Text);
  el.querySelectorAll('path').forEach((p) => drawPath(sctx, p));
  const { data, width, height } = sctx.getImageData(0, 0, scratch.width, scratch.height);
  const cols = Math.ceil(box.w / cell);
  const rows = Math.ceil(box.h / cell);
  const out = new Uint8ClampedArray(cols * rows * 4);
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      let best = -1;
      for (let y = row * SUB + DOT[0]; y < Math.min(row * SUB + DOT[1], height); y++)
        for (let x = col * SUB + DOT[0]; x < Math.min(col * SUB + DOT[1], width); x++) {
          const p = (y * width + x) * 4;
          if (best < 0 || data[p + 3] > data[best + 3]) best = p;
        }
      if (best >= 0) out.set(data.subarray(best, best + 4), (row * cols + col) * 4);
    }
  return { cols, rows, colors: out };
};

let canvas: HTMLCanvasElement | null = null;

const draw = () => {
  if (!canvas) return;
  const targets = [...document.querySelectorAll<HTMLElement>('.fx-target')]
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { el, box: { x: r.left, y: r.top, w: r.width, h: r.height } };
    })
    .filter(({ box }) => box.w && box.h)
    // On phones the S sits behind the text with a negative z-index.
    .sort((a, b) => (parseInt(getComputedStyle(a.el).zIndex) || 0) - (parseInt(getComputedStyle(b.el).zIndex) || 0));
  if (!targets.length) return;
  const dpr = devicePixelRatio;
  const left = Math.floor(Math.min(...targets.map((t) => t.box.x)));
  const top = Math.floor(Math.min(...targets.map((t) => t.box.y)));
  const right = Math.ceil(Math.max(...targets.map((t) => t.box.x + t.box.w)));
  const bottom = Math.ceil(Math.max(...targets.map((t) => t.box.y + t.box.h)));
  Object.assign(canvas.style, { left: `${left + scrollX}px`, top: `${top + scrollY}px`, width: `${right - left}px`, height: `${bottom - top}px` });
  canvas.width = Math.round((right - left) * dpr);
  canvas.height = Math.round((bottom - top) * dpr);
  const ctx = canvas.getContext('2d')!;
  // Cell edges round to device pixels, so neighbors meet without seams or overlap.
  const px = (v: number) => Math.round(v * dpr);
  for (const { el, box } of targets) {
    // The S's cells are 10 of its viewBox units, so they grow as it is drawn larger.
    const vb = el instanceof SVGSVGElement ? el.viewBox.baseVal : null;
    const cell = vb ? CELL * Math.min(box.w / vb.width, box.h / vb.height) : CELL;
    const { cols, rows, colors } = sample(el, box, cell);
    const ox = box.x - left;
    const oy = box.y - top;
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        const p = (row * cols + col) * 4;
        if (!colors[p + 3]) continue;
        ctx.fillStyle = `rgb(${colors[p]} ${colors[p + 1]} ${colors[p + 2]} / ${colors[p + 3] / 255})`;
        const x0 = px(ox + col * cell);
        const y0 = px(oy + row * cell);
        ctx.fillRect(x0, y0, px(ox + Math.min((col + 1) * cell, box.w)) - x0, px(oy + Math.min((row + 1) * cell, box.h)) - y0);
      }
  }
};

let queued = 0;
const redraw = () => {
  if (!queued) queued = requestAnimationFrame(() => ((queued = 0), draw()));
};

export const pixel: Effect = {
  snapColors: true,
  async enter(signal) {
    await document.fonts.ready;
    if (signal.aborted) return;
    canvas = document.createElement('canvas');
    canvas.className = 'fx-pixel-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    draw();
    document.documentElement.classList.add('fx-pixel-ready');
    addEventListener('resize', redraw, { signal });
    // The name and the S change with the weight, and links change color on hover and focus.
    document.getElementById('weight')?.addEventListener('input', redraw, { signal });
    for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) document.addEventListener(type, redraw, { signal });
  },
  leave() {
    cancelAnimationFrame(queued);
    queued = 0;
    canvas?.remove();
    canvas = null;
    document.documentElement.classList.remove('fx-pixel-ready');
  },
};
