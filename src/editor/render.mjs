import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseFrontmatter } from '@astrojs/internal-helpers/frontmatter';
import { isSatteriProcessor, satteri } from '@astrojs/markdown-satteri';
import { isUrl } from './collections.mjs';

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

/** The schema's verdict, or as much of the front matter as it accepts: rejected top-level fields
    drop out and the collection's required fields fill any gap, so a half-typed entry still renders. */
function parseLenient(schema, frontmatter, fallback, errors) {
  const first = schema.safeParse(frontmatter);
  if (first.success) return first.data;
  for (const issue of first.error.issues) errors.push(`${issue.path.join('.') || 'front matter'}: ${issue.message}`);
  const rejected = new Set(first.error.issues.map((issue) => issue.path[0]));
  const kept = Object.fromEntries(Object.entries(frontmatter).filter(([key]) => !rejected.has(key)));
  const second = schema.safeParse({ ...fallback, ...kept });
  return second.success ? second.data : schema.parse(fallback);
}

/**
 * @typedef {object} RenderResult
 * @property {string} html
 * @property {string[]} errors
 * @property {number} minutes
 * @property {boolean} draft
 * @property {boolean} unlisted  posts only; false for other collections
 * @property {string | null} written  posts only: the front matter `written`, or null
 * @property {object | null} audio  a post's recording, as the player takes it
 * @property {number} bodyOffset  where the Markdown body starts in the source
 */

/** Renders an entry's source as its page draws it, through the collection's `present`. */
export function createRender({ server, getConfig }) {
  let renderer;
  // Keep in step with the content layer's own renderer (astro/dist/content/content-layer.js), so the
  // preview's HTML matches the build's; sourceMap runs after the site's plugins on a copy.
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

  const renderBody = async ({ file, content, source, frontmatter, errors }) => {
    let body = '';
    try {
      const md = await getRenderer();
      ({ code: body } = await md.render(content, { frontmatter, fileURL: pathToFileURL(file) }));
    } catch (e) {
      errors.push(`Markdown: ${e.message}`);
    }
    // sourceMap's offsets count from the body; make them offsets in the whole source.
    const bodyOffset = source.endsWith(content) ? source.length - content.length : Math.max(0, source.indexOf(content));
    body = body.replace(/data-src="(\d+)-(\d+)"/g, (_, a, b) => `data-src="${Number(a) + bodyOffset}-${Number(b) + bodyOffset}"`);
    // Astro swaps marked local images for processed ones at import time; point them at the file.
    body = body.replace(/__ASTRO_IMAGE_="([^"]*)"/g, (_, json) => {
      try {
        const { src, index: _i, inferSize: _s, ...rest } = JSON.parse(json.replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
        const url = isUrl(src) ? src : `/@fs${join(dirname(file), src)}`;
        return [`src="${url}"`, ...Object.entries(rest).map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`)].join(' ');
      } catch {
        return '';
      }
    });
    return { body, bodyOffset };
  };

  /** @returns {Promise<RenderResult>} */
  return async function render(collection, id, file, source) {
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

    // Validate against the collection's real schema, which also applies its defaults. A schema that
    // takes helpers wants image(), which resolves files through the content layer; a path is enough here.
    const { collections } = await server.ssrLoadModule('/src/content.config.ts');
    const { z } = await server.ssrLoadModule('astro/zod');
    const { schema: defined } = collections[collection.kind];
    const schema = typeof defined === 'function' ? defined({ image: () => z.string() }) : defined;
    const data = parseLenient(schema, frontmatter, collection.fallback(), errors);

    const [{ body, bodyOffset }, { readingMinutes }, { experimental_AstroContainer }] = await Promise.all([
      renderBody({ file, content, source, frontmatter, errors }),
      server.ssrLoadModule('/src/lib/blog.ts'),
      server.ssrLoadModule('astro/container'),
    ]);
    const minutes = readingMinutes(content);
    const container = await experimental_AstroContainer.create();
    const { html, audio = null } = await collection.present({ id, file, data, body, minutes, errors, container });
    return { html, errors, minutes, draft: data.draft, unlisted: data.unlisted ?? false, written: data.written ?? null, audio, bodyOffset };
  };
}
