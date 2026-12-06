// The unlabeled effects slider. Each stop toggles `fx-<name>` on <html>; stops with behavior
// get enter/leave hooks. Effects never touch the sliders, so the visitor can always slide back.

type Effect = { enter?: () => void; leave?: () => void };

const root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const names: Record<string, string> = {
  none: 'Normal',
  pixel: 'Pixels',
  dark: 'Dark',
  mirror: 'Mirror',
  split: 'Split',
  runes: 'Runes',
  scatter: 'Scatter',
  orbit: 'Orbit',
};

// Text-only targets; contacts stay real links in every effect.
const textTargets = () =>
  [...document.querySelectorAll<HTMLElement>('.name, .lede, .about-title, .about')];

const textNodes = (el: HTMLElement) => {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
};

/* ---------- Shared: split text into per-letter spans, and put it back ---------- */

const originals = new Map<HTMLElement, string>();

// Words stay unbreakable spans so line wrapping and justification still work.
const splitChars = (el: HTMLElement) => {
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
const restoreText = () => {
  for (const [el, html] of originals) el.innerHTML = html;
  originals.clear();
};

/* ---------- Runes: Elder Futhark drawn over the letters; hover deciphers ---------- */

const futhark: Record<string, string> = {
  a: 'ᚨ', b: 'ᛒ', c: 'ᚲ', d: 'ᛞ', e: 'ᛖ', f: 'ᚠ', g: 'ᚷ', h: 'ᚺ', i: 'ᛁ', j: 'ᛃ', k: 'ᚲ', l: 'ᛚ', m: 'ᛗ',
  n: 'ᚾ', o: 'ᛟ', p: 'ᛈ', q: 'ᛩ', r: 'ᚱ', s: 'ᛋ', t: 'ᛏ', u: 'ᚢ', v: 'ᚡ', w: 'ᚹ', x: 'ᛪ', y: 'ᛦ', z: 'ᛉ',
};
const runeList = Object.values(futhark);
const randomRune = () => runeList[(Math.random() * runeList.length) | 0];

// The Latin letters stay in place (transparent) and the rune is an overlay, so the
// layout never moves while text deciphers.
const runeChars = new Map<HTMLElement, HTMLElement[]>();
let runeTimer = 0;
const decodeTimers = new Map<HTMLElement, number>();

const decipher = (el: HTMLElement, reveal: boolean) => {
  cancelAnimationFrame(decodeTimers.get(el) ?? 0);
  const list = runeChars.get(el) ?? [];
  const start = performance.now();
  const duration = still ? 0 : Math.min(700, 220 + list.length * 4);
  const frame = (now: number) => {
    const t = duration ? Math.min(1, (now - start) / duration) : 1;
    const shown = Math.round((reveal ? t : 1 - t) * list.length);
    list.forEach((c, i) => {
      const plain = c.textContent ?? '';
      if (i < shown) {
        c.classList.add('on');
      } else {
        c.classList.remove('on');
        c.dataset.r = i < shown + 3 ? randomRune() : futhark[plain.toLowerCase()];
      }
    });
    if (t < 1) decodeTimers.set(el, requestAnimationFrame(frame));
  };
  decodeTimers.set(el, requestAnimationFrame(frame));
};

const onRuneOver = (e: Event) => decipher(e.currentTarget as HTMLElement, true);
const onRuneOut = (e: Event) => decipher(e.currentTarget as HTMLElement, false);

// Runes drift up off the mark like sparks off a reading desk.
const floatRune = () => {
  const mark = document.querySelector<SVGElement>('.specimen-mark');
  if (!mark) return;
  const box = mark.getBoundingClientRect();
  if (box.bottom < 0 || box.top > innerHeight) return;
  const glyph = document.createElement('span');
  glyph.className = 'fx-rune-float';
  glyph.textContent = randomRune();
  glyph.style.left = `${box.left + Math.random() * box.width}px`;
  glyph.style.top = `${box.top + box.height * (0.3 + Math.random() * 0.6)}px`;
  glyph.style.setProperty('--dx', `${(Math.random() - 0.5) * 60}px`);
  document.body.append(glyph);
  glyph.addEventListener('animationend', () => glyph.remove());
};

const runes: Effect = {
  enter() {
    for (const el of textTargets()) {
      const letters = splitChars(el).filter((c) => futhark[(c.textContent ?? '').toLowerCase()]);
      for (const c of letters) {
        c.dataset.r = futhark[c.textContent!.toLowerCase()];
        // The letter gets its own box so it and the rune can share one grid cell and baseline.
        const l = document.createElement('span');
        l.className = 'fx-l';
        l.textContent = c.textContent;
        c.replaceChildren(l);
      }
      runeChars.set(el, letters);
      el.addEventListener('pointerenter', onRuneOver);
      el.addEventListener('pointerleave', onRuneOut);
    }
    if (!still) runeTimer = window.setInterval(floatRune, 260);
  },
  leave() {
    clearInterval(runeTimer);
    for (const id of decodeTimers.values()) cancelAnimationFrame(id);
    decodeTimers.clear();
    for (const el of runeChars.keys()) {
      el.removeEventListener('pointerenter', onRuneOver);
      el.removeEventListener('pointerleave', onRuneOut);
    }
    runeChars.clear();
    restoreText();
    document.querySelectorAll('.fx-rune-float').forEach((g) => g.remove());
  },
};

/* ---------- Scatter: letters flee the cursor ---------- */

let chars: HTMLElement[] = [];
let pointer = { x: -1e4, y: -1e4 };
let scatterFrame = 0;

const scatterTick = () => {
  scatterFrame = 0;
  const reach = 140;
  chars.forEach((c, i) => {
    const r = c.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const dx = r.left + r.width / 2 - pointer.x;
    const dy = r.top + r.height / 2 - pointer.y;
    const d = Math.hypot(dx, dy) || 1;
    const push = Math.max(0, reach - d) / reach;
    c.style.transform = push
      ? `translate(${((dx / d) * push * 34).toFixed(1)}px, ${((dy / d) * push * 34).toFixed(1)}px) rotate(${(push * Math.sin(i) * 25).toFixed(1)}deg)`
      : '';
  });
};
const queueScatter = () => {
  if (!scatterFrame) scatterFrame = requestAnimationFrame(scatterTick);
};
const onScatterMove = (e: PointerEvent) => {
  pointer = { x: e.clientX, y: e.clientY };
  queueScatter();
};
const onScatterLeave = () => {
  pointer = { x: -1e4, y: -1e4 };
  queueScatter();
};

const scatter: Effect = {
  enter() {
    chars = textTargets().flatMap(splitChars);
    addEventListener('pointermove', onScatterMove);
    document.addEventListener('pointerleave', onScatterLeave);
  },
  leave() {
    removeEventListener('pointermove', onScatterMove);
    document.removeEventListener('pointerleave', onScatterLeave);
    cancelAnimationFrame(scatterFrame);
    scatterFrame = 0;
    restoreText();
    chars = [];
  },
};

/* ---------- Orbit: layers at depth around one world point; drag orbits the camera ---------- */

// Depth per layer in px; positive comes toward the viewer. The sliders are not layers,
// so they stay flat and usable.
const depths: [string, number][] = [
  ['.name', 160],
  ['.lede', 90],
  ['.contacts', 30],
  ['.specimen-mark', -120],
  ['.about-section', -200],
  ['.colophon', -260],
];
// Real thickness: each layer gets flat copies stacked behind it, 1px apart.
const thickness: Record<string, number> = {
  '.name': 14,
  '.lede': 6,
  '.contacts': 6,
  '.specimen-mark': 18,
  '.about-section': 6,
  '.colophon': 4,
};
type Layer = { el: HTMLElement; z: number; x: number; y: number; slices: HTMLElement[] };
let layers: Layer[] = [];
let yaw = 0;
let pitch = 0;
let vel = { yaw: 0, pitch: 0 };
let dragging = false;
let last = { x: 0, y: 0 };
let spinFrame = 0;

// Untransformed page positions, so every layer can pivot about the same point.
const measure = () => {
  for (const l of layers) l.el.style.transform = '';
  for (const l of layers) {
    const r = l.el.getBoundingClientRect();
    l.x = r.left + scrollX;
    l.y = r.top + scrollY;
    for (const s of l.slices) {
      s.style.left = `${l.x}px`;
      s.style.top = `${l.y}px`;
      s.style.width = `${r.width}px`;
      s.style.height = `${r.height}px`;
    }
  }
};
const render = () => {
  const cx = scrollX + innerWidth / 2;
  const cy = scrollY + innerHeight / 2;
  document.body.style.perspectiveOrigin = `${cx}px ${cy}px`;
  const turn = `rotateX(${pitch.toFixed(2)}deg) rotateY(${yaw.toFixed(2)}deg)`;
  for (const l of layers) {
    const origin = `${(cx - l.x).toFixed(1)}px ${(cy - l.y).toFixed(1)}px`;
    l.el.style.transformOrigin = origin;
    l.el.style.transform = `${turn} translateZ(${l.z}px)`;
    l.slices.forEach((s, k) => {
      s.style.transformOrigin = origin;
      s.style.transform = `${turn} translateZ(${l.z - k - 1}px)`;
    });
  }
};
const onResize = () => {
  measure();
  render();
};
const coast = () => {
  if (dragging) return;
  vel.yaw *= 0.9;
  vel.pitch *= 0.9;
  yaw += vel.yaw;
  pitch = Math.max(-60, Math.min(60, pitch + vel.pitch));
  render();
  if (Math.abs(vel.yaw) + Math.abs(vel.pitch) > 0.02) spinFrame = requestAnimationFrame(coast);
};
const onOrbitDown = (e: PointerEvent) => {
  if ((e.target as Element).closest('input, a, .axis, .fx')) return;
  dragging = true;
  cancelAnimationFrame(spinFrame);
  last = { x: e.clientX, y: e.clientY };
  vel = { yaw: 0, pitch: 0 };
  root.classList.add('fx-orbit-dragging');
};
const onOrbitMove = (e: PointerEvent) => {
  if (!dragging) return;
  const dx = e.clientX - last.x;
  const dy = e.clientY - last.y;
  last = { x: e.clientX, y: e.clientY };
  yaw += dx * 0.25;
  pitch = Math.max(-60, Math.min(60, pitch - dy * 0.25));
  // Release speed in deg per frame, capped so a flick spins rather than blurs.
  const cap = (v: number) => Math.max(-1.5, Math.min(1.5, v));
  vel = { yaw: cap(dx * 0.25), pitch: cap(-dy * 0.25) };
  render();
};
const onOrbitUp = () => {
  if (!dragging) return;
  dragging = false;
  root.classList.remove('fx-orbit-dragging');
  if (!still) spinFrame = requestAnimationFrame(coast);
};
const onOrbitReset = (e: MouseEvent) => {
  if ((e.target as Element).closest('input, a, .axis, .fx')) return;
  cancelAnimationFrame(spinFrame);
  yaw = 0;
  pitch = 0;
  render();
};

const orbit: Effect = {
  enter() {
    yaw = 0;
    pitch = 0;
    layers = depths.flatMap(([sel, z]) =>
      [...document.querySelectorAll<HTMLElement>(sel)].map((el) => {
        const slices = Array.from({ length: thickness[sel] ?? 4 }, () => {
          const s = el.cloneNode(true) as HTMLElement;
          s.removeAttribute('id');
          s.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
          s.classList.remove('draw');
          s.classList.add('fx-slice');
          s.setAttribute('aria-hidden', 'true');
          s.setAttribute('inert', '');
          document.body.append(s);
          return s;
        });
        return { el, z, x: 0, y: 0, slices };
      }),
    );
    measure();
    render();
    addEventListener('pointerdown', onOrbitDown);
    addEventListener('pointermove', onOrbitMove);
    addEventListener('pointerup', onOrbitUp);
    addEventListener('pointercancel', onOrbitUp);
    addEventListener('dblclick', onOrbitReset);
    addEventListener('scroll', render, { passive: true });
    addEventListener('resize', onResize);
  },
  leave() {
    cancelAnimationFrame(spinFrame);
    dragging = false;
    removeEventListener('pointerdown', onOrbitDown);
    removeEventListener('pointermove', onOrbitMove);
    removeEventListener('pointerup', onOrbitUp);
    removeEventListener('pointercancel', onOrbitUp);
    removeEventListener('dblclick', onOrbitReset);
    removeEventListener('scroll', render);
    removeEventListener('resize', onResize);
    for (const l of layers) {
      l.el.style.transform = '';
      l.el.style.transformOrigin = '';
      for (const s of l.slices) s.remove();
    }
    layers = [];
    document.body.style.perspectiveOrigin = '';
    root.classList.remove('fx-orbit-dragging');
  },
};

const behaviors: Record<string, Effect> = { runes, scatter, orbit };

export function initFx() {
  const fx = document.getElementById('fx') as HTMLInputElement | null;
  if (!fx) return;
  const stops = (fx.dataset.stops ?? 'none').split(' ');
  let current = 'none';
  const apply = () => {
    const next = stops[Number(fx.value)] ?? 'none';
    if (next === current) return;
    behaviors[current]?.leave?.();
    root.classList.remove(`fx-${current}`);
    current = next;
    if (next !== 'none') root.classList.add(`fx-${next}`);
    behaviors[next]?.enter?.();
    fx.setAttribute('aria-valuetext', names[next] ?? next);
  };
  fx.addEventListener('input', apply);
  apply();
}
