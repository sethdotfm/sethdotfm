// Plain ESM so scripts/build-wordmark.mjs can import it under node. The curves are Seth's drawing (AGENTS.md).
export const S_PATHS = [
  'M354,454C318,459 270,482 248,517C226,552 296,576 321,597C346,618 316,670 203,705',
  'M363,421L345,500',
];

// Boxes in the paths' source coordinates.
/** Fits the drawn 33.33 stroke. */
export const TIGHT_BOX = { x: 186, y: 404, w: 194, h: 318 };
/** Fits strokes up to 82; the slider's 800 gives about 66. */
export const SPECIMEN_BOX = { x: 158, y: 376, w: 250, h: 374 };
