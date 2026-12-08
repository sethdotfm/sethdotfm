// Effects do not change the sliders, so the visitor can always move back.
// orbit.ts loads three.js with a dynamic import, so only the orbit stop loads it.
import type { Effect } from './effect';
import { effects, type EffectKey } from './effect-list';
import { EASE_OUT, still } from './motion';
import { orbit } from './orbit';
import { pixel } from './pixel';
import { runes } from './runes';
import { scatter } from './scatter';

const root = document.documentElement;
const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

const behaviors: Partial<Record<EffectKey, Effect>> = {
  pixel,
  runes,
  scatter,
  orbit,
};

// pixel.ts samples the colors once, so they must be final when it draws. Near the pixel stop, the
// old background fades out on a separate layer, and the colors below it change immediately.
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
  layer.animate({ opacity: [1, 0] }, { duration: 500, easing: EASE_OUT }).finished.then(() => layer.remove());
};

export function initFx() {
  const fx = document.getElementById('fx') as HTMLInputElement | null;
  if (!fx) return;
  // The inline script in the page sets the order of the stops, because 'none' moves on each load.
  const stops = (fx.dataset.stops ?? 'none').split(' ') as EffectKey[];
  let current: EffectKey = 'none';
  let active: AbortController | null = null;
  const apply = () => {
    const next = stops[Number(fx.value)] ?? 'none';
    if (next === current) return;
    active?.abort();
    behaviors[current]?.leave?.();
    const swap = () => {
      root.classList.remove(`fx-${current}`);
      if (next !== 'none') root.classList.add(`fx-${next}`);
      if (themeColor) themeColor.content = (next === 'dark' ? themeColor.dataset.dark : themeColor.dataset.light) ?? themeColor.content;
    };
    if (!still && (behaviors[current]?.snapColors || behaviors[next]?.snapColors)) switchUnderLayer(swap);
    else swap();
    current = next;
    active = new AbortController();
    behaviors[next]?.enter?.(active.signal);
    fx.setAttribute('aria-valuetext', effects.find((e) => e.key === next)?.label ?? next);
  };
  fx.addEventListener('input', apply);
  apply();
}
