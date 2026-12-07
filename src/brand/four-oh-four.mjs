// An imitation of Seth's hand, in the S mark's units: about 300 tall, so the same --stroke gives the same weight.
// Placeholder until Seth draws his own; replace the paths freely, unlike S_PATHS.
export const FOUR_OH_FOUR_PATHS = [
  // 4: the diagonal and crossbar in one stroke, then the stem.
  'M126,10C104,64 60,140 18,200C78,196 138,190 190,178',
  'M168,74C160,150 146,230 132,304',
  // 0: one loop that overshoots its start.
  'M352,12C298,2 250,86 242,170C236,250 268,306 312,302C364,298 394,214 398,134C402,58 374,6 326,18',
  // 4
  'M570,8C550,66 506,142 464,202C522,200 584,192 636,182',
  'M612,70C606,150 594,232 580,306',
];

/** Holds strokes up to 82 (the slider's maximum is about 66), like SPECIMEN_BOX. */
export const FOUR_OH_FOUR_BOX = { x: -32, y: -40, w: 718, h: 396 };
