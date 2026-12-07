// The 3D scene for the orbit effect. Every glyph, rule and the S is an extruded solid at its position
// on the page. At rest the canvas looks the same as the page, and only the depth is new.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import opentype from 'opentype.js';
import { union } from 'polygon-clipping';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';

// opentype.js has no types. These types cover only what this file uses.
type PathCommand =
  | { type: 'M' | 'L'; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: 'Q'; x1: number; y1: number; x: number; y: number }
  | { type: 'Z' };
type Font = {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  tables: { fvar?: { axes: { tag: string; defaultValue: number; minValue: number; maxValue: number }[] } };
  charToGlyph(ch: string): {
    index: number;
    getPath(x: number, y: number, size: number, options: { variation: Record<string, number> }, font: Font): { commands: PathCommand[] };
  };
};

// The page's variable fonts as TTF (scripts/build-orbit-fonts.mjs), so 3D text uses the same weight
// and optical size that the browser used.
import serifUrl from '../assets/orbit/source-serif-4.ttf?url';
import sansUrl from '../assets/orbit/hanken-grotesk.ttf?url';

const fontCache = new Map<string, Promise<Font>>();
function loadFont(family: 'source-serif-4' | 'hanken-grotesk'): Promise<Font> {
  let p = fontCache.get(family);
  if (!p) {
    p = fetch(family === 'source-serif-4' ? serifUrl : sansUrl)
      .then((r) => r.arrayBuffer())
      .then((buf) => opentype.parse(buf));
    fontCache.set(family, p);
  }
  return p;
}

// The axis values that the browser used: weight from the computed style and, with optical sizing on,
// opsz from the font size in CSS px. Each value is clamped to the range of the font.
function axesFor(font: Font, cs: CSSStyleDeclaration, size: number) {
  const out: Record<string, number> = {};
  for (const a of font.tables.fvar?.axes ?? []) {
    let v = a.defaultValue;
    if (a.tag === 'wght') v = parseFloat(cs.fontWeight) || 400;
    if (a.tag === 'opsz' && cs.fontOpticalSizing !== 'none') v = size;
    out[a.tag] = Math.round(Math.min(a.maxValue, Math.max(a.minValue, v)) * 10) / 10;
  }
  return out;
}

// Extruded pieces, split by face: caps (front and back) and sides. The front can then use the flat
// page color, and the sides can have lighting.
type Pieces = { caps: THREE.BufferGeometry; sides: THREE.BufferGeometry };

// The front face is at z = 0, the back face at -depth, and the sides are on the exact outline. The
// rounded edge moves both faces in by up to `rimXY` (shape units) and curves out to the outline over
// `rimZ` px. The faces reuse the triangulation of the exact outline with the corners moved, so no new
// triangulation occurs. A limit on corner moves stops spikes at sharp serifs. All moves are in
// `rimOffset`, and the shader multiplies them by the lift.
const RIM_STEPS = 3;
const MITER_LIMIT = 2;

// The outward direction at each vertex, for a loop with the solid on its right.
function loopNormals(loop: THREE.Vector2[]) {
  const n = loop.length;
  const edge = loop.map((p, i) => {
    const q = loop[(i + 1) % n];
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return [-(q.y - p.y) / len, (q.x - p.x) / len];
  });
  const miter = loop.map((_, i) => {
    const [ax, ay] = edge[(i - 1 + n) % n];
    const [bx, by] = edge[i];
    const len = Math.hypot(ax + bx, ay + by);
    if (len < 1e-6) return [bx, by];
    const mx = (ax + bx) / len;
    const my = (ay + by) / len;
    const scale = Math.min(MITER_LIMIT, 1 / Math.max(1e-3, mx * bx + my * by));
    return [mx * scale, my * scale];
  });
  return { edge, miter };
}

function solid(shapes: THREE.Shape[], curveSegments: number, depth: number, rimXY: number, rimZ: number): Pieces {
  const rim = rimZ >= 0.6;
  const inset = rim ? rimXY : 0;
  // Profile from front to back: [inset, z, outward normal part, normal z part].
  const profile: [number, number, number, number][] = [];
  if (rim) {
    for (let k = 0; k <= RIM_STEPS; k++) {
      const a = (k / RIM_STEPS) * (Math.PI / 2);
      profile.push([inset * (1 - Math.sin(a)), -rimZ * (1 - Math.cos(a)), Math.sin(a), Math.cos(a)]);
    }
    for (let k = 0; k <= RIM_STEPS; k++) {
      const a = Math.PI / 2 + (k / RIM_STEPS) * (Math.PI / 2);
      profile.push([inset * (1 - Math.sin(a)), -depth + rimZ * (1 + Math.cos(a)), Math.sin(a), Math.cos(a)]);
    }
  } else {
    profile.push([0, 0, 1, 0], [0, -depth, 1, 0]);
  }
  const caps = { P: [] as number[], N: [] as number[], R: [] as number[] };
  const sides = { P: [] as number[], N: [] as number[], R: [] as number[] };
  // Vertex: [x, y, z, rimX, rimY].
  const tri = (into: typeof caps, v: number[][], n: number[][]) => {
    for (let i = 0; i < 3; i++) {
      into.P.push(v[i][0], v[i][1], v[i][2]);
      into.N.push(...n[i]);
      into.R.push(v[i][3], v[i][4]);
    }
  };
  for (const shape of shapes) {
    const { shape: rawOuter, holes: rawHoles } = shape.extractPoints(curveSegments);
    const clean = (pts: THREE.Vector2[]) => {
      const out = pts.filter((p, i) => i === 0 || p.distanceToSquared(pts[i - 1]) > 1e-8);
      if (out.length > 1 && out[0].distanceToSquared(out[out.length - 1]) < 1e-8) out.pop();
      return out;
    };
    // The outer loop is clockwise and holes are counter-clockwise, as triangulateShape expects. Thus
    // the solid is on the right of each loop, and (-dy, dx) points out of it.
    let outer = clean(rawOuter);
    if (outer.length < 3) continue;
    if (!THREE.ShapeUtils.isClockWise(outer)) outer = outer.reverse();
    const holes = rawHoles.map(clean).filter((h) => h.length >= 3).map((h) => (THREE.ShapeUtils.isClockWise(h) ? h.reverse() : h));
    const loops = [outer, ...holes];
    const normals = loops.map(loopNormals);
    const all = loops.flat();
    const allMiter = normals.flatMap((l) => l.miter);
    const at = (i: number, z: number) => [all[i].x, all[i].y, z, -allMiter[i][0] * inset, -allMiter[i][1] * inset];
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outer, holes)) {
      const [pa, pb, pc] = [all[a], all[b], all[c]];
      const ccw = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x) > 0;
      const [i1, i2] = ccw ? [b, c] : [c, b];
      const up = [0, 0, 1];
      const down = [0, 0, -1];
      tri(caps, [at(a, 0), at(i1, 0), at(i2, 0)], [up, up, up]);
      tri(caps, [at(a, -depth), at(i2, -depth), at(i1, -depth)], [down, down, down]);
    }
    loops.forEach((loop, li) => {
      const { edge, miter } = normals[li];
      const n = loop.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const [ex, ey] = edge[i];
        const v = (idx: number, o: number, z: number) => [loop[idx].x, loop[idx].y, z, -miter[idx][0] * o, -miter[idx][1] * o];
        const nn = (sn: number, cz: number) => [ex * sn, ey * sn, cz];
        for (let k = 0; k < profile.length - 1; k++) {
          const [o0, z0, s0, c0] = profile[k];
          const [o1, z1, s1, c1] = profile[k + 1];
          // This winding makes the face point out of the solid.
          tri(sides, [v(i, o0, z0), v(j, o0, z0), v(i, o1, z1)], [nn(s0, c0), nn(s0, c0), nn(s1, c1)]);
          tri(sides, [v(j, o0, z0), v(j, o1, z1), v(i, o1, z1)], [nn(s0, c0), nn(s1, c1), nn(s1, c1)]);
        }
      }
    });
  }
  const make = ({ P, N, R }: typeof caps) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('rimOffset', new THREE.Float32BufferAttribute(R, 2));
    return g;
  };
  return { caps: make(caps), sides: make(sides) };
}
// Fillet radius in px. It is small, so hairlines do not fold over.
const filletFor = (depth: number, size: number) => Math.min(depth * 0.06, size * 0.01);

const unitSquare = solid([new THREE.Shape().moveTo(-0.5, -0.5).lineTo(0.5, -0.5).lineTo(0.5, 0.5).lineTo(-0.5, 0.5)], 1, 1, 0, 0);

// The shader moves each vertex by its rim offset times the lift of the scene. At lift 0, the faces
// are the same as the page.
export const liftUniform = { value: 1 };
function withRim(material: THREE.Material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLift = liftUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 rimOffset;\nuniform float uLift;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy += rimOffset * uLift;');
  };
  return material;
}

type Ring = [number, number][];
const toV = ([x, y]: [number, number]) => new THREE.Vector2(x, y);
const signedArea = (r: Ring) => THREE.ShapeUtils.area(r.map(toV));

const inside = ([x, y]: [number, number], poly: Ring) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

// The inputs differ only in how they find solids. Variable-font contours overlap (a W is two Vs
// that cross), so containment parity can find a hole where there is a solid. Thus glyphs use
// winding. Traced loops and icon paths do not overlap, so parity is correct for them.
type SolidRule = 'winding' | 'evenOdd';

// Each solid with the rings it contains. Each hole goes to the smallest solid around it.
function nestRings(rings: Ring[], rule: SolidRule): Ring[][] {
  if (!rings.length) return [];
  const areas = rings.map(signedArea);
  const outerSign = Math.sign(areas.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)));
  const solid = rings.map((r, i) =>
    rule === 'winding' ? Math.sign(areas[i]) === outerSign : rings.filter((o, j) => j !== i && inside(r[0], o)).length % 2 === 0,
  );
  const solids = rings
    .flatMap((r, i) => (solid[i] ? [{ r, area: Math.abs(areas[i]), holes: [] as Ring[] }] : []))
    .sort((a, b) => a.area - b.area);
  rings.forEach((r, i) => {
    if (!solid[i]) solids.find((s) => inside(r[0], s.r))?.holes.push(r);
  });
  return solids.map((s) => [s.r, ...s.holes]);
}

// `merge` joins overlapping polygons into clean outlines. polygon-clipping can throw on degenerate
// input, and the outlines that are not joined still draw correctly.
function polysToShapes(polys: Ring[][], merge: boolean): THREE.Shape[] {
  if (!polys.length) return [];
  let out = polys;
  if (merge) {
    try {
      out = union(polys[0], ...polys.slice(1)) as Ring[][];
    } catch {
      /* Use the outlines as they are. */
    }
  }
  return out.map(([outer, ...holes]) => {
    const shape = new THREE.Shape(outer.map(toV));
    shape.holes = holes.map((h) => new THREE.Path(h.map(toV)));
    return shape;
  });
}

const ringsToShapes = (rings: Ring[], { rule, merge }: { rule: SolidRule; merge: boolean }) => polysToShapes(nestRings(rings, rule), merge);

function glyphShapes(sp: THREE.ShapePath): THREE.Shape[] {
  const rings: Ring[] = sp.subPaths.map((p) => p.getPoints(6).map((v) => [v.x, v.y] as [number, number])).filter((r) => r.length >= 3);
  return ringsToShapes(rings, { rule: 'winding', merge: true });
}

const glyphCache = new WeakMap<Font, Map<string, Pieces | null>>();
// x and y in font units (y up, origin at the pen position on the baseline). z in px, front at 0.
function glyphPieces(font: Font, ch: string, size: number, depth: number, variation: Record<string, number>): Pieces | null {
  let byChar = glyphCache.get(font);
  if (!byChar) glyphCache.set(font, (byChar = new Map()));
  // Each weight step makes new outlines, so clear the cache when it gets large.
  if (byChar.size > 4000) byChar.clear();
  const key = `${ch} ${size.toFixed(2)} ${depth} ${JSON.stringify(variation)}`;
  if (byChar.has(key)) return byChar.get(key)!;
  const glyph = font.charToGlyph(ch);
  let pieces: Pieces | null = null;
  if (glyph && glyph.index !== 0) {
    const sp = new THREE.ShapePath();
    for (const c of glyph.getPath(0, 0, font.unitsPerEm, { variation }, font).commands) {
      if (c.type === 'M') sp.moveTo(c.x, -c.y);
      else if (c.type === 'L') sp.lineTo(c.x, -c.y);
      else if (c.type === 'C') sp.bezierCurveTo(c.x1, -c.y1, c.x2, -c.y2, c.x, -c.y);
      else if (c.type === 'Q') sp.quadraticCurveTo(c.x1, -c.y1, c.x, -c.y);
    }
    const shapes = glyphShapes(sp);
    if (shapes.length) {
      const fillet = filletFor(depth, size);
      pieces = solid(shapes, 1, depth, (fillet * font.unitsPerEm) / size, fillet);
    }
  }
  byChar.set(key, pieces);
  return pieces;
}

const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
function cssColor(value: string) {
  swatch.clearRect(0, 0, 1, 1);
  swatch.fillStyle = value;
  swatch.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = swatch.getImageData(0, 0, 1, 1).data;
  return { color: new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace), visible: a > 0 };
}

// applyMatrix4 does not change custom attributes. The rim offset needs the same x/y transform.
function transformRim(geo: THREE.BufferGeometry, m: THREE.Matrix4) {
  const rim = geo.getAttribute('rimOffset') as THREE.BufferAttribute;
  const e = m.elements;
  for (let i = 0; i < rim.count; i++) {
    const rx = rim.getX(i);
    const ry = rim.getY(i);
    rim.setXY(i, e[0] * rx + e[4] * ry, e[1] * rx + e[5] * ry);
  }
  return geo;
}

type Bucket = { color: THREE.Color; caps: THREE.BufferGeometry[]; sides: THREE.BufferGeometry[] };

class LayerBuilder {
  buckets = new Map<string, Bucket>();
  constructor(
    public depth: number,
    public toWorld: (x: number, y: number) => [number, number],
  ) {}
  add(pieces: Pieces, colorCss: string, m: THREE.Matrix4) {
    const { color, visible } = cssColor(colorCss);
    if (!visible) return;
    const key = color.getHexString();
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { color, caps: [], sides: [] }));
    b.caps.push(transformRim(pieces.caps.clone().applyMatrix4(m), m));
    b.sides.push(transformRim(pieces.sides.clone().applyMatrix4(m), m));
  }
  // A client-space rectangle as a solid slab.
  rect(left: number, top: number, w: number, h: number, colorCss: string) {
    if (w <= 0 || h <= 0) return;
    const [x, y] = this.toWorld(left + w / 2, top + h / 2);
    this.add(unitSquare, colorCss, this.place(x, y, w, h));
  }
  // For pieces that are already at the depth of the layer (glyphs).
  placeFlat(x: number, y: number, s: number) {
    return new THREE.Matrix4().makeTranslation(x, y, 0).multiply(new THREE.Matrix4().makeScale(s, s, 1));
  }
  place(x: number, y: number, sx: number, sy: number, angle = 0) {
    return new THREE.Matrix4()
      .makeTranslation(x, y, 0)
      .multiply(new THREE.Matrix4().makeRotationZ(angle))
      .multiply(new THREE.Matrix4().makeScale(sx, sy, this.depth));
  }
  build(materials: (color: THREE.Color) => [THREE.Material, THREE.Material]) {
    const group = new THREE.Group();
    for (const b of this.buckets.values()) {
      const [face, side] = materials(b.color);
      const caps = mergeGeometries(b.caps);
      const sides = mergeGeometries(b.sides);
      b.caps.concat(b.sides).forEach((g) => g.dispose());
      if (caps) group.add(new THREE.Mesh(caps, face));
      if (sides) group.add(new THREE.Mesh(sides, side));
    }
    return group;
  }
}

const textCase = (ch: string, t: string) =>
  t === 'uppercase' ? ch.toUpperCase() : t === 'lowercase' ? ch.toLowerCase() : ch;

async function addText(el: Element, layer: LayerBuilder) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || !node.data.trim()) continue;
    const cs = getComputedStyle(parent);
    const size = parseFloat(cs.fontSize);
    const family = /serif/i.test(cs.fontFamily) && !/sans/i.test(cs.fontFamily) ? 'source-serif-4' : ('hanken-grotesk' as const);
    const font = await loadFont(family);
    const variation = axesFor(font, cs, size);
    const scale = size / font.unitsPerEm;
    const ascent = font.ascender / (font.ascender - font.descender);
    const underline = cs.textDecorationLine.includes('underline');
    let run: { left: number; right: number; y: number } | null = null;
    let prev: { i: number; top: number; right: number; baseline: number } | null = null;
    const flush = () => {
      if (run) layer.rect(run.left, run.y, run.right - run.left, parseFloat(cs.textDecorationThickness) || 1, cs.textDecorationColor);
      run = null;
    };
    for (let i = 0; i < node.data.length; i++) {
      const ch = node.data[i];
      if (/\s/.test(ch)) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getClientRects()[0];
      if (!r || r.width < 0.5) continue;
      // The inline box goes from ascender to descender, so the baseline is at that ratio.
      const baseline = r.top + r.height * ascent;
      // `hyphens: auto` draws a hyphen that is not in the text.
      if (prev && prev.i === i - 1 && r.top > prev.top + size / 2 && /\p{L}/u.test(ch) && /\p{L}/u.test(node.data[i - 1])) {
        const dash = glyphPieces(font, '-', size, layer.depth, variation);
        if (dash) {
          const [x, y] = layer.toWorld(prev.right, prev.baseline);
          layer.add(dash, cs.color, layer.placeFlat(x, y, scale));
        }
      }
      prev = { i, top: r.top, right: r.right, baseline };
      const pieces = glyphPieces(font, textCase(ch, cs.textTransform), size, layer.depth, variation);
      if (pieces) {
        const [x, y] = layer.toWorld(r.left, baseline);
        layer.add(pieces, cs.color, layer.placeFlat(x, y, scale));
      }
      if (underline) {
        const uy = baseline + size * 0.22;
        if (run && Math.abs(run.y - uy) < 1 && r.left - run.right < size) run.right = r.right;
        else {
          flush();
          run = { left: r.left, right: r.right, y: uy };
        }
      }
    }
    flush();
  }
}

function addBorders(el: Element, layer: LayerBuilder) {
  for (const n of [el, ...el.querySelectorAll('*')]) {
    const cs = getComputedStyle(n);
    if (parseFloat(cs.borderTopLeftRadius)) continue;
    const r = n.getBoundingClientRect();
    const top = parseFloat(cs.borderTopWidth);
    const bottom = parseFloat(cs.borderBottomWidth);
    if (top && cs.borderTopStyle !== 'none') layer.rect(r.left, r.top, r.width, top, cs.borderTopColor);
    if (bottom && cs.borderBottomStyle !== 'none') layer.rect(r.left, r.bottom - bottom, r.width, bottom, cs.borderBottomColor);
  }
}

// Marching squares on an alpha raster. Returns closed contours at `level`, in raster px.
function contours(alpha: Uint8ClampedArray, w: number, h: number, level: number): [number, number][][] {
  const at = (x: number, y: number) => alpha[(y * w + x) * 4 + 3];
  const hEdge = (x: number, y: number) => y * w + x;
  const vEdge = (x: number, y: number) => w * h + y * w + x;
  const point = (id: number): [number, number] => {
    const vertical = id >= w * h;
    const i = vertical ? id - w * h : id;
    const x = i % w;
    const y = (i - x) / w;
    const a = at(x, y);
    const b = vertical ? at(x, y + 1) : at(x + 1, y);
    const t = (level - a) / (b - a);
    return vertical ? [x, y + t] : [x + t, y];
  };
  const links = new Map<number, number[]>();
  const link = (p: number, q: number) => {
    (links.get(p) ?? links.set(p, []).get(p)!).push(q);
    (links.get(q) ?? links.set(q, []).get(q)!).push(p);
  };
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const c =
        (at(x, y) > level ? 8 : 0) | (at(x + 1, y) > level ? 4 : 0) | (at(x + 1, y + 1) > level ? 2 : 0) | (at(x, y + 1) > level ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const top = hEdge(x, y);
      const bottom = hEdge(x, y + 1);
      const left = vEdge(x, y);
      const right = vEdge(x + 1, y);
      switch (c) {
        case 1: case 14: link(left, bottom); break;
        case 2: case 13: link(bottom, right); break;
        case 3: case 12: link(left, right); break;
        case 4: case 11: link(top, right); break;
        case 6: case 9: link(top, bottom); break;
        case 7: case 8: link(left, top); break;
        case 5: link(left, bottom); link(top, right); break;
        case 10: link(left, top); link(bottom, right); break;
      }
    }
  }
  const out: [number, number][][] = [];
  const seen = new Set<number>();
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const loop: [number, number][] = [];
    let prev = -1;
    let cur = start;
    while (!seen.has(cur)) {
      seen.add(cur);
      loop.push(point(cur));
      const next = links.get(cur)!.find((n) => n !== prev && !seen.has(n));
      if (next === undefined) break;
      prev = cur;
      cur = next;
    }
    if (loop.length > 2) out.push(loop);
  }
  return out;
}

// Small filled SVGs (the contact icons), extruded as glyphs are.
function addIcons(el: Element, layer: LayerBuilder) {
  for (const svg of el.querySelectorAll('svg')) {
    const ctm = svg.getScreenCTM();
    if (!ctm) continue;
    // Parse without the viewBox. getScreenCTM converts user units to screen units.
    const data = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg">${svg.innerHTML}</svg>`);
    const color = getComputedStyle(svg).color;
    const toScreen = (v: THREE.Vector2) => {
      const p = new DOMPoint(v.x, v.y).matrixTransform(ctm);
      return toV(layer.toWorld(p.x, p.y));
    };
    // Nest the rings of each path, then join all paths, because the flap of the envelope overlaps its frame.
    const polys = data.paths.flatMap((path) =>
      nestRings(
        path.subPaths
          .map((sp) => sp.getPoints(8).map((v) => toScreen(v)).map((v) => [v.x, v.y] as [number, number]))
          .filter((r) => r.length >= 3),
        'evenOdd',
      ),
    );
    const shapes = polysToShapes(polys, true);
    if (!shapes.length) continue;
    const size = svg.getBoundingClientRect().height;
    const fillet = filletFor(layer.depth, size);
    layer.add(solid(shapes, 1, layer.depth, fillet, fillet), color, new THREE.Matrix4());
  }
}

// The S, made the same way as on the page: stroke, blur and threshold (the #s-smooth filter, which
// rounds the creases of heavy strokes). This class then traces and extrudes the outline.
class Stroke {
  group = new THREE.Group();
  private caps: THREE.Mesh;
  private sides: THREE.Mesh;
  private ink = document.createElement('canvas');
  private soft = document.createElement('canvas');

  constructor(
    private svg: SVGSVGElement,
    private layer: LayerBuilder,
    mats: (color: THREE.Color) => [THREE.Material, THREE.Material],
  ) {
    const path = svg.querySelector('path')!;
    const [face, side] = mats(cssColor(getComputedStyle(path).stroke).color);
    this.caps = new THREE.Mesh(new THREE.BufferGeometry(), face);
    this.sides = new THREE.Mesh(new THREE.BufferGeometry(), side);
    this.group.add(this.caps, this.sides);
    this.update();
  }

  update() {
    const paths = [...this.svg.querySelectorAll('path')];
    const ctm = paths[0]?.getScreenCTM();
    if (!ctm) return;
    // Chrome gives the width from var() as `calc(26.1px)`.
    const width = parseFloat(getComputedStyle(paths[0]).strokeWidth.match(/[\d.]+/)?.[0] ?? '0');
    // The slider script sets this blur from the stroke.
    const sigma = parseFloat(this.svg.querySelector('#s-smooth-blur')?.getAttribute('stdDeviation') ?? '0');
    const unit = Math.hypot(ctm.a, ctm.b);
    // One raster px for each CSS px is sufficient, because the contour interpolates the blurred edge.
    const box = this.svg.getBoundingClientRect();
    const pad = (width / 2 + sigma * 3) * unit + 4;
    const left = box.left - pad;
    const top = box.top - pad;
    const w = Math.ceil(box.width + pad * 2);
    const h = Math.ceil(box.height + pad * 2);
    for (const c of [this.ink, this.soft]) {
      c.width = w;
      c.height = h;
    }
    const ink = this.ink.getContext('2d')!;
    ink.setTransform(ctm.a, ctm.b, ctm.c, ctm.d, ctm.e - left, ctm.f - top);
    ink.lineWidth = width;
    ink.lineCap = 'round';
    ink.lineJoin = 'round';
    for (const p of paths) ink.stroke(new Path2D(p.getAttribute('d')!));
    const soft = this.soft.getContext('2d', { willReadFrequently: true })!;
    soft.filter = sigma ? `blur(${sigma * unit}px)` : 'none';
    soft.drawImage(this.ink, 0, 0);
    // The alpha ramp of the filter (slope 40, intercept -19.5) crosses one half at a = 0.4875.
    const loops = contours(soft.getImageData(0, 0, w, h).data, w, h, 0.4875 * 255).map((loop) =>
      loop.map(([x, y]) => this.layer.toWorld(left + x, top + y)),
    );
    const shapes = ringsToShapes(loops, { rule: 'evenOdd', merge: false });
    const fillet = Math.min(3, this.layer.depth * 0.08);
    const pieces = solid(shapes, 1, this.layer.depth, fillet, fillet);
    this.caps.geometry.dispose();
    this.sides.geometry.dispose();
    this.caps.geometry = pieces.caps;
    this.sides.geometry = pieces.sides;
  }
}
// The line boxes of each link in layer coordinates. A small pad makes thin text easier to hit.
type LinkBox = { a: HTMLAnchorElement; boxes: [number, number, number, number][] };
function linkBoxes(el: Element, toWorld: (x: number, y: number) => [number, number]): LinkBox[] {
  const pad = 3;
  const anchors = [...(el.matches('a[href]') ? [el] : []), ...el.querySelectorAll('a[href]')] as HTMLAnchorElement[];
  return anchors.map((a) => ({
    a,
    boxes: [...a.getClientRects()].map((r) => {
      const [x0, y1] = toWorld(r.left - pad, r.top - pad);
      const [x1, y0] = toWorld(r.right + pad, r.bottom + pad);
      return [x0, y0, x1, y1] as [number, number, number, number];
    }),
  }));
}

export type OrbitLayer = { el: Element; z: number; depth: number };

export class OrbitScene {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera();
  pivot = new THREE.Group();
  content = new THREE.Group();
  materials = new Map<string, [THREE.Material, THREE.Material]>();
  disposed = false;
  private building = 0;

  // `perspective` is the camera distance in px, so z = 0 is on the page's own pixels.
  constructor(
    private layers: OrbitLayer[],
    private perspective = 1400,
  ) {
    const canvas = this.renderer.domElement;
    canvas.className = 'fx-orbit-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const sun = new THREE.DirectionalLight(0xffffff, 0.9);
    sun.position.set(-0.4, 0.7, 1);
    this.scene.add(sun);
    this.pivot.add(this.content);
    this.scene.add(this.pivot);
    document.body.append(canvas);
  }

  private mats(color: THREE.Color): [THREE.Material, THREE.Material] {
    const key = color.getHexString();
    let m = this.materials.get(key);
    if (!m) {
      m = [withRim(new THREE.MeshBasicMaterial({ color })), withRim(new THREE.MeshLambertMaterial({ color }))];
      this.materials.set(key, m);
    }
    return m;
  }

  private built = new Map<Element, THREE.Group>();
  private strokes: Stroke[] = [];
  private view = { w: 0, h: 0, sx: 0, sy: 0 };

  // Builds again from the current page layout, for all layers or only `only`. If calls overlap, only
  // the latest one completes.
  async rebuild(only?: Element[]) {
    const ticket = ++this.building;
    if (!only) this.view = { w: innerWidth, h: innerHeight, sx: scrollX, sy: scrollY };
    const { w, h, sx, sy } = this.view;
    // World units: document px, y up, with the viewport center at the origin at scroll 0.
    // render() moves the content by the current scroll.
    const toWorld = (x: number, y: number): [number, number] => [x + sx - w / 2, -(y + sy) + h / 2];
    const fresh = new Map<Element, THREE.Group>();
    const strokes: Stroke[] = [];
    for (const { el, z, depth } of this.layers) {
      if (only && !only.includes(el)) continue;
      const layer = new LayerBuilder(depth, toWorld);
      let g: THREE.Group;
      if (el instanceof SVGSVGElement) {
        const stroke = new Stroke(el, layer, (c) => this.mats(c));
        strokes.push(stroke);
        g = stroke.group;
      } else {
        await addText(el, layer);
        addBorders(el, layer);
        addIcons(el, layer);
        if (ticket !== this.building || this.disposed) return;
        g = layer.build((c) => this.mats(c));
        g.userData.links = linkBoxes(el, toWorld);
      }
      g.userData.z = z;
      fresh.set(el, g);
    }
    for (const [el, g] of fresh) {
      const old = this.built.get(el);
      if (old) {
        this.content.remove(old);
        old.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      }
      g.visible = el !== this.flat;
      this.content.add(g);
      this.built.set(el, g);
    }
    if (!only || strokes.length) this.strokes = strokes;
    if (w !== this.renderer.domElement.clientWidth || h !== this.renderer.domElement.clientHeight) this.size(w, h);
  }

  // The weight slider changes only the width of the S and the glyphs of the name.
  async reweight() {
    for (const s of this.strokes) s.update();
    await this.rebuild(this.layers.filter(({ el }) => el.matches('.name')).map(({ el }) => el));
  }

  size(w = innerWidth, h = innerHeight) {
    this.renderer.setSize(w, h);
    this.camera.fov = (2 * Math.atan(h / 2 / this.perspective) * 180) / Math.PI;
    this.camera.aspect = w / h;
    this.camera.near = 10;
    this.camera.far = this.perspective * 4;
    this.camera.position.set(0, 0, this.perspective);
    this.camera.updateProjectionMatrix();
  }

  private ray = new THREE.Raycaster();
  // The link at a client point: the nearest layer plane that the ray crosses in the box of a link.
  linkAt(x: number, y: number): HTMLAnchorElement | null {
    const canvas = this.renderer.domElement;
    this.ray.setFromCamera(new THREE.Vector2((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2), this.camera);
    this.scene.updateMatrixWorld();
    let best: HTMLAnchorElement | null = null;
    let bestDist = Infinity;
    for (const g of this.content.children) {
      const links: LinkBox[] | undefined = g.userData.links;
      if (!links?.length) continue;
      const local = this.ray.ray.clone().applyMatrix4(g.matrixWorld.clone().invert());
      if (Math.abs(local.direction.z) < 1e-6) continue;
      const t = -local.origin.z / local.direction.z;
      if (t < 0) continue;
      const p = local.at(t, new THREE.Vector3());
      const hit = links.find(({ boxes }) => boxes.some(([x0, y0, x1, y1]) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1));
      if (!hit) continue;
      const dist = p.applyMatrix4(g.matrixWorld).distanceTo(this.camera.position);
      if (dist < bestDist) [best, bestDist] = [hit.a, dist];
    }
    return best;
  }

  // Content offset in its own rotated frame, so the orbit always turns around the center of the view.
  pan = new THREE.Vector3();
  // In screen px. One world unit is one px at the depth of the pivot.
  panBy(dx: number, dy: number) {
    this.pan.add(new THREE.Vector3(dx, -dy, 0).applyQuaternion(this.pivot.quaternion.clone().invert()));
  }

  // The layer that shows as the flat page, not in 3D, while it has keyboard focus.
  private flat: Element | null = null;
  showFlat(el: Element | null) {
    this.flat = el;
    for (const [layer, g] of this.built) g.visible = layer !== el;
  }

  // 0 is the flat page (no depth, no thickness) and 1 is the full scene. orbit.ts eases it in and out.
  lift = 1;

  // Degrees, as on the page: positive yaw turns the near side right, and positive pitch tilts it up.
  render(yaw: number, pitch: number) {
    if (this.disposed) return;
    for (const g of this.content.children) {
      g.position.z = (g.userData.z ?? 0) * this.lift;
      g.scale.z = Math.max(this.lift, 1e-3);
    }
    liftUniform.value = this.lift;
    this.content.position.set(-scrollX, scrollY, 0).add(this.pan);
    this.pivot.rotation.set(THREE.MathUtils.degToRad(-pitch), THREE.MathUtils.degToRad(yaw), 0);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.content.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const [a, b] of this.materials.values()) {
      a.dispose();
      b.dispose();
    }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
