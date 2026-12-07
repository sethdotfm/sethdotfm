import { readdir, readFile, writeFile, access } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, relative } from 'node:path';
import { parseFrontmatter } from '@astrojs/internal-helpers/frontmatter';
import { postGit } from './git.mjs';

// The same rule the build enforces in src/lib/markdown-plugins.mjs.
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HASH = /^[0-9a-f]{7,40}$/;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_BODY = 4 << 20;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const today = () => new Date().toISOString().slice(0, 10);
const titleFromId = (id) => id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) reject(new HttpError(413, 'Request too large'));
      else chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new HttpError(400, 'Body must be JSON'));
      }
    });
    req.on('error', reject);
  });
}

/** Only this machine may use the API: the socket must be loopback, the Host header local (against
    DNS rebinding), and writes must carry a header a cross-site form or fetch cannot send without a
    preflight this server never answers. */
function guard(req) {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  if (!LOOPBACK.has(req.socket.remoteAddress) || !LOCAL_HOSTS.has(host)) {
    throw new HttpError(403, 'The editor API answers on localhost only');
  }
  if (req.method !== 'GET' && req.headers['x-blog-editor'] !== '1') throw new HttpError(403, 'Missing editor header');
}

/** Vite plugin with the editor's file, render and git endpoints, under /editor/api/. Dev only:
    `configureServer` never runs in a build. */
export function editorApi(getConfig) {
  let renderer;
  return {
    name: 'blog-editor-api',
    configureServer(server) {
      const root = fileURLToPath(getConfig().root);
      const blogDir = join(root, 'src/content/blog');
      const git = postGit(root);
      const fileOf = (id) => {
        if (typeof id !== 'string' || !ID.test(id)) {
          throw new HttpError(400, 'Post names are lowercase kebab-case: letters, digits and single hyphens');
        }
        return join(blogDir, `${id}.md`);
      };
      const gitPath = (id) => relative(root, fileOf(id)).split('\\').join('/');
      const exists = (file) => access(file).then(() => true, () => false);

      // The renderer the content layer builds (astro/dist/content/content-layer.js), from the
      // resolved config: the satteri processor with the site's hast plugins, Shiki and heading ids.
      const getRenderer = async () => {
        const { markdown, image } = getConfig();
        renderer ??= await markdown.processor.createRenderer({
          image,
          syntaxHighlight: markdown.syntaxHighlight,
          shikiConfig: markdown.shikiConfig,
          gfm: markdown.gfm,
          smartypants: markdown.smartypants,
        });
        return renderer;
      };

      const listPosts = async () => {
        const files = (await readdir(blogDir)).filter((f) => f.endsWith('.md')).sort();
        return Promise.all(
          files.map(async (file) => {
            const id = file.slice(0, -3);
            let data = {};
            try {
              data = parseFrontmatter(await readFile(join(blogDir, file), 'utf8')).frontmatter ?? {};
            } catch {} // a broken file still lists, by name
            return { id, data };
          }),
        );
      };

      const render = async (id, source) => {
        const file = fileOf(id);
        const errors = [];
        let frontmatter = {};
        let content = source;
        try {
          ({ frontmatter, content } = parseFrontmatter(source));
          frontmatter ??= {};
        } catch (e) {
          errors.push(`Front matter: ${e.message.split('\n')[0]}`);
          content = source.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
        }

        // Validate against the collection's real schema, which also applies its defaults.
        const { collections } = await server.ssrLoadModule('/src/content.config.ts');
        const parsed = collections.blog.schema.safeParse(frontmatter);
        let data;
        if (parsed.success) data = parsed.data;
        else {
          for (const issue of parsed.error.issues) errors.push(`${issue.path.join('.') || 'front matter'}: ${issue.message}`);
          const date = new Date(frontmatter.date);
          data = {
            title: typeof frontmatter.title === 'string' ? frontmatter.title : 'Untitled',
            date: Number.isNaN(date.getTime()) ? new Date() : date,
            tags: Array.isArray(frontmatter.tags) ? frontmatter.tags.map(String) : [],
            summary: typeof frontmatter.summary === 'string' ? frontmatter.summary : undefined,
            draft: frontmatter.draft === true,
            unlisted: frontmatter.unlisted === true,
          };
        }

        let body = '';
        try {
          ({ code: body } = await (await getRenderer()).render(content, { frontmatter, fileURL: pathToFileURL(file) }));
        } catch (e) {
          errors.push(`Markdown: ${e.message}`);
        }
        // Astro swaps marked local images for processed ones at import time; point them at the source
        // file instead.
        body = body.replace(/__ASTRO_IMAGE_="([^"]*)"/g, (_, json) => {
          try {
            const { src, index: _i, inferSize: _s, ...rest } = JSON.parse(json.replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
            const url = /^[a-z]+:/i.test(src) ? src : `/@fs${join(blogDir, src)}`;
            return [`src="${url}"`, ...Object.entries(rest).map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`)].join(' ');
          } catch {
            return '';
          }
        });

        // The post's number, as BlogPage counts it: listed posts newest first, drafts included in dev.
        let number;
        if (!data.unlisted) {
          const others = (await listPosts()).filter((p) => p.id !== id && !p.data.unlisted);
          const listed = [...others.map((p) => ({ id: p.id, date: new Date(p.data.date) })), { id, date: data.date }].sort(
            (a, b) => b.date - a.date,
          );
          number = listed.length - listed.findIndex((p) => p.id === id);
        }

        const { readingMinutes } = await server.ssrLoadModule('/src/lib/blog.ts');
        const { experimental_AstroContainer } = await server.ssrLoadModule('astro/container');
        const { default: PostArticle } = await server.ssrLoadModule('/src/components/PostArticle.astro');
        const container = await experimental_AstroContainer.create();
        const minutes = readingMinutes(content);
        const html = await container.renderToString(PostArticle, {
          props: { id, title: data.title, summary: data.summary, date: data.date, tags: data.tags, minutes, number, class: 'is-shown' },
          slots: { default: body },
        });
        return { html, errors, minutes, draft: data.draft, unlisted: data.unlisted, body: content };
      };

      const routes = {
        'GET /posts': async () => {
          const [posts, status] = await Promise.all([listPosts(), git.status('src/content/blog')]);
          return posts.map(({ id, data }) => ({
            id,
            title: typeof data.title === 'string' ? data.title : id,
            date: data.date ? new Date(data.date).toISOString().slice(0, 10) : '',
            draft: data.draft === true,
            unlisted: data.unlisted === true,
            status: status[gitPath(id)] ?? 'clean',
          }));
        },
        'GET /post': async (q) => ({ id: q.get('id'), source: await readFile(fileOf(q.get('id')), 'utf8') }),
        'PUT /post': async (q, body) => {
          if (typeof body.source !== 'string') throw new HttpError(400, 'No source');
          const file = fileOf(q.get('id'));
          if (!(await exists(file))) throw new HttpError(404, 'No such post; create it first');
          await writeFile(file, body.source);
          return { saved: true };
        },
        'POST /post': async (_q, body) => {
          const file = fileOf(body.id);
          if (await exists(file)) throw new HttpError(409, `${body.id}.md already exists`);
          const source = `---\ntitle: ${JSON.stringify(titleFromId(body.id))}\ndate: ${today()}\ntags: []\ndraft: true\n---\n\n`;
          await writeFile(file, source, { flag: 'wx' });
          return { id: body.id, source };
        },
        'POST /render': async (_q, body) => {
          if (typeof body.source !== 'string') throw new HttpError(400, 'No source');
          return render(body.id, body.source);
        },
        'GET /git/diff': async (q) => ({ diff: await git.diff(gitPath(q.get('id'))) }),
        'GET /git/log': async (q) => ({ log: await git.log(gitPath(q.get('id'))) }),
        'GET /git/show': async (q) => {
          const hash = q.get('hash');
          if (!HASH.test(hash ?? '')) throw new HttpError(400, 'Bad commit');
          const path = gitPath(q.get('id'));
          const [source, diff] = await Promise.all([git.show(hash, path), git.commitDiff(hash, path)]);
          return { source, diff };
        },
        'POST /git/commit': async (_q, body) => {
          const message = typeof body.message === 'string' ? body.message.trim() : '';
          if (!message) throw new HttpError(400, 'A commit needs a message');
          const path = gitPath(body.id);
          if (!(await exists(fileOf(body.id)))) throw new HttpError(404, 'No such post');
          return { commit: await git.commit(path, message) };
        },
      };

      server.middlewares.use('/editor/api', async (req, res) => {
        const send = (status, data) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(data));
        };
        try {
          guard(req);
          const url = new URL(req.url, 'http://localhost');
          const handler = routes[`${req.method} ${url.pathname}`];
          if (!handler) throw new HttpError(404, 'Unknown editor endpoint');
          const body = req.method === 'GET' ? {} : await readBody(req);
          send(200, await handler(url.searchParams, body));
        } catch (e) {
          send(e.status ?? 500, { error: e.message });
        }
      });
    },
  };
}
