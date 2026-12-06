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

/* ---------- Runes: text turns to Elder Futhark, hover deciphers it ---------- */

const futhark: Record<string, string> = {
  a: 'ᚨ', b: 'ᛒ', c: 'ᚲ', d: 'ᛞ', e: 'ᛖ', f: 'ᚠ', g: 'ᚷ', h: 'ᚺ', i: 'ᛁ', j: 'ᛃ', k: 'ᚲ', l: 'ᛚ', m: 'ᛗ',
  n: 'ᚾ', o: 'ᛟ', p: 'ᛈ', q: 'ᛩ', r: 'ᚱ', s: 'ᛋ', t: 'ᛏ', u: 'ᚢ', v: 'ᚡ', w: 'ᚹ', x: 'ᛪ', y: 'ᛦ', z: 'ᛉ',
};
const runeList = Object.values(futhark);
const toRunes = (text: string) => text.replace(/[a-z]/gi, (ch) => futhark[ch.toLowerCase()] ?? ch);

const runeState = new Map<Text, string>();
let runeTimer = 0;
const decodeTimers = new Map<HTMLElement, number>();

const textNodes = (el: HTMLElement) => {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
};

// Reveals the element left to right, flickering through runes ahead of the cursor.
const decipher = (el: HTMLElement, reveal: boolean) => {
  cancelAnimationFrame(decodeTimers.get(el) ?? 0);
  const nodes = textNodes(el).filter((n) => runeState.has(n));
  const total = nodes.reduce((sum, n) => sum + runeState.get(n)!.length, 0);
  const start = performance.now();
  const duration = still ? 0 : Math.min(700, 220 + total * 4);
  const frame = (now: number) => {
    const t = duration ? Math.min(1, (now - start) / duration) : 1;
    const shown = Math.round((reveal ? t : 1 - t) * total);
    let offset = 0;
    for (const n of nodes) {
      const plain = runeState.get(n)!;
      let out = '';
      for (let i = 0; i < plain.length; i++) {
        const at = offset + i;
        const ch = plain[i];
        if (at < shown) out += ch;
        else if (at < shown + 3 && /[a-z]/i.test(ch)) out += runeList[(Math.random() * runeList.length) | 0];
        else out += toRunes(ch);
      }
      n.data = out;
      offset += plain.length;
    }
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
  glyph.textContent = runeList[(Math.random() * runeList.length) | 0];
  glyph.style.left = `${box.left + Math.random() * box.width}px`;
  glyph.style.top = `${box.top + box.height * (0.3 + Math.random() * 0.6)}px`;
  glyph.style.setProperty('--dx', `${(Math.random() - 0.5) * 60}px`);
  document.body.append(glyph);
  glyph.addEventListener('animationend', () => glyph.remove());
};

const runes: Effect = {
  enter() {
    for (const el of textTargets()) {
      for (const n of textNodes(el)) {
        runeState.set(n, n.data);
        n.data = toRunes(n.data);
      }
      el.addEventListener('pointerenter', onRuneOver);
      el.addEventListener('pointerleave', onRuneOut);
    }
    if (!still) runeTimer = window.setInterval(floatRune, 260);
  },
  leave() {
    clearInterval(runeTimer);
    for (const id of decodeTimers.values()) cancelAnimationFrame(id);
    decodeTimers.clear();
    for (const [n, text] of runeState) n.data = text;
    runeState.clear();
    for (const el of textTargets()) {
      el.removeEventListener('pointerenter', onRuneOver);
      el.removeEventListener('pointerleave', onRuneOut);
    }
    document.querySelectorAll('.fx-rune-float').forEach((g) => g.remove());
  },
};

/* ---------- Scatter: letters flee the cursor, and wobble with scroll speed ---------- */

const scatterOriginals = new Map<HTMLElement, string>();
let chars: HTMLElement[] = [];
let pointer = { x: -1e4, y: -1e4 };
let scatterFrame = 0;
let lastScrollY = 0;
let scrollKick = 0;

// Words stay unbreakable spans so line wrapping and justification still work.
const splitChars = (el: HTMLElement) => {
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
        chars.push(c);
      }
      frag.append(word);
    }
    n.replaceWith(frag);
  }
};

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
    const wobble = Math.sin(i * 1.7) * scrollKick;
    const x = (dx / d) * push * 34;
    const y = (dy / d) * push * 34 + wobble;
    const rot = push * Math.sin(i) * 25 + wobble * 0.8;
    c.style.transform = push || wobble ? `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${rot.toFixed(1)}deg)` : '';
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
let settle = 0;
const onScatterScroll = () => {
  const v = scrollY - lastScrollY;
  lastScrollY = scrollY;
  scrollKick = Math.max(-18, Math.min(18, v * 0.6));
  queueScatter();
  clearTimeout(settle);
  settle = window.setTimeout(() => {
    scrollKick = 0;
    queueScatter();
  }, 90);
};

const scatter: Effect = {
  enter() {
    chars = [];
    for (const el of textTargets()) {
      scatterOriginals.set(el, el.innerHTML);
      splitChars(el);
    }
    lastScrollY = scrollY;
    addEventListener('pointermove', onScatterMove);
    document.addEventListener('pointerleave', onScatterLeave);
    if (!still) addEventListener('scroll', onScatterScroll, { passive: true });
  },
  leave() {
    removeEventListener('pointermove', onScatterMove);
    document.removeEventListener('pointerleave', onScatterLeave);
    removeEventListener('scroll', onScatterScroll);
    cancelAnimationFrame(scatterFrame);
    scatterFrame = 0;
    for (const [el, html] of scatterOriginals) el.innerHTML = html;
    scatterOriginals.clear();
    chars = [];
  },
};

/* ---------- Orbit: the page becomes layered planes; drag to orbit the camera ---------- */

// Depth per layer in px; positive comes toward the viewer.
const depths: [string, number][] = [
  ['.name', 160],
  ['.lede', 90],
  ['.contacts', 30],
  ['.specimen-mark', -120],
  ['.about-section', -220],
];
let yaw = 0;
let pitch = 0;
let vel = { yaw: 0, pitch: 0 };
let dragging = false;
let last = { x: 0, y: 0 };
let spinFrame = 0;
const main = () => document.querySelector<HTMLElement>('main')!;

const render = () => {
  const m = main();
  m.style.transformOrigin = `50% ${scrollY + innerHeight / 2 - m.offsetTop}px`;
  document.body.style.perspectiveOrigin = `50% ${scrollY + innerHeight / 2}px`;
  m.style.transform = `rotateX(${pitch.toFixed(2)}deg) rotateY(${yaw.toFixed(2)}deg)`;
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
  if ((e.target as Element).closest('input, a')) return;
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
  if ((e.target as Element).closest('input, a')) return;
  cancelAnimationFrame(spinFrame);
  yaw = 0;
  pitch = 0;
  render();
};

const orbit: Effect = {
  enter() {
    yaw = 0;
    pitch = 0;
    for (const [sel, z] of depths) {
      document.querySelectorAll<HTMLElement | SVGElement>(sel).forEach((el) => {
        (el as HTMLElement).style.setProperty('--z', `${z}px`);
      });
    }
    render();
    addEventListener('pointerdown', onOrbitDown);
    addEventListener('pointermove', onOrbitMove);
    addEventListener('pointerup', onOrbitUp);
    addEventListener('pointercancel', onOrbitUp);
    addEventListener('dblclick', onOrbitReset);
    addEventListener('scroll', render, { passive: true });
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
    const m = main();
    m.style.transform = '';
    m.style.transformOrigin = '';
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
