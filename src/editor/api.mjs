import { readFile, writeFile, access, copyFile, rm, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import { postGit } from './git.mjs';
import { createCollections, listEntries } from './collections.mjs';
import { createRender } from './render.mjs';

// The same rule the build enforces in src/lib/markdown-plugins.mjs.
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HASH = /^[0-9a-f]{7,40}$/;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_BODY = 4 << 20;
const MAX_RECORDING = 1 << 30;
const AUDIO_EXT = /^\.(m4a|mp3|wav|aiff?|flac|ogg|opus|webm|mp4|caf|aac)$/i;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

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
  return {
    name: 'blog-editor-api',
    configureServer(server) {
      const root = fileURLToPath(getConfig().root);
      const git = postGit(root);
      const collections = createCollections({ root, server });
      const render = createRender({ server, getConfig });
      const exists = (file) => access(file).then(() => true, () => false);
      const tracked = async (verb) => {
        const t = await git.tracking();
        if (!t.upstream || !t.remote || !t.merge) throw new HttpError(409, `This branch has no upstream to ${verb}`);
        return t;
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

      // The whole branch syncs, whichever file is open.
      const branchRoutes = {
        'GET /git/sync': async (q) => {
          const { branch, upstream, remote } = await git.tracking();
          if (!upstream) return { branch, upstream: null, ahead: [], behind: [] };
          if (q.get('fetch') === '1') await git.fetch(remote);
          const [ahead, behind] = await Promise.all([git.range(`${upstream}..HEAD`), git.range(`HEAD..${upstream}`)]);
          return { branch, upstream, ahead, behind };
        },
        'POST /git/push': async () => {
          const { upstream, remote, merge } = await tracked('push to');
          await git.push(remote, merge);
          return { pushed: upstream };
        },
        'POST /git/pull': async () => {
          const { upstream } = await tracked('pull from');
          await git.pull();
          return { pulled: upstream };
        },
      };

      /** The routes for one collection; recordings only where it has them. */
      const routesFor = (coll) => {
        const fileOf = (id) => {
          if (typeof id !== 'string' || !ID.test(id)) {
            throw new HttpError(400, 'File names are lowercase kebab-case: letters, digits and single hyphens');
          }
          return join(root, coll.dir, `${id}.md`);
        };
        const gitPath = (id) => relative(root, fileOf(id)).split('\\').join('/');

        /** A post's recording at a revision, or in the working tree when rev is null: the MP3's size
            and what its timings say, for the diff and history to compare. Null where there's none. */
        const recordingAt = async (id, rev) => {
          const paths = coll.recording?.(id);
          if (!paths) return null;
          const { mp3, words } = paths;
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
          const paths = coll.recording?.(id);
          return { text: files.includes(gitPath(id)), recording: !!paths && files.includes(paths.mp3), timings: !!paths && files.includes(paths.words) };
        };
        const statusOf = async () => Object.assign({}, ...(await Promise.all(coll.statusDirs.map((d) => git.status(d)))));

        const entries = {
          'GET /entries': async () => {
            const [list, status] = await Promise.all([listEntries(join(root, coll.dir)), statusOf()]);
            return Promise.all(
              list.map(async ({ id, data }) => {
                // A changed companion (recording or picture) counts as a change, since they commit together.
                const companion = (await coll.companions(id)).some((p) => status[p]);
                return {
                  id,
                  title: typeof data.title === 'string' ? data.title : id,
                  date: data.date ? new Date(data.date).toISOString().slice(0, 10) : '',
                  draft: data.draft === true,
                  unlisted: data.unlisted === true,
                  status: status[gitPath(id)] ?? (companion ? 'modified' : 'clean'),
                };
              }),
            );
          },
          'GET /entry': async (q) => ({ id: q.get('id'), source: await readFile(fileOf(q.get('id')), 'utf8') }),
          'PUT /entry': async (q, body) => {
            if (typeof body.source !== 'string') throw new HttpError(400, 'No source');
            const file = fileOf(q.get('id'));
            if (!(await exists(file))) throw new HttpError(404, 'No such file; create it first');
            await writeFile(file, body.source);
            return { saved: true };
          },
          'POST /entry': async (_q, body) => {
            const file = fileOf(body.id);
            if (await exists(file)) throw new HttpError(409, `${body.id}.md already exists`);
            const source = coll.template(body.id);
            await writeFile(file, source, { flag: 'wx' });
            return { id: body.id, source };
          },
          'POST /render': async (_q, body) => {
            if (typeof body.source !== 'string') throw new HttpError(400, 'No source');
            return render(coll, body.id, fileOf(body.id), body.source);
          },
          'GET /git/diff': async (q) => {
            const id = q.get('id');
            const [diff, status, before, after] = await Promise.all([git.diff(gitPath(id)), statusOf(), recordingAt(id, 'HEAD'), recordingAt(id, null)]);
            const paths = coll.recording?.(id);
            const changed = !!paths && Object.values(paths).some((p) => status[p]);
            return { diff, recording: changed ? { before, after } : null };
          },
          'GET /git/log': async (q) => {
            const id = q.get('id');
            const log = await git.log([gitPath(id), ...(await coll.companions(id))]);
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
              coll.companions(id).then((own) => git.log([path, ...own])).then((log) => log.find((c) => c.hash.startsWith(hash))?.files ?? []),
            ]);
            const touched = parts(id, files);
            const recording =
              touched.recording || touched.timings ? { before: await recordingAt(id, `${hash}^`), after: await recordingAt(id, hash) } : null;
            return { source, diff, recording };
          },
          'POST /git/commit': async (_q, body) => {
            const message = typeof body.message === 'string' ? body.message.trim() : '';
            if (!message) throw new HttpError(400, 'A commit needs a message');
            const path = gitPath(body.id);
            if (!(await exists(fileOf(body.id)))) throw new HttpError(404, 'No such file');
            // Its recording or pictures go with it, or the build fails on the missing file.
            const own = [];
            for (const rel of await coll.companions(body.id)) if (await exists(join(root, rel))) own.push(rel);
            return { commit: await git.commit([path, ...own], message) };
          },
        };

        if (!coll.recording) return { ...entries, ...branchRoutes };
        const recordings = {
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
            const mp3 = join(root, coll.recording(id).mp3);
            if (!(await exists(mp3))) throw new HttpError(404, `No ${coll.recording(id).mp3} yet; attach a recording first`);
            const tmp = join(tmpdir(), `blog-editor-${id}-${Date.now()}.mp3`);
            await copyFile(mp3, tmp);
            startAlign(id, tmp);
            return { started: true };
          },
          'GET /audio/job': async (q) => {
            fileOf(q.get('id'));
            return jobs.get(q.get('id')) ?? { state: 'none', progress: 0, error: '' };
          },
          // A post's recording as it was at a commit (HEAD discards uncommitted changes), into the
          // working tree only, for the next commit to keep. Where that commit had none, the files go.
          'POST /audio/restore': async (_q, body) => {
            const { id, hash } = body;
            fileOf(id);
            if (hash !== 'HEAD' && !HASH.test(hash ?? '')) throw new HttpError(400, 'Bad commit');
            if (busy(id)) throw new HttpError(409, 'Aligning this post; wait for it to finish');
            const present = [];
            for (const p of Object.values(coll.recording(id))) {
              if ((await git.size(hash, p)) !== null) present.push(p);
              else await rm(join(root, p), { force: true });
            }
            if (present.length) await git.restore(hash, present);
            return { restored: present.length > 0 };
          },
        };
        return { ...entries, ...recordings, ...branchRoutes };
      };

      const routes = Object.fromEntries(Object.entries(collections).map(([kind, coll]) => [kind, routesFor(coll)]));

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
          const kind = url.searchParams.get('kind') ?? 'blog';
          const table = Object.hasOwn(routes, kind) ? routes[kind] : null;
          if (!table) throw new HttpError(400, `Unknown kind: ${kind}`);
          const route = table[`${req.method} ${url.pathname}`];
          if (!route) throw new HttpError(404, 'Unknown editor endpoint');
          if (route.raw) return send(200, await route.handler(url.searchParams, req));
          const body = req.method === 'GET' ? {} : await readBody(req);
          send(200, await route(url.searchParams, body));
        } catch (e) {
          send(e.status ?? 500, { error: e.message });
        }
      });
    },
  };
}
