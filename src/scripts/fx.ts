// The unlabeled effects slider. Each stop toggles `fx-<name>` on <html>; stops with behavior
// get enter/leave hooks. Effects never touch the sliders, so the visitor can always slide back.
import type { OrbitLayer, OrbitScene } from './orbit3d';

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

// Elder Futhark as line paths in a 12x20 box, baseline at y=20, so the stroke can follow the
// weight axis like the S does (see .fx-rune in fx.css).
const runePaths: Record<string, string> = {
  fehu: 'M3 1V19M3 8L10 2M3 13L10 7',
  uruz: 'M3 19V1L9 7V19',
  ansuz: 'M3 1V19M3 1L10 6M3 7L10 12',
  raido: 'M3 19V1L9 5L3 10L9 19',
  kaunan: 'M10 2L3 10L10 18',
  gebo: 'M2 1L10 19M10 1L2 19',
  wunjo: 'M3 19V1L9 5L3 9',
  hagalaz: 'M2 1V19M10 1V19M2 7L10 13',
  naudiz: 'M6 1V19M2 7L10 13',
  isa: 'M6 1V19',
  jera: 'M5 3L2 7L5 11M7 9L10 13L7 17',
  tiwaz: 'M6 1V19M1 7L6 1L11 7',
  berkanan: 'M3 1V19M3 1L9 5.5L3 10L9 14.5L3 19',
  ehwaz: 'M2 19V1L6 7L10 1V19',
  mannaz: 'M2 19V1L10 9M10 19V1L2 9',
  laguz: 'M3 19V1L9 7',
  dagaz: 'M1 1L11 19V1L1 19Z',
  othala: 'M6 1L10 6L2 19M6 1L2 6L10 19',
  perth: 'M3 1V19M3 2L9 6L11 3M3 18L9 14L11 17',
  algiz: 'M6 1V19M1 1L6 8L11 1',
  sowilo: 'M9 1L3 8L9 12L3 19',
  yr: 'M6 1V19M1 19L6 12L11 19',
};
const futhark: Record<string, string> = {
  a: 'ansuz', b: 'berkanan', c: 'kaunan', d: 'dagaz', e: 'ehwaz', f: 'fehu', g: 'gebo', h: 'hagalaz',
  i: 'isa', j: 'jera', k: 'kaunan', l: 'laguz', m: 'mannaz', n: 'naudiz', o: 'othala', p: 'perth',
  q: 'kaunan', r: 'raido', s: 'sowilo', t: 'tiwaz', u: 'uruz', v: 'fehu', w: 'wunjo', x: 'gebo', y: 'yr',
  z: 'algiz',
};
const runeList = Object.keys(runePaths);
const randomRune = () => runeList[(Math.random() * runeList.length) | 0];
const svgNS = 'http://www.w3.org/2000/svg';
const runeSvg = (name: string) => {
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 12 20');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svgNS, 'path');
  path.setAttribute('d', runePaths[name]);
  svg.append(path);
  return svg;
};
const setRune = (c: HTMLElement, name: string) => {
  if (c.dataset.r === name) return;
  c.dataset.r = name;
  c.querySelector('path')?.setAttribute('d', runePaths[name]);
};

// The Latin letters stay in place (transparent) and the rune is an overlay, so the
// layout never moves while text deciphers.
const runeChars = new Map<HTMLElement, HTMLElement[]>();
let runeTimer = 0;
const decodeTimers = new Map<HTMLElement, number>();

// Progress runs 0 (all runes) to 1 (all letters) and moves from wherever it is, so a
// reversal mid-way turns around instead of snapping to the other end.
const progress = new Map<HTMLElement, number>();
const decipher = (el: HTMLElement, reveal: boolean) => {
  cancelAnimationFrame(decodeTimers.get(el) ?? 0);
  const list = runeChars.get(el) ?? [];
  const duration = still ? 0 : Math.min(700, 220 + list.length * 4);
  const target = reveal ? 1 : 0;
  let last = performance.now();
  const frame = (now: number) => {
    const step = duration ? (now - last) / duration : 1;
    last = now;
    const from = progress.get(el) ?? 0;
    const p = target > from ? Math.min(target, from + step) : Math.max(target, from - step);
    progress.set(el, p);
    const shown = Math.round(p * list.length);
    list.forEach((c, i) => {
      const plain = c.firstChild?.textContent ?? '';
      if (i < shown) {
        c.classList.add('on');
      } else {
        c.classList.remove('on');
        setRune(c, i < shown + 3 && p !== target ? randomRune() : futhark[plain.toLowerCase()]);
      }
    });
    if (p !== target) decodeTimers.set(el, requestAnimationFrame(frame));
  };
  decodeTimers.set(el, requestAnimationFrame(frame));
};

// A mouse deciphers on hover. Touch and pen toggle on tap instead: a tap also fires
// enter and leave, which would decipher and immediately undo it.
const revealed = new Set<HTMLElement>();
let lastPointer = 'mouse';
const onRuneDown = (e: PointerEvent) => {
  lastPointer = e.pointerType;
};
const onRuneOver = (e: PointerEvent) => {
  if (e.pointerType === 'mouse') decipher(e.currentTarget as HTMLElement, true);
};
const onRuneOut = (e: PointerEvent) => {
  if (e.pointerType === 'mouse') decipher(e.currentTarget as HTMLElement, false);
};
const onRuneTap = (e: MouseEvent) => {
  if (lastPointer === 'mouse') return;
  const el = e.currentTarget as HTMLElement;
  const show = !revealed.has(el);
  if (show) revealed.add(el);
  else revealed.delete(el);
  decipher(el, show);
};

// Runes drift up off the mark like sparks off a reading desk.
const floatRune = () => {
  const mark = document.querySelector<SVGElement>('.specimen-mark');
  if (!mark) return;
  const box = mark.getBoundingClientRect();
  if (box.bottom < 0 || box.top > innerHeight) return;
  const glyph = document.createElement('span');
  glyph.className = 'fx-rune-float';
  glyph.append(runeSvg(randomRune()));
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
        const name = futhark[c.textContent!.toLowerCase()];
        c.dataset.r = name;
        // The letter gets its own box so it and the rune can share one grid cell and baseline.
        const l = document.createElement('span');
        l.className = 'fx-l';
        l.textContent = c.textContent;
        const r = document.createElement('span');
        r.className = 'fx-rune';
        r.append(runeSvg(name));
        c.replaceChildren(l, r);
      }
      runeChars.set(el, letters);
      el.addEventListener('pointerenter', onRuneOver);
      el.addEventListener('pointerleave', onRuneOut);
      el.addEventListener('click', onRuneTap);
    }
    addEventListener('pointerdown', onRuneDown, true);
    if (!still) runeTimer = window.setInterval(floatRune, 260);
  },
  leave() {
    clearInterval(runeTimer);
    for (const id of decodeTimers.values()) cancelAnimationFrame(id);
    decodeTimers.clear();
    for (const el of runeChars.keys()) {
      el.removeEventListener('pointerenter', onRuneOver);
      el.removeEventListener('pointerleave', onRuneOut);
      el.removeEventListener('click', onRuneTap);
    }
    removeEventListener('pointerdown', onRuneDown, true);
    runeChars.clear();
    progress.clear();
    revealed.clear();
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

// Depth per layer in px; positive comes toward the viewer. `depth` is how thick its solids are.
// The sliders are not layers, so they stay flat and usable.
const orbitLayers: OrbitLayer[] = [
  { sel: '.name', z: 160, depth: 28 },
  { sel: '.lede', z: 90, depth: 8 },
  { sel: '.contacts', z: 30, depth: 6 },
  { sel: '.specimen-mark', z: -120, depth: 48 },
  { sel: '.about-section', z: -200, depth: 6 },
  { sel: '.colophon', z: -260, depth: 4 },
];
let stage: OrbitScene | null = null;
let yaw = 0;
let pitch = 0;
let vel = { yaw: 0, pitch: 0 };
let dragging = false;
let spinFrame = 0;
let rebuildFrame = 0;

const render = () => stage?.render(yaw, pitch);
const rebuild = () => {
  cancelAnimationFrame(rebuildFrame);
  rebuildFrame = requestAnimationFrame(async () => {
    await stage?.rebuild();
    render();
  });
};
const reweight = () => {
  cancelAnimationFrame(rebuildFrame);
  rebuildFrame = requestAnimationFrame(async () => {
    await stage?.reweight();
    render();
  });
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
// Left drag orbits; right or middle drag pans. Pointer lock lets a drag run past the screen
// edge; where it's refused (touch, or Chrome's cooldown after Esc) capture still tracks it.
let drag: 'orbit' | 'pan' | null = null;
// A left press on a drawn link follows it on release, unless it moves far enough to be a drag.
let pressed: { a: HTMLAnchorElement; x: number; y: number } | null = null;
const onOrbitDown = (e: PointerEvent) => {
  if ((e.target as Element).closest('input, a, .axis, .fx')) return;
  if (e.button > 2) return;
  e.preventDefault();
  const a = e.button === 0 ? stage?.linkAt(e.clientX, e.clientY) : null;
  if (a) {
    pressed = { a, x: e.clientX, y: e.clientY };
    return;
  }
  startDrag(e);
};
const startDrag = (e: PointerEvent) => {
  drag = e.button === 0 || e.buttons & 1 ? 'orbit' : 'pan';
  stopReset();
  dragging = true;
  cancelAnimationFrame(spinFrame);
  vel = { yaw: 0, pitch: 0 };
  root.classList.add('fx-orbit-dragging');
  const target = e.target as Element;
  try {
    target.setPointerCapture(e.pointerId);
  } catch {
    /* pointer already gone */
  }
  if (e.pointerType === 'mouse') {
    try {
      Promise.resolve(document.documentElement.requestPointerLock()).catch(() => {});
    } catch {
      /* unsupported */
    }
  }
};
// Pressing right or middle during a left drag pauses the orbit and pans until it's released.
// Extra buttons on an active pointer arrive as moves with new `buttons`, not as pointerdowns.
const onOrbitMove = (e: PointerEvent) => {
  if (pressed) {
    if (Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 5) return;
    pressed = null;
    startDrag(e);
  }
  if (!dragging) {
    if (e.pointerType === 'mouse') root.classList.toggle('fx-orbit-link', !!stage?.linkAt(e.clientX, e.clientY));
    return;
  }
  if (e.buttons & 6) drag = 'pan';
  else if (e.buttons & 1) drag = 'orbit';
  const dx = e.movementX;
  const dy = e.movementY;
  if (drag === 'pan') {
    vel = { yaw: 0, pitch: 0 };
    stage?.panBy(dx, dy);
    render();
    return;
  }
  yaw += dx * 0.25;
  pitch = Math.max(-60, Math.min(60, pitch - dy * 0.25));
  // Release speed in deg per frame, capped so a flick spins rather than blurs.
  const cap = (v: number) => Math.max(-1.5, Math.min(1.5, v));
  vel = { yaw: cap(dx * 0.25), pitch: cap(-dy * 0.25) };
  render();
};
const onOrbitUp = (e: PointerEvent) => {
  if (pressed && e.type === 'pointerup') {
    const { a } = pressed;
    pressed = null;
    // Synthetic click on the real (hidden) anchor keeps modifier keys, target and rel.
    a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey }));
    return;
  }
  pressed = null;
  if (!dragging) return;
  dragging = false;
  root.classList.remove('fx-orbit-dragging');
  if (document.pointerLockElement) document.exitPointerLock();
  if (drag === 'orbit' && !still && (vel.yaw || vel.pitch)) spinFrame = requestAnimationFrame(coast);
  drag = null;
};
// Esc drops the lock without a pointerup.
const onLockChange = () => {
  if (!document.pointerLockElement) onOrbitUp(new PointerEvent('pointercancel'));
};
// Windows and Linux start autoscroll from the middle button's mousedown.
const onOrbitMouseDown = (e: MouseEvent) => {
  if (e.button === 1 && !(e.target as Element).closest('input, a, .axis, .fx')) e.preventDefault();
};
const onOrbitMenu = (e: MouseEvent) => {
  if (!(e.target as Element).closest('input, a, .axis, .fx')) e.preventDefault();
};
const onOrbitReset = (e: MouseEvent) => {
  if ((e.target as Element).closest('input, a, .axis, .fx')) return;
  cancelAnimationFrame(spinFrame);
  const scene = stage;
  if (!scene) return;
  const from = { yaw: ((((yaw + 180) % 360) + 360) % 360) - 180, pitch, pan: scene.pan.clone() };
  stopReset();
  stopReset = tween(500, (k) => {
    yaw = from.yaw * (1 - k);
    pitch = from.pitch * (1 - k);
    scene.pan.copy(from.pan).multiplyScalar(1 - k);
    render();
  });
};

// Entering lifts the flat page into depth; leaving settles the view back to front-on and
// flattens it, then hands back to the DOM.
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
let stopLift = () => {};
let stopReset = () => {};
let exiting: OrbitScene | null = null;
// Returns a cancel function. Each caller keeps its own, so a reset can stop without
// stopping the entry lift.
const tween = (ms: number, step: (k: number) => void, done?: () => void) => {
  if (still || ms <= 0) {
    step(1);
    done?.();
    return () => {};
  }
  let id = 0;
  const start = performance.now();
  const frame = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    step(easeInOut(t));
    if (t < 1) id = requestAnimationFrame(frame);
    else done?.();
  };
  id = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(id);
};
const finishExit = () => {
  exiting?.dispose();
  exiting = null;
  if (!stage) root.classList.remove('fx-orbit-ready');
};

const orbit: Effect = {
  async enter() {
    stopLift();
    finishExit();
    yaw = 0;
    pitch = 0;
    const { OrbitScene } = await import('./orbit3d');
    if (!root.classList.contains('fx-orbit')) return;
    const scene = new OrbitScene(orbitLayers);
    stage = scene;
    scene.lift = 0;
    await scene.rebuild();
    if (scene.disposed || stage !== scene) return;
    render();
    // Swap the page for the canvas only once the canvas can stand in for it.
    root.classList.add('fx-orbit-ready');
    stopLift = tween(800, (k) => {
      scene.lift = k;
      render();
    });
    addEventListener('pointerdown', onOrbitDown);
    addEventListener('pointermove', onOrbitMove);
    addEventListener('pointerup', onOrbitUp);
    addEventListener('pointercancel', onOrbitUp);
    addEventListener('dblclick', onOrbitReset);
    addEventListener('contextmenu', onOrbitMenu);
    addEventListener('mousedown', onOrbitMouseDown);
    document.addEventListener('pointerlockchange', onLockChange);
    addEventListener('scroll', render, { passive: true });
    addEventListener('resize', rebuild);
    document.getElementById('weight')?.addEventListener('input', reweight);
  },
  leave() {
    cancelAnimationFrame(spinFrame);
    cancelAnimationFrame(rebuildFrame);
    dragging = false;
    pressed = null;
    root.classList.remove('fx-orbit-link');
    removeEventListener('pointerdown', onOrbitDown);
    removeEventListener('pointermove', onOrbitMove);
    removeEventListener('pointerup', onOrbitUp);
    removeEventListener('pointercancel', onOrbitUp);
    removeEventListener('dblclick', onOrbitReset);
    removeEventListener('contextmenu', onOrbitMenu);
    removeEventListener('mousedown', onOrbitMouseDown);
    document.removeEventListener('pointerlockchange', onLockChange);
    if (document.pointerLockElement) document.exitPointerLock();
    drag = null;
    removeEventListener('resize', rebuild);
    document.getElementById('weight')?.removeEventListener('input', reweight);
    root.classList.remove('fx-orbit-dragging');
    const scene = stage;
    stage = null;
    if (!scene || !root.classList.contains('fx-orbit-ready')) {
      scene?.dispose();
      removeEventListener('scroll', render);
      root.classList.remove('fx-orbit-ready');
      return;
    }
    stopReset();
    exiting = scene;
    const from = { yaw, pitch, lift: scene.lift, pan: scene.pan.clone() };
    // Spins of many turns unwind by the short way.
    from.yaw = ((((from.yaw + 180) % 360) + 360) % 360) - 180;
    const draw = () => scene.render(yaw, pitch);
    removeEventListener('scroll', render);
    addEventListener('scroll', draw, { passive: true });
    stopLift();
    stopLift = tween(
      600,
      (k) => {
        yaw = from.yaw * (1 - k);
        pitch = from.pitch * (1 - k);
        scene.pan.copy(from.pan).multiplyScalar(1 - k);
        scene.lift = from.lift * (1 - k);
        draw();
      },
      () => {
        removeEventListener('scroll', draw);
        yaw = 0;
        pitch = 0;
        finishExit();
      },
    );
  },
};

const behaviors: Record<string, Effect> = { runes, scatter, orbit };

// Firefox refilters the pixel blocks on every frame of a color fade, so around pixel the old
// background fades out on its own layer instead and the colors underneath switch at once.
const switchUnderLayer = (swap: () => void) => {
  const from = getComputedStyle(root).backgroundColor;
  root.classList.add('fx-snap');
  swap();
  const to = getComputedStyle(root).backgroundColor;
  root.classList.remove('fx-snap');
  if (from === to) return;
  const layer = document.createElement('div');
  layer.className = 'fx-fade';
  layer.style.backgroundColor = from;
  document.body.append(layer);
  layer.animate({ opacity: [1, 0] }, { duration: 500, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }).finished.then(() =>
    layer.remove(),
  );
};

export function initFx() {
  const fx = document.getElementById('fx') as HTMLInputElement | null;
  if (!fx) return;
  const stops = (fx.dataset.stops ?? 'none').split(' ');
  let current = 'none';
  const apply = () => {
    const next = stops[Number(fx.value)] ?? 'none';
    if (next === current) return;
    behaviors[current]?.leave?.();
    const swap = () => {
      root.classList.remove(`fx-${current}`);
      if (next !== 'none') root.classList.add(`fx-${next}`);
    };
    if (!still && (current === 'pixel' || next === 'pixel')) switchUnderLayer(swap);
    else swap();
    current = next;
    behaviors[next]?.enter?.();
    fx.setAttribute('aria-valuetext', names[next] ?? next);
  };
  fx.addEventListener('input', apply);
  apply();
}
