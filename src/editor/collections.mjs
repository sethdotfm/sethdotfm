import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseFrontmatter } from '@astrojs/internal-helpers/frontmatter';
import { KINDS } from './kinds.mjs';

export const isUrl = (src) => /^[a-z]+:/i.test(src);
/** Entry ids from a folder's file names. */
const idsIn = (names) => names.filter((n) => n.endsWith('.md')).map((n) => n.slice(0, -3)).sort();

/** A new entry's source: its title from the id, today's date, the given fields, and a draft. */
function draftSource(id, fields) {
  const title = JSON.stringify(id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()));
  const date = new Date().toISOString().slice(0, 10);
  return `---\ntitle: ${title}\n${fields.map((f) => `${f}\n`).join('')}date: ${date}\ndraft: true\n---\n\n`;
}

/** Ids with their raw front matter; a file whose front matter won't parse still lists, by name. */
export async function listEntries(dir) {
  return Promise.all(
    idsIn(await readdir(dir)).map(async (id) => {
      let data = {};
      try {
        data = parseFrontmatter(await readFile(join(dir, `${id}.md`), 'utf8')).frontmatter ?? {};
      } catch {}
      return { id, data };
    }),
  );
}

/**
 * @typedef {object} Collection
 * @property {keyof typeof KINDS} kind
 * @property {string} dir  repo-relative folder of the entries
 * @property {string[]} statusDirs  folders whose git status covers an entry and its companions
 * @property {(id: string) => Promise<string[]>} companions  repo-relative files that commit with an entry
 * @property {((id: string) => { mp3: string, words: string }) | undefined} recording  posts only
 * @property {Media | undefined} media  where cropped pictures and videos go; credits only
 * @property {(id: string) => string} template  a new entry's source
 * @property {() => object} fallback  required fields for front matter the schema rejects
 * @property {(ctx: PresentContext) => Promise<{ html: string, audio?: object | null }>} present
 *
 * @typedef {object} Media
 * @property {{ dir: string, ref: (file: string) => string }} photo  repo-relative folder; how the entry names a file
 * @property {{ dir: string, ref: (file: string) => string }} video
 * @property {(id: string, file: string) => Promise<string | null>} claimedBy  another entry that would own the file
 *
 * @typedef {object} PresentContext
 * @property {string} id
 * @property {string} file
 * @property {any} data  front matter after the collection's schema
 * @property {string} body  rendered Markdown
 * @property {number} minutes
 * @property {string[]} errors
 * @property {any} container  an AstroContainer
 */

/** @returns {Record<keyof typeof KINDS, Collection>} */
export function createCollections({ root, server }) {
  const abs = (rel) => join(root, rel);

  const blogDir = KINDS.blog.dir;
  const recording = (id) => ({ mp3: `public/audio/${id}.mp3`, words: `public/audio/${id}.words.json` });
  /** @type {Collection} */
  const blog = {
    kind: 'blog',
    dir: blogDir,
    statusDirs: [blogDir, 'public/audio'],
    recording,
    media: undefined,
    companions: async (id) => Object.values(recording(id)),
    template: (id) => draftSource(id, ['tags: []']),
    fallback: () => ({ title: 'Untitled', date: new Date() }),
    async present({ id, data, body, minutes, errors, container }) {
      // The post's number, as BlogPage counts it: listed posts newest first, drafts included in dev.
      let number;
      if (!data.unlisted) {
        const others = (await listEntries(abs(blogDir))).filter((p) => p.id !== id && !p.data.unlisted);
        const listed = [...others.map((p) => ({ id: p.id, date: new Date(p.data.date) })), { id, date: data.date }].sort((a, b) => b.date - a.date);
        number = listed.length - listed.findIndex((p) => p.id === id);
      }
      const lib = await server.ssrLoadModule('/src/lib/blog.ts');
      let audio = null;
      try {
        audio = lib.recording({ id, data }) ?? null;
      } catch (e) {
        errors.push(`Recording: ${e.message}`);
      }
      const { default: PostArticle } = await server.ssrLoadModule('/src/components/PostArticle.astro');
      const html = await container.renderToString(PostArticle, {
        props: { id, title: data.title, summary: data.summary, date: data.date, tags: data.tags, minutes, number, audio, class: 'is-shown' },
        slots: { default: body },
      });
      return { html, audio };
    },
  };

  const creditsDir = KINDS.credits.dir;
  // Files named `<id>.*` or `<id>-*`; a credit whose id extends another ("xbox-studio-tour" for
  // "xbox-studio") owns its own.
  const named = (name, id) => name.startsWith(`${id}.`) || name.startsWith(`${id}-`);
  const longerIds = async (id) => idsIn(await readdir(abs(creditsDir)).catch(() => [])).filter((o) => o.startsWith(`${id}-`));
  /** @type {Collection} */
  const credits = {
    kind: 'credits',
    dir: creditsDir,
    statusDirs: [creditsDir, 'public/credits'],
    recording: undefined,
    // Named `<id>-<name>`, so companions() commits them with the credit.
    media: {
      photo: { dir: creditsDir, ref: (file) => `./${file}` },
      video: { dir: 'public/credits', ref: (file) => `/credits/${file}` },
      claimedBy: async (id, file) => (await longerIds(id)).find((o) => named(file, o)) ?? null,
    },
    async companions(id) {
      const [beside, published] = await Promise.all([creditsDir, 'public/credits'].map((rel) => readdir(abs(rel)).catch(() => [])));
      const longer = idsIn(beside).filter((o) => o.startsWith(`${id}-`));
      const own = (n) => !n.endsWith('.md') && named(n, id) && !longer.some((o) => named(n, o));
      return [...beside.filter(own).map((n) => `${creditsDir}/${n}`), ...published.filter(own).map((n) => `public/credits/${n}`)];
    },
    template: (id) => draftSource(id, ['role: ""']),
    fallback: () => ({ title: 'Untitled', role: '', date: new Date() }),
    async present({ id, file, data, body, container }) {
      if (typeof data.image?.src === 'string' && !isUrl(data.image.src)) {
        data = { ...data, image: { ...data.image, src: `/@fs${join(dirname(file), data.image.src)}` } };
      }
      const others = new Map((await listEntries(abs(creditsDir))).map((p) => [p.id, { id: p.id, data: { title: p.data.title ?? p.id } }]));
      const link = (ref) => (typeof ref === 'string' ? others.get(ref) : undefined);
      const { default: CreditEntry } = await server.ssrLoadModule('/src/components/CreditEntry.astro');
      const html = await container.renderToString(CreditEntry, {
        props: { c: { id, data }, venue: link(data.venue), under: link(data.under), page: data.ongoing, body },
      });
      return { html };
    },
  };

  return { blog, credits };
}
