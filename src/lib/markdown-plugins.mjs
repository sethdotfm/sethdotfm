import Slugger from 'github-slugger';

// Opening tags in raw HTML; quoted attribute values may contain `>`.
const TAG = /<[a-z][^\s>/]*(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;
const attr = (name) => new RegExp(`(\\s${name}=)(["'])(.*?)\\2`, 'gi');

const eachTag = (html, fn) => html.replace(TAG, fn);

// The blog renders every post at once and shows one, so media must wait until their post opens.
// Raw HTML nodes are opaque to the element visitor, hence the tag rewrite.
const LAZY_RAW = { img: ['loading="lazy"', 'decoding="async"'], iframe: ['loading="lazy"'] };
export const lazyImages = {
  name: 'lazy-images',
  element: {
    filter: ['img'],
    visit(node, ctx) {
      ctx.setProperty(node, 'loading', 'lazy');
      ctx.setProperty(node, 'decoding', 'async');
    },
  },
  raw(node, ctx) {
    const value = eachTag(node.value, (tag) => {
      const name = /^<([a-z0-9-]+)/i.exec(tag)[1].toLowerCase();
      const missing = (LAZY_RAW[name] ?? []).filter((a) => !new RegExp(`\\s${a.split('=')[0]}\\b`, 'i').test(tag));
      return missing.length ? tag.replace(/\s*\/?>$/, (end) => ` ${missing.join(' ')}${end}`) : tag;
    });
    if (value !== node.value) ctx.setField(node, 'value', value);
  },
};

const decode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

// The id prefix must equal the content loader's post id, which slugifies the file name; requiring
// a slug file name makes a mismatch a build error instead of silently broken deep links.
const postPrefix = (fileURL) => {
  const path = decode(fileURL?.pathname ?? '');
  const file = /\/src\/content\/blog\/(.+)$/.exec(path)?.[1];
  if (file === undefined) return null;
  const id = file.replace(/\.md$/, '');
  if (id === file || !/^[a-z0-9-]+$/.test(id)) {
    throw new Error(
      `Blog post "${file}" must be a lowercase kebab-case .md file (letters, digits, hyphens) so scoped ids match its post id.`,
    );
  }
  return `${id}--`;
};

// Every post shares one page, so ids are scoped as `<post id>--<id>` at build time and deep links
// resolve before paint. Runs in `after` because Astro's heading-ids plugin runs later than user
// plugins, so headings get their slugs here (same slugger and order, so the slugs match) and the
// later plugin keeps them.
export const scopeIds = () => ({
  name: 'scope-ids',
  after(root, ctx) {
    const prefix = postPrefix(ctx.fileURL);
    if (prefix === null) return;
    const slugger = new Slugger();
    const elements = [];
    const raws = [];
    const headingSlugs = new Map();
    const ids = new Set();
    const walk = (node) => {
      if (node.type === 'raw') {
        raws.push(node);
        for (const [, , , id] of node.value.matchAll(attr('id'))) ids.add(id);
      } else if (node.type === 'element') {
        elements.push(node);
        const id = node.properties?.id;
        if (typeof id === 'string') ids.add(id);
        else if (/^h[1-6]$/.test(node.tagName)) {
          const slug = slugger.slug(ctx.textContent(node));
          headingSlugs.set(node, slug);
          ids.add(slug);
        }
      }
      for (const child of node.children ?? []) walk(child);
    };
    walk(root);

    const scoped = (id) => (ids.has(id) ? `${prefix}${id}` : id);
    const scopedHref = (href) => (href.startsWith('#') ? `#${scoped(decode(href.slice(1)))}` : href);
    const scopedTokens = (list) => list.map(scoped);

    for (const node of elements) {
      const { id, href, ariaDescribedBy } = node.properties ?? {};
      const own = id ?? headingSlugs.get(node);
      if (typeof own === 'string') ctx.setProperty(node, 'id', `${prefix}${own}`);
      if (node.tagName === 'a' && typeof href === 'string' && href.startsWith('#')) {
        ctx.setProperty(node, 'href', scopedHref(href));
      }
      // hast stores the token list as an array.
      if (Array.isArray(ariaDescribedBy)) ctx.setProperty(node, 'ariaDescribedBy', scopedTokens(ariaDescribedBy));
    }
    for (const node of raws) {
      const value = eachTag(node.value, (tag) =>
        tag
          .replace(attr('id'), (_, a, q, v) => `${a}${q}${prefix}${v}${q}`)
          .replace(attr('href'), (_, a, q, v) => `${a}${q}${scopedHref(v)}${q}`)
          .replace(attr('aria-describedby'), (_, a, q, v) => `${a}${q}${scopedTokens(v.split(/\s+/)).join(' ')}${q}`),
      );
      if (value !== node.value) ctx.setField(node, 'value', value);
    }
  },
});

// A `<!-- more -->` line marks where a credit's Continue reading cuts (src/scripts/credits.ts).
// The dev server drops HTML comments from content, so it becomes a hidden element.
const MORE = /^<!--\s*more\s*-->$/;
export const moreBreak = {
  name: 'more-break',
  raw(node, ctx) {
    if (MORE.test(node.value.trim())) ctx.setField(node, 'value', '<span class="more-break" hidden></span>');
  },
};
