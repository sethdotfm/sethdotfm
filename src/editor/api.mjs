import { AsyncLocalStorage } from 'node:async_hooks';
import { readdir, readFile, writeFile, access, copyFile, rm, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, relative } from 'node:path';
import { parseFrontmatter } from '@astrojs/internal-helpers/frontmatter';
import { isSatteriProcessor, satteri } from '@astrojs/markdown-satteri';
import { postGit } from './git.mjs';

// The same rule the build enforces in src/lib/markdown-plugins.mjs.
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HASH = /^[0-9a-f]{7,40}$/;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_BODY = 4 << 20;
const MAX_RECORDING = 1 << 30;
// What the editor edits: each request's `kind` picks a collection's folder (blog by default).
const KINDS = { blog: 'src/content/blog', credits: 'src/content/credits' };
const AUDIO_EXT = /^\.(m4a|mp3|wav|aiff?|flac|ogg|opus|webm|mp4|caf|aac)$/i;

// Blocks the editor maps between source and preview: scroll anchors, editable text, review marks.
const MAPPED = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'blockquote', 'table', 'tr', 'th', 'td', 'hr', 'ul', 'ol']);

/** Editor only, never in the site's config: marks each block with `data-src="start-end"`, its
    offsets in the Markdown body. Raw HTML blocks get it on their first tag. */
const sourceMap = {
  name: 'editor-source-map',
  options: { position: true },
  after(root, ctx) {
    const walk = (node, parent) => {
      const pos = node.position;
      const range = pos && `${pos.start.offset}-${pos.end.offset}`;
      if (range && node.type === 'element' && MAPPED.has(node.tagName)) ctx.setProperty(node, 'dataSrc', range);
      else if (range && node.type === 'raw' && parent === root) {
        const value = node.value.replace(/^(\s*<[a-z][a-z0-9-]*)/i, `$1 data-src="${range}"`);
        if (value !== node.value) ctx.setField(node, 'value', value);
      }
      for (const child of node.children ?? []) walk(child, node);
    };
    walk(root, null);
  },
};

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
      const git = postGit(root);
      // The request's kind, set around each route call by the middleware below.
      const scope = new AsyncLocalStorage();
      const kind = () => scope.getStore() ?? 'blog';
      const dir = () => join(root, KINDS[kind()]);
      const fileOf = (id) => {
        if (typeof id !== 'string' || !ID.test(id)) {
          throw new HttpError(400, 'File names are lowercase kebab-case: letters, digits and single hyphens');
        }
        return join(dir(), `${id}.md`);
      };
      const gitPath = (id) => relative(root, fileOf(id)).split('\\').join('/');
      const exists = (file) => access(file).then(() => true, () => false);
      // Only posts have recordings.
      const audioPaths = (id) => (kind() === 'blog' ? [`public/audio/${id}.mp3`, `public/audio/${id}.words.json`] : []);
      /** A credit's own pictures and loops, which commit with it: files named `<id>.*` or `<id>-*` next
          to the entry and in public/credits. */
      const assetPaths = async (id) => {
        if (kind() !== 'credits') return [];
        const own = (name, owner) => name.startsWith(`${owner}.`) || name.startsWith(`${owner}-`);
        // A credit whose id extends this one ("xbox-studio-tour" for "xbox-studio") owns its own files.
        const entries = await readdir(join(root, KINDS.credits)).catch(() => []);
        const longer = entries.filter((n) => n.endsWith('.md')).map((n) => n.slice(0, -3)).filter((o) => o.startsWith(`${id}-`));
        const out = [];
        for (const rel of [KINDS.credits, 'public/credits']) {
          const names = rel === KINDS.credits ? entries : await readdir(join(root, rel)).catch(() => []);
          for (const n of names) if (!n.endsWith('.md') && own(n, id) && !longer.some((o) => own(n, o))) out.push(`${rel}/${n}`);
        }
        return out;
      };

      /** A post's recording at a revision, or in the working tree when rev is null: the MP3's size
          and what its timings say, for the diff and history to compare. Null where there's none. */
      const recordingAt = async (id, rev) => {
        const [mp3, words] = audioPaths(id);
        const [bytes, json] = rev
          ? await Promise.all([git.size(rev, mp3), git.text(rev, words)])
          : await Promise.all([stat(join(root, mp3)).then((s) => s.size, () => null), readFile(join(root, words), 'utf8').catch(() => null)]);
        if (bytes === null && json === null) return null;
        let timings = null;
        try {
          const doc = JSON.parse(json);
          timings = { words: doc.words.length, source: doc.source, duration: doc.duration };
        } catch {
          // No timings file, or one the player would reject too; the diff just shows none.
        }
        return { bytes, timings };
      };
      const parts = (id, files) => {
        const [mp3, words] = audioPaths(id);
        return { text: files.includes(gitPath(id)), recording: files.includes(mp3), timings: files.includes(words) };
      };

      // The renderer the content layer builds (astro/dist/content/content-layer.js), from the
      // resolved config: the satteri processor with the site's hast plugins, Shiki and heading ids.
      // The editor's copy adds sourceMap after the site's own plugins; nothing else changes, and the
      // site's processor is left alone.
      const getRenderer = async () => {
        const { markdown, image } = getConfig();
        const { processor } = markdown;
        const mapped = isSatteriProcessor(processor)
          ? satteri({ ...processor.options, hastPlugins: [...processor.options.hastPlugins, sourceMap] })
          : processor;
        renderer ??= await mapped.createRenderer({
          image,
          syntaxHighlight: markdown.syntaxHighlight,
          shikiConfig: markdown.shikiConfig,
          gfm: markdown.gfm,
          smartypants: markdown.smartypants,
        });
        return renderer;
      };

      const listPosts = async () => {
        const files = (await readdir(dir())).filter((f) => f.endsWith('.md')).sort();
        return Promise.all(
          files.map(async (file) => {
            const id = file.slice(0, -3);
            let data = {};
            try {
              data = parseFrontmatter(await readFile(join(dir(), file), 'utf8')).frontmatter ?? {};
            } catch {} // a broken file still lists, by name
            return { id, data };
          }),
        );
      };

      /** The Markdown body as HTML, with source offsets counted in the whole file and local images
          pointed at their files. */
      const renderBody = async (file, content, source, frontmatter, errors) => {
        let body = '';
        try {
          ({ code: body } = await (await getRenderer()).render(content, { frontmatter, fileURL: pathToFileURL(file) }));
        } catch (e) {
          errors.push(`Markdown: ${e.message}`);
        }
        // sourceMap's offsets count from the body; make them offsets in the whole source.
        const bodyOffset = source.endsWith(content) ? source.length - content.length : Math.max(0, source.indexOf(content));
        body = body.replace(/data-src="(\d+)-(\d+)"/g, (_, a, b) => `data-src="${Number(a) + bodyOffset}-${Number(b) + bodyOffset}"`);
        // Astro swaps marked local images for processed ones at import time; point them at the source
        // file instead.
        body = body.replace(/__ASTRO_IMAGE_="([^"]*)"/g, (_, json) => {
          try {
            const { src, index: _i, inferSize: _s, ...rest } = JSON.parse(json.replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
            const url = /^[a-z]+:/i.test(src) ? src : `/@fs${join(dir(), src)}`;
            return [`src="${url}"`, ...Object.entries(rest).map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`)].join(' ');
          } catch {
            return '';
          }
        });
        return { body, bodyOffset };
      };

      /** A credit as /credits draws it, through CreditEntry with the body rendered here. */
      const renderCredit = async (id, file, content, source, frontmatter, errors) => {
        const { collections } = await server.ssrLoadModule('/src/content.config.ts');
        const { z } = await server.ssrLoadModule('astro/zod');
        // image() resolves files through the content layer; here a path is enough.
        const schema = collections.credits.schema({ image: () => z.string() });
        const parsed = schema.safeParse(frontmatter);
        let data;
        if (parsed.success) data = parsed.data;
        else {
          for (const issue of parsed.error.issues) errors.push(`${issue.path.join('.') || 'front matter'}: ${issue.message}`);
          const date = new Date(frontmatter.date);
          data = {
            ...frontmatter,
            title: typeof frontmatter.title === 'string' ? frontmatter.title : 'Untitled',
            role: typeof frontmatter.role === 'string' ? frontmatter.role : '',
            date: Number.isNaN(date.getTime()) ? new Date() : date,
            image: undefined,
            video: undefined,
            youtube: undefined,
            quote: undefined,
            links: [],
            pinned: frontmatter.pinned === true,
            ongoing: frontmatter.ongoing === true,
            draft: frontmatter.draft === true,
          };
        }
        if (typeof data.image?.src === 'string' && !/^[a-z]+:/i.test(data.image.src)) {
          data.image = { ...data.image, src: `/@fs${join(dir(), data.image.src)}` };
        }
        const { body, bodyOffset } = await renderBody(file, content, source, frontmatter, errors);
        // The byline links venue and under to other credits by id.
        const others = new Map((await listPosts()).map((p) => [p.id, { id: p.id, data: { title: p.data.title ?? p.id } }]));
        const link = (ref) => (typeof ref === 'string' ? others.get(ref) : undefined);
        const { experimental_AstroContainer } = await server.ssrLoadModule('astro/container');
        const { default: CreditEntry } = await server.ssrLoadModule('/src/components/CreditEntry.astro');
        const container = await experimental_AstroContainer.create();
        const html = await container.renderToString(CreditEntry, {
          props: { c: { id, data }, venue: link(data.venue), under: link(data.under), page: data.ongoing, body },
        });
        const words = content.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
        return { html, errors, minutes: Math.max(1, Math.round(words / 230)), draft: data.draft, unlisted: false, audio: null, bodyOffset };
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

        if (kind() === 'credits') return renderCredit(id, file, content, source, frontmatter, errors);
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

        const { body, bodyOffset } = await renderBody(file, content, source, frontmatter, errors);

        // The post's number, as BlogPage counts it: listed posts newest first, drafts included in dev.
        let number;
        if (!data.unlisted) {
          const others = (await listPosts()).filter((p) => p.id !== id && !p.data.unlisted);
          const listed = [...others.map((p) => ({ id: p.id, date: new Date(p.data.date) })), { id, date: data.date }].sort(
            (a, b) => b.date - a.date,
          );
          number = listed.length - listed.findIndex((p) => p.id === id);
        }

        const { readingMinutes, recording } = await server.ssrLoadModule('/src/lib/blog.ts');
        let audio;
        try {
          audio = recording({ id, data });
        } catch (e) {
          errors.push(`Recording: ${e.message}`);
        }
        const { experimental_AstroContainer } = await server.ssrLoadModule('astro/container');
        const { default: PostArticle } = await server.ssrLoadModule('/src/components/PostArticle.astro');
        const container = await experimental_AstroContainer.create();
        const minutes = readingMinutes(content);
        const html = await container.renderToString(PostArticle, {
          props: { id, title: data.title, summary: data.summary, date: data.date, tags: data.tags, minutes, number, audio, class: 'is-shown' },
          slots: { default: body },
        });
        return { html, errors, minutes, draft: data.draft, unlisted: data.unlisted, audio: audio ?? null, bodyOffset };
      };

      // Recording alignment, one job per post: scripts/align.py transcodes into public/audio and
      // writes the word timings. Progress comes from its stderr ("12.3s / 60.0s").
      const jobs = new Map();
      const startAlign = (id, input) => {
        const job = { state: 'running', progress: 0, log: '', error: '' };
        jobs.set(id, job);
        const child = spawn('python3', ['scripts/align.py', id, input], { cwd: root });
        const take = (chunk) => {
          const text = chunk.toString();
          job.log = (job.log + text).slice(-4000);
          const m = [...text.matchAll(/([\d.]+)s \/ ([\d.]+)s/g)].pop();
          if (m && Number(m[2]) > 0) job.progress = Math.min(1, Number(m[1]) / Number(m[2]));
        };
        child.stdout.on('data', take);
        child.stderr.on('data', take);
        const finish = (error) => {
          if (job.state !== 'running') return;
          job.state = error ? 'error' : 'done';
          job.error = error ?? '';
          if (!error) job.progress = 1;
          void rm(input, { force: true });
        };
        child.on('error', (e) => finish(`Could not run python3: ${e.message}`));
        // align.py's own errors are one line (setup hints included), and an uncaught one ends its
        // traceback with one; that line is the message, not the frames above it.
        child.on('close', (code) => finish(code === 0 ? undefined : job.log.trim().split(/[\r\n]+/).pop() || `align.py exited with ${code}`));
        return job;
      };
      const busy = (id) => jobs.get(id)?.state === 'running';

      const routes = {
        'GET /posts': async () => {
          const [posts, status, audioStatus] = await Promise.all([
            listPosts(),
            git.status(KINDS[kind()]),
            git.status('public/audio'),
          ]);
          return posts.map(({ id, data }) => {
            // A changed recording counts as a change to its post, since they commit together.
            const own = status[gitPath(id)];
            const audio = audioPaths(id).map((p) => audioStatus[p]).find(Boolean);
            return {
              id,
              title: typeof data.title === 'string' ? data.title : id,
              date: data.date ? new Date(data.date).toISOString().slice(0, 10) : '',
              draft: data.draft === true,
              unlisted: data.unlisted === true,
              status: own ?? (audio ? 'modified' : 'clean'),
            };
          });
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
          const title = JSON.stringify(titleFromId(body.id));
          const source =
            kind() === 'credits'
              ? `---\ntitle: ${title}\nrole: ""\ndate: ${today()}\ndraft: true\n---\n\n`
              : `---\ntitle: ${title}\ndate: ${today()}\ntags: []\ndraft: true\n---\n\n`;
          await writeFile(file, source, { flag: 'wx' });
          return { id: body.id, source };
        },
        'POST /render': async (_q, body) => {
          if (typeof body.source !== 'string') throw new HttpError(400, 'No source');
          return render(body.id, body.source);
        },
        // The recording itself is the request body, streamed to a temporary file.
        'POST /audio': {
          raw: true,
          handler: async (q, req) => {
            const id = q.get('id');
            fileOf(id);
            if (busy(id)) throw new HttpError(409, 'Already aligning this post');
            const ext = /\.[a-z0-9]+$/i.exec(q.get('name') ?? '')?.[0] ?? '';
            if (!AUDIO_EXT.test(ext)) throw new HttpError(400, `Not an audio file I know: ${q.get('name')}`);
            if (Number(req.headers['content-length']) > MAX_RECORDING) throw new HttpError(413, 'Recording over 1 GB');
            const tmp = join(tmpdir(), `blog-editor-${id}-${Date.now()}${ext}`);
            await pipeline(req, createWriteStream(tmp));
            startAlign(id, tmp);
            return { started: true };
          },
        },
        // Align again from the recording already in public/audio (copied, since align.py writes there).
        'POST /audio/realign': async (_q, body) => {
          const id = body.id;
          fileOf(id);
          if (busy(id)) throw new HttpError(409, 'Already aligning this post');
          const mp3 = join(root, 'public/audio', `${id}.mp3`);
          if (!(await exists(mp3))) throw new HttpError(404, `No public/audio/${id}.mp3 yet; attach a recording first`);
          const tmp = join(tmpdir(), `blog-editor-${id}-${Date.now()}.mp3`);
          await copyFile(mp3, tmp);
          startAlign(id, tmp);
          return { started: true };
        },
        'GET /audio/job': async (q) => {
          fileOf(q.get('id'));
          return jobs.get(q.get('id')) ?? { state: 'none', progress: 0, error: '' };
        },
        'GET /git/diff': async (q) => {
          const id = q.get('id');
          const [diff, audioStatus, before, after] = await Promise.all([
            git.diff(gitPath(id)),
            git.status('public/audio'),
            recordingAt(id, 'HEAD'),
            recordingAt(id, null),
          ]);
          const changed = audioPaths(id).some((p) => audioStatus[p]);
          return { diff, recording: changed ? { before, after } : null };
        },
        'GET /git/log': async (q) => {
          const id = q.get('id');
          const log = await git.log([gitPath(id), ...audioPaths(id), ...(await assetPaths(id))]);
          return { log: log.map(({ files, ...c }) => ({ ...c, parts: parts(id, files) })) };
        },
        'GET /git/show': async (q) => {
          const hash = q.get('hash');
          if (!HASH.test(hash ?? '')) throw new HttpError(400, 'Bad commit');
          const id = q.get('id');
          const path = gitPath(id);
          const [source, diff, files] = await Promise.all([
            git.text(hash, path),
            git.commitDiff(hash, path),
            git.log([path, ...audioPaths(id)]).then((log) => log.find((c) => c.hash.startsWith(hash))?.files ?? []),
          ]);
          const touched = parts(id, files);
          const recording =
            touched.recording || touched.timings ? { before: await recordingAt(id, `${hash}^`), after: await recordingAt(id, hash) } : null;
          return { source, diff, recording };
        },
        // A post's recording as it was at a commit (HEAD discards uncommitted changes), into the
        // working tree only, for the next commit to keep. Where that commit had none, the files go.
        'POST /audio/restore': async (_q, body) => {
          const { id, hash } = body;
          fileOf(id);
          if (hash !== 'HEAD' && !HASH.test(hash ?? '')) throw new HttpError(400, 'Bad commit');
          if (busy(id)) throw new HttpError(409, 'Aligning this post; wait for it to finish');
          const present = [];
          for (const p of audioPaths(id)) {
            if ((await git.size(hash, p)) !== null) present.push(p);
            else await rm(join(root, p), { force: true });
          }
          if (present.length) await git.restore(hash, present);
          return { restored: present.length > 0 };
        },
        // The Sync popup: what HEAD has that its upstream lacks and the reverse, after a fetch when
        // asked. The whole branch syncs, whichever file is open.
        'GET /git/sync': async (q) => {
          const { branch, upstream } = await git.tracking();
          if (!upstream) return { branch, upstream: null, ahead: [], behind: [] };
          if (q.get('fetch') === '1') await git.fetch(upstream.split('/')[0]);
          const [ahead, behind] = await Promise.all([git.range(`${upstream}..HEAD`), git.range(`HEAD..${upstream}`)]);
          return { branch, upstream, ahead, behind };
        },
        'POST /git/push': async () => {
          const { upstream } = await git.tracking();
          if (!upstream) throw new HttpError(409, 'This branch has no upstream to push to');
          const slash = upstream.indexOf('/');
          await git.push(upstream.slice(0, slash), upstream.slice(slash + 1));
          return { pushed: upstream };
        },
        'POST /git/pull': async () => {
          const { upstream } = await git.tracking();
          if (!upstream) throw new HttpError(409, 'This branch has no upstream to pull from');
          await git.pull();
          return { pulled: upstream };
        },
        'POST /git/commit': async (_q, body) => {
          const message = typeof body.message === 'string' ? body.message.trim() : '';
          if (!message) throw new HttpError(400, 'A commit needs a message');
          const path = gitPath(body.id);
          if (!(await exists(fileOf(body.id)))) throw new HttpError(404, 'No such post');
          // The post's recording goes with it, or a post naming audio would fail the build.
          const audio = [];
          for (const rel of audioPaths(body.id)) if (await exists(join(root, rel))) audio.push(rel);
          // A credit's pictures go with it too, or the build can't find them.
          return { commit: await git.commit([path, ...audio, ...(await assetPaths(body.id))], message) };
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
          const route = routes[`${req.method} ${url.pathname}`];
          if (!route) throw new HttpError(404, 'Unknown editor endpoint');
          const k = url.searchParams.get('kind') ?? 'blog';
          if (!KINDS[k]) throw new HttpError(400, `Unknown kind: ${k}`);
          await scope.run(k, async () => {
            if (route.raw) return send(200, await route.handler(url.searchParams, req));
            const body = req.method === 'GET' ? {} : await readBody(req);
            send(200, await route(url.searchParams, body));
          });
        } catch (e) {
          send(e.status ?? 500, { error: e.message });
        }
      });
    },
  };
}
