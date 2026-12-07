// Plain ESM, so that scripts/build-wordmark.mjs can import it in Node. Do not change the curves (AGENTS.md).
export const S_PATHS = [
  'M354,454C318,459 270,482 248,517C226,552 296,576 321,597C346,618 316,670 203,705',
  'M363,421L345,500',
];

// Boxes in the source coordinates of the paths.
/** Contains the drawn stroke, 33.33. */
export const TIGHT_BOX = { x: 186, y: 404, w: 194, h: 318 };
/** Contains strokes up to 82. The slider maximum, 800, gives approximately 66. */
export const SPECIMEN_BOX = { x: 158, y: 376, w: 250, h: 374 };
