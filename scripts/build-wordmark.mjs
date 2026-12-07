// Writes brand/ lockup SVGs with the name outlined, and the favicons in public/.
// Rerun after changing the mark, the name or the lockup spacing: `npm run wordmark`.
import { readFileSync, writeFileSync } from 'node:fs';
import opentype from 'opentype.js';
import sharp from 'sharp';

const NAME = 'Seth Williams';
const FOREST = '#2D4B39';
const INK = '#1C211E';
const PAPER = '#F2F2EE';
const S_PATHS = [
  'M354,454C318,459 270,482 248,517C226,552 296,576 321,597C346,618 316,670 203,705',
  'M363,421L345,500',
];
// Tight box of the mark at the drawn 33.33 stroke, in its source coordinates.
const MARK = { x: 186, y: 404, w: 194, h: 318 };

const fontFile = new URL('../node_modules/@fontsource/source-serif-4/files/source-serif-4-latin-500-normal.woff', import.meta.url);
const buf = readFileSync(fontFile);
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

// Same proportions as the site header: mark 2rem tall, name 1.25rem, gap 0.6rem.
const fontSize = 100;
const markH = fontSize * 1.6;
const gap = fontSize * 0.48;
const scale = markH / MARK.h;
const markW = MARK.w * scale;
const capH = (font.tables.os2.sCapHeight / font.unitsPerEm) * fontSize;
const baseline = markH / 2 + capH / 2;
const textX = markW + gap;
const textPath = font.getPath(NAME, textX, baseline, fontSize, { kerning: true });
const textBox = textPath.getBoundingBox();
const width = Math.ceil(textBox.x2);

const markGroup = (color, stroke = 33.33) =>
  `<g transform="scale(${scale.toFixed(5)}) translate(${-MARK.x} ${-MARK.y})" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${S_PATHS.map((d) => `<path d="${d}"/>`).join('')}</g>`;

const lockup = (markColor, textColor) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${Math.ceil(markH)}" width="${width}" height="${Math.ceil(markH)}" role="img" aria-label="${NAME}">${markGroup(markColor)}<path fill="${textColor}" d="${textPath.toPathData(2)}"/></svg>\n`;

writeFileSync('brand/wordmark.svg', lockup(FOREST, INK));
writeFileSync('brand/wordmark-paper.svg', lockup(PAPER, PAPER));
writeFileSync('brand/wordmark-ink.svg', lockup(INK, INK));

// Favicon: heavier stroke so the mark survives 16px; paper tile so it reads on dark tab bars.
const iconStroke = 52;
const pad = 70;
const side = MARK.h + pad * 2;
const cx = MARK.x + MARK.w / 2;
const cy = MARK.y + MARK.h / 2;
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${cx - side / 2} ${cy - side / 2} ${side} ${side}"><rect x="${cx - side / 2}" y="${cy - side / 2}" width="${side}" height="${side}" rx="${side * 0.22}" fill="${PAPER}"/><g fill="none" stroke="${FOREST}" stroke-width="${iconStroke}" stroke-linecap="round" stroke-linejoin="round">${S_PATHS.map((d) => `<path d="${d}"/>`).join('')}</g></svg>\n`;
writeFileSync('public/favicon.svg', favicon);

const png = (size) => sharp(Buffer.from(favicon)).resize(size, size).png().toBuffer();
writeFileSync('public/apple-touch-icon.png', await png(180));
writeFileSync('brand/s-mark-512.png', await png(512));

// ICO container holding one 32px PNG.
const p32 = await png(32);
const header = Buffer.alloc(22);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
header.writeUInt8(32, 6);
header.writeUInt8(32, 7);
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(p32.length, 14);
header.writeUInt32LE(22, 18);
writeFileSync('public/favicon.ico', Buffer.concat([header, p32]));

console.log(`wordmark ${width}x${Math.ceil(markH)}, favicons written`);
