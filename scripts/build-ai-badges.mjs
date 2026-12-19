// Writes the "written by hand / with AI / by AI" badges to brand/ai-badge/ and public/badges/. AGENTS.md says when to rerun.
// Rules behind the look are in DESIGN.md, AI badges.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import opentype from 'opentype.js';
import { S_PATHS } from '../src/brand/mark.mjs';

// sRGB hex; HAND and MACHINE are forest and ink from global.css, LABEL is badge-only.
const C = { label: '#3A3F3B', hand: '#264D35', machine: '#1B1F1C', text: '#F0F2EF', grid: 'rgba(240,242,239,0.2)' };
const BOX = [176, 394, 214, 338]; // the S plus a stroke of 40

// Static weights, as the wordmark uses: opentype.js interpolates some of the variable font's
// points to NaN (the D at 700).
const load = (w) => {
  const buf = readFileSync(new URL(`../node_modules/@fontsource/hanken-grotesk/files/hanken-grotesk-latin-${w}-normal.woff`, import.meta.url));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};
const FONTS = { 600: load(600), 700: load(700) };

// Glyph by glyph: Hanken's ccmp lookups trip opentype.js's shaper, and the badge text needs none.
function text(s, x, y, size, weight, track) {
  const font = FONTS[weight];
  const k = size / font.unitsPerEm;
  let d = '', pen = x, prev = null;
  for (const ch of s) {
    const g = font.charToGlyph(ch);
    if (prev) pen += font.getKerningValue(prev, g) * k;
    d += g.getPath(pen, y, size).toPathData(2);
    pen += g.advanceWidth * k + track;
    prev = g;
  }
  if (d.includes('NaN')) throw new Error(`bad outline in "${s}"`);
  return { d, w: pen - x - track };
}

// Hand-set from the path sampled at these heights. One cell is one pixel at 1x, so it stays sharp;
// sampled at render time it smeared to grey.
const S_BITMAPS = {
  12: ['......#.', '.....##.', '...####.', '..##.##.', '.##.....', '.##.....', '..###...', '....##..', '....##..', '...##...', '.###....', '###.....'],
  17: ['.........#.', '........##.', '......####.', '.....#####.', '...###..##.', '...##...#..', '..##.......', '..###......', '...###.....', '....####...', '......##...', '.......##..', '......##...', '.....###...', '...###.....', '#####......', '###........'],
};
function bitmap(rows, x, y) {
  let r = '';
  rows.forEach((row, j) => {
    for (let k = 0; k < row.length; ) {
      if (row[k] !== '#') { k++; continue; }
      let e = k;
      while (row[e] === '#') e++;
      r += `M${x + k} ${y + j}h${e - k}v1h${k - e}z`;
      k = e;
    }
  });
  return `<path d="${r}" fill="${C.text}" shape-rendering="crispEdges"/>`;
}
function logo(state, x, y, h) {
  const rows = S_BITMAPS[h], w = rows[0].length;
  if (state === 2) return { w, svg: bitmap(rows, x, y) };
  const s = h / BOX[3], ox = x + (w - BOX[2] * s) / 2;
  return { w, svg: `<g transform="translate(${ox.toFixed(3)} ${y}) scale(${s.toFixed(5)}) translate(${-BOX[0]} ${-BOX[1]})" fill="none" stroke="${C.text}" stroke-width="40" stroke-linecap="round" stroke-linejoin="round">${S_PATHS.map((d) => `<path d="${d}"/>`).join('')}</g>` };
}

const STYLES = {
  flat: { h: 20, size: 11, weight: 600, caps: false, track: 0, pad: 7, cell: 4, logoH: 12 },
  large: { h: 28, size: 10, weight: 700, caps: true, track: 1, pad: 11, cell: 7, logoH: 17 },
};
const VALUES = ['by hand', 'with AI', 'by AI'];

// state: 0 by hand, 1 with AI, 2 by AI. The grid covers the machine's share of the badge.
function badge(state, st, id) {
  const { h, size, weight, caps, track, pad, cell, logoH } = st;
  const up = (s) => (caps ? s.toUpperCase() : s);
  const base = h / 2 + size * 0.36;
  const ly = Math.round((h - logoH) / 2);
  const lg = logo(state, pad, ly, logoH);
  const lx = pad + lg.w + 5;
  const label = text(up('written'), lx, base, size, weight, track);
  const lw = Math.round(lx + label.w + pad);
  const value = text(up(VALUES[state]), lw + pad, base, size, weight, track);
  const vw = Math.round(value.w + pad * 2);
  const w = lw + vw;
  const fill = state === 2 ? C.machine : C.hand;
  const gx = state === 2 ? 0 : lw;
  const grid = state === 0 ? '' :
    `<defs><pattern id="${id}" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse" x="${gx % cell}" y="${(h % cell) / 2}"><path d="M${cell - 0.5} 0V${cell}M0 ${cell - 0.5}H${cell}" stroke="${C.grid}" fill="none" shape-rendering="crispEdges"/></pattern></defs><rect x="${gx}" width="${w - gx}" height="${h}" fill="url(#${id})"/>`;
  // Halo: a 2px outline of the section's own fill under each glyph, so no grid line touches a
  // letter and the text meets AAA (7:1) against every pixel next to it. DESIGN.md has the numbers.
  const halo = (f, on) => (on ? ` stroke="${f}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"` : '');
  const plate = state === 2 ? `<rect x="${pad - 1}" y="${ly - 1}" width="${lg.w + 2}" height="${logoH + 2}" fill="${C.label}"/>` : '';
  const aria = `Written ${VALUES[state]}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${aria}"><title>${aria}</title>` +
    `<rect width="${lw}" height="${h}" fill="${C.label}"/><rect x="${lw}" width="${vw}" height="${h}" fill="${fill}"/>${grid}${plate}${lg.svg}` +
    `<path d="${label.d}" fill="${C.text}"${halo(C.label, state === 2)}/>` +
    `<path d="${value.d}" fill="${C.text}"${halo(fill, state > 0)}/></svg>\n`;
}

// public/badges/ is the stable seth.fm/badges/ URL that READMEs and PRs elsewhere link to.
const DIRS = ['brand/ai-badge', 'public/badges'];
for (const dir of DIRS) mkdirSync(dir, { recursive: true });
const slug = ['by-hand', 'with-ai', 'by-ai'];
for (const [name, st] of Object.entries(STYLES)) {
  for (const state of [0, 1, 2]) {
    const base = `written-${slug[state]}${name === 'flat' ? '' : '-large'}.svg`;
    // Ids differ per file so several badges can sit inline on one page.
    const svg = badge(state, st, `ai-grid-${slug[state]}-${name}`);
    for (const dir of DIRS) {
      writeFileSync(`${dir}/${base}`, svg);
      console.log(`${dir}/${base}`);
    }
  }
}
