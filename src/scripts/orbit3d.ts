// Orbit's 3D scene. Every glyph, rule and the S are extruded solids placed where the page
// draws them, so at rest the canvas matches the page and only the depth is new.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import opentype from 'opentype.js';

type Font = any;

// Static instances: opentype.js can't read the variable woff2 the page uses.
const fontUrls = import.meta.glob(
  '/node_modules/@fontsource/{source-serif-4,hanken-grotesk}/files/*-latin-[1-9]00-normal.woff',
  { query: '?url', import: 'default' },
) as Record<string, () => Promise<string>>;

const fontCache = new Map<string, Promise<Font>>();
function loadFont(family: string, weight: number): Promise<Font> {
  const min = family === 'hanken-grotesk' ? 100 : 200;
  const w = Math.min(900, Math.max(min, Math.round(weight / 100) * 100));
  const key = `${family}-latin-${w}-normal.woff`;
  let p = fontCache.get(key);
  if (!p) {
    const path = Object.keys(fontUrls).find((k) => k.endsWith(`/${key}`));
    if (!path) return Promise.reject(new Error(`no font ${key}`));
    p = fontUrls[path]()
      .then((url) => fetch(url))
      .then((r) => r.arrayBuffer())
      .then((buf) => opentype.parse(buf));
    fontCache.set(key, p);
  }
  return p;
}

/* ---------- geometry ---------- */

// Extruded pieces split by face: caps (front and back) and sides, so the front can be flat
// page color and the sides lit.
type Pieces = { caps: THREE.BufferGeometry; sides: THREE.BufferGeometry };

function split(geo: THREE.BufferGeometry): Pieces {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const take = (index: number) => {
    const p: number[] = [];
    const n: number[] = [];
    for (const g of geo.groups.filter((g) => g.materialIndex === index)) {
      for (let i = g.start; i < g.start + g.count; i++) {
        p.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        n.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    return out;
  };
  const pieces = { caps: take(0), sides: take(1) };
  geo.dispose();
  return pieces;
}

// Unit depth (z 0..1); placement scales z to the layer's thickness.
const extrude = (shapes: THREE.Shape[], curveSegments: number) =>
  split(new THREE.ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false, curveSegments }));

const unitSquare = extrude([new THREE.Shape().moveTo(-0.5, -0.5).lineTo(0.5, -0.5).lineTo(0.5, 0.5).lineTo(-0.5, 0.5)], 1);
const unitDisc = extrude([new THREE.Shape().absarc(0, 0, 1, 0, Math.PI * 2, false)], 24);

const glyphCache = new WeakMap<Font, Map<string, Pieces | null>>();
// Font units, y up, origin on the baseline at the glyph's pen position.
function glyphPieces(font: Font, ch: string): Pieces | null {
  let byChar = glyphCache.get(font);
  if (!byChar) glyphCache.set(font, (byChar = new Map()));
  if (byChar.has(ch)) return byChar.get(ch)!;
  const glyph = font.charToGlyph(ch);
  let pieces: Pieces | null = null;
  if (glyph && glyph.index !== 0) {
    const sp = new THREE.ShapePath();
    for (const c of glyph.getPath(0, 0, font.unitsPerEm).commands) {
      if (c.type === 'M') sp.moveTo(c.x, -c.y);
      else if (c.type === 'L') sp.lineTo(c.x, -c.y);
      else if (c.type === 'C') sp.bezierCurveTo(c.x1, -c.y1, c.x2, -c.y2, c.x, -c.y);
      else if (c.type === 'Q') sp.quadraticCurveTo(c.x1, -c.y1, c.x, -c.y);
    }
    if (sp.subPaths.length) {
      // TrueType and CFF wind outers opposite ways; the largest contour is always an outer.
      const areas = sp.subPaths.map((p) => THREE.ShapeUtils.area(p.getPoints()));
      const biggest = areas.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
      pieces = extrude(sp.toShapes(biggest > 0), 6);
    }
  }
  byChar.set(ch, pieces);
  return pieces;
}

/* ---------- reading the page ---------- */

const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
function cssColor(value: string) {
  swatch.clearRect(0, 0, 1, 1);
  swatch.fillStyle = value;
  swatch.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = swatch.getImageData(0, 0, 1, 1).data;
  return { color: new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace), visible: a > 0 };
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
    b.caps.push(pieces.caps.clone().applyMatrix4(m));
    b.sides.push(pieces.sides.clone().applyMatrix4(m));
  }
  // Client-space rectangle as a solid slab.
  rect(left: number, top: number, w: number, h: number, colorCss: string) {
    if (w <= 0 || h <= 0) return;
    const [x, y] = this.toWorld(left + w / 2, top + h / 2);
    this.add(unitSquare, colorCss, this.place(x, y, w, h));
  }
  place(x: number, y: number, sx: number, sy: number, angle = 0) {
    return new THREE.Matrix4()
      .makeTranslation(x, y, -this.depth)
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
    const family = /serif/i.test(cs.fontFamily) && !/sans/i.test(cs.fontFamily) ? 'source-serif-4' : 'hanken-grotesk';
    const font = await loadFont(family, parseFloat(cs.fontWeight) || 400);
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
      // The inline box spans ascender to descender, so the baseline sits at that ratio.
      const baseline = r.top + r.height * ascent;
      // `hyphens: auto` draws its hyphen without putting one in the text.
      if (prev && prev.i === i - 1 && r.top > prev.top + size / 2 && /\p{L}/u.test(ch) && /\p{L}/u.test(node.data[i - 1])) {
        const dash = glyphPieces(font, '-');
        if (dash) {
          const [x, y] = layer.toWorld(prev.right, prev.baseline);
          layer.add(dash, cs.color, layer.place(x, y, scale, scale));
        }
      }
      prev = { i, top: r.top, right: r.right, baseline };
      const pieces = glyphPieces(font, textCase(ch, cs.textTransform));
      if (pieces) {
        const [x, y] = layer.toWorld(r.left, baseline);
        layer.add(pieces, cs.color, layer.place(x, y, scale, scale));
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

// The S as a swept stroke: a slab per step and a disc per point, which gives round caps and
// joins. Instanced, so a weight change only rewrites matrices; the sampled path stays put.
class Stroke {
  group = new THREE.Group();
  private paths: { path: SVGPathElement; pts: [number, number][]; meshes: THREE.InstancedMesh[] }[] = [];
  private m = new THREE.Matrix4();

  constructor(
    svg: SVGSVGElement,
    private layer: LayerBuilder,
    mats: (color: THREE.Color) => [THREE.Material, THREE.Material],
  ) {
    for (const path of svg.querySelectorAll('path')) {
      const ctm = path.getScreenCTM();
      if (!ctm) continue;
      const length = path.getTotalLength();
      const steps = Math.max(2, Math.ceil(length / 2));
      const pts = Array.from({ length: steps + 1 }, (_, i) => {
        const p = path.getPointAtLength((length * i) / steps);
        const c = new DOMPoint(p.x, p.y).matrixTransform(ctm);
        return layer.toWorld(c.x, c.y);
      });
      const [face, side] = mats(cssColor(getComputedStyle(path).stroke).color);
      const meshes = [
        new THREE.InstancedMesh(unitDisc.caps, face, pts.length),
        new THREE.InstancedMesh(unitDisc.sides, side, pts.length),
        new THREE.InstancedMesh(unitSquare.caps, face, steps),
        new THREE.InstancedMesh(unitSquare.sides, side, steps),
      ];
      this.group.add(...meshes);
      this.paths.push({ path, pts, meshes });
    }
    this.update();
  }

  update() {
    for (const { path, pts, meshes } of this.paths) {
      const ctm = path.getScreenCTM();
      // Chrome reports the var()-driven width as `calc(26.1px)`.
      const width = parseFloat(getComputedStyle(path).strokeWidth.match(/[\d.]+/)?.[0] ?? '0');
      const radius = (width * Math.hypot(ctm?.a ?? 1, ctm?.b ?? 0)) / 2;
      pts.forEach(([x, y], i) => {
        this.m.copy(this.layer.place(x, y, radius, radius));
        meshes[0].setMatrixAt(i, this.m);
        meshes[1].setMatrixAt(i, this.m);
        const next = pts[i + 1];
        if (!next) return;
        const dx = next[0] - x;
        const dy = next[1] - y;
        this.m.copy(this.layer.place(x + dx / 2, y + dy / 2, Math.hypot(dx, dy), radius * 2, Math.atan2(dy, dx)));
        meshes[2].setMatrixAt(i, this.m);
        meshes[3].setMatrixAt(i, this.m);
      });
      for (const mesh of meshes) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
  }
}

/* ---------- scene ---------- */

export type OrbitLayer = { sel: string; z: number; depth: number };

export class OrbitScene {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera();
  pivot = new THREE.Group();
  content = new THREE.Group();
  materials = new Map<string, [THREE.Material, THREE.Material]>();
  disposed = false;
  private building = 0;

  // `perspective` matches the old CSS perspective so z = 0 lands on the page's own pixels.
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
      m = [new THREE.MeshBasicMaterial({ color }), new THREE.MeshLambertMaterial({ color })];
      this.materials.set(key, m);
    }
    return m;
  }

  private built = new Map<string, THREE.Group[]>();
  private strokes: Stroke[] = [];
  private view = { w: 0, h: 0, sx: 0, sy: 0 };

  // Rebuilds from the page's current layout, all layers or just `only`; overlapping calls
  // keep only the latest.
  async rebuild(only?: string[]) {
    const ticket = ++this.building;
    if (!only) this.view = { w: innerWidth, h: innerHeight, sx: scrollX, sy: scrollY };
    const { w, h, sx, sy } = this.view;
    // World: document px, y up, offset so the viewport center is the origin at scroll 0.
    // render() shifts the content by the live scroll.
    const toWorld = (x: number, y: number): [number, number] => [x + sx - w / 2, -(y + sy) + h / 2];
    const fresh = new Map<string, THREE.Group[]>();
    const strokes: Stroke[] = [];
    for (const { sel, z, depth } of this.layers) {
      if (only && !only.includes(sel)) continue;
      const groups: THREE.Group[] = [];
      for (const el of document.querySelectorAll(sel)) {
        const layer = new LayerBuilder(depth, toWorld);
        let g: THREE.Group;
        if (el instanceof SVGSVGElement) {
          const stroke = new Stroke(el, layer, (c) => this.mats(c));
          strokes.push(stroke);
          g = stroke.group;
        } else {
          await addText(el, layer);
          addBorders(el, layer);
          if (ticket !== this.building || this.disposed) return;
          g = layer.build((c) => this.mats(c));
        }
        g.position.z = z;
        groups.push(g);
      }
      fresh.set(sel, groups);
    }
    for (const [sel, groups] of fresh) {
      for (const old of this.built.get(sel) ?? []) {
        this.content.remove(old);
        old.traverse((o) => {
          if (!(o instanceof THREE.InstancedMesh)) (o as THREE.Mesh).geometry?.dispose();
        });
      }
      this.content.add(...groups);
      this.built.set(sel, groups);
    }
    if (!only || strokes.length) this.strokes = strokes;
    if (w !== this.renderer.domElement.clientWidth || h !== this.renderer.domElement.clientHeight) this.size(w, h);
  }

  // The weight slider moves only the S's width and the name's glyphs.
  async reweight() {
    for (const s of this.strokes) s.update();
    await this.rebuild(['.name']);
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

  // Degrees, in the page's sense: positive yaw turns the near side right, positive pitch tips it up.
  render(yaw: number, pitch: number) {
    if (this.disposed) return;
    this.content.position.set(-scrollX, scrollY, 0);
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
