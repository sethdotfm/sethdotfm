// The slider stops, in order. index.astro imports this file at build time, so it has no DOM access.
// 'none' has no behavior. The page script moves it to a random stop on each load. Every stop follows
// the system's light or dark scheme; 'invert' shows the other one, and fx.ts labels it for that scheme.
export const effects = [
  { key: 'none', label: 'Normal' },
  { key: 'pixel', label: 'Pixels' },
  { key: 'invert', label: 'Dark' },
  { key: 'mirror', label: 'Mirror' },
  { key: 'split', label: 'Split' },
  { key: 'runes', label: 'Runes' },
  { key: 'scatter', label: 'Scatter' },
  { key: 'orbit', label: 'Orbit' },
] as const;

export type EffectKey = (typeof effects)[number]['key'];
