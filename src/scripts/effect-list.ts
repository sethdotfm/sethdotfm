// Slider stops in order. No DOM access: index.astro imports this at build time.
// 'none' has no behavior; the page script moves it to a random stop on each load.
export const effects = [
  { key: 'none', label: 'Normal' },
  { key: 'pixel', label: 'Pixels' },
  { key: 'dark', label: 'Dark' },
  { key: 'mirror', label: 'Mirror' },
  { key: 'split', label: 'Split' },
  { key: 'runes', label: 'Runes' },
  { key: 'scatter', label: 'Scatter' },
  { key: 'orbit', label: 'Orbit' },
] as const;

export type EffectKey = (typeof effects)[number]['key'];
