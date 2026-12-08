// Builds the site, serves dist/ on a loopback port and prints /cv to public/seth-williams-cv.pdf with
// headless Chrome. Set CHROME to use another binary.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const out = join(root, 'public', 'seth-williams-cv.pdf');
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const build = spawnSync('npx', ['astro', 'build'], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (path.endsWith('/')) path += 'index.html';
  else if (!extname(path)) path += '/index.html';
  try {
    const file = join(dist, path);
    if (!file.startsWith(dist)) throw new Error('outside dist');
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const { port } = server.address();

// The virtual-time budget gives the web fonts time to load before Chrome prints.
const code = await new Promise((ok) =>
  spawn(
    chrome,
    ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${out}`, '--virtual-time-budget=10000', `http://127.0.0.1:${port}/cv`],
    { stdio: 'inherit' },
  ).on('exit', ok),
);
server.close();
if (code !== 0) process.exit(code ?? 1);
console.log(`Wrote ${out}`);
