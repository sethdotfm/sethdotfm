// Orbit's 3D text needs the page's variable fonts as plain TTF: opentype.js can't read WOFF2.
// Rerun after bumping either @fontsource-variable package.
import { readFile, writeFile } from 'node:fs/promises';
import { decompress } from 'wawoff2';

const fonts = {
  'source-serif-4.ttf': 'node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2',
  'hanken-grotesk.ttf': 'node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2',
};
for (const [out, src] of Object.entries(fonts)) {
  const ttf = await decompress(await readFile(src));
  await writeFile(`src/assets/orbit/${out}`, ttf);
  console.log(out, ttf.length);
}
