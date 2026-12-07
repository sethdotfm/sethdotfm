// Runes: Elder Futhark drawn over the letters; hover deciphers.
import type { Effect } from './effect';
import { still } from './motion';
import { restoreText, splitChars, textTargets } from './split-text';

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

export const runes: Effect = {
  enter(signal) {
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
      el.addEventListener('pointerenter', onRuneOver, { signal });
      el.addEventListener('pointerleave', onRuneOut, { signal });
      el.addEventListener('click', onRuneTap, { signal });
    }
    addEventListener('pointerdown', onRuneDown, { capture: true, signal });
    if (!still) runeTimer = window.setInterval(floatRune, 260);
  },
  leave() {
    clearInterval(runeTimer);
    for (const id of decodeTimers.values()) cancelAnimationFrame(id);
    decodeTimers.clear();
    runeChars.clear();
    progress.clear();
    revealed.clear();
    restoreText();
    document.querySelectorAll('.fx-rune-float').forEach((g) => g.remove());
  },
};

