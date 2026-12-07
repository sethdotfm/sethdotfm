import { defineConfig } from 'astro/config';
import Slugger from 'github-slugger';
import { satteri } from '@astrojs/markdown-satteri';

// The blog renders every post at once and shows one, so images must wait until their post opens.
const lazyImages = {
  name: 'lazy-images',
  element: {
    filter: ['img'],
    visit(node, ctx) {
      ctx.setProperty(node, 'loading', 'lazy');
      ctx.setProperty(node, 'decoding', 'async');
    },
  },
};

// Every post shares one page, so ids are scoped as `<post id>--<id>` at build time and deep links
// resolve before paint. Runs in `after` because Astro's heading-ids plugin runs later than user
// plugins, so headings get their slugs here (same slugger and order, so the slugs match) and the
// later plugin keeps them. github-slugger is a transitive dependency of @astrojs/markdown-satteri.
const scopeIds = () => ({
  name: 'scope-ids',
  after(root, ctx) {
    const path = ctx.fileURL?.pathname ?? '';
    const match = /\/src\/content\/blog\/(.+)\.md$/.exec(path);
    if (!match) return;
    const prefix = `${match[1]}--`;
    const slugger = new Slugger();
    const nodes = [];
    const ids = new Set();
    const walk = (node) => {
      if (node.type === 'element') {
        nodes.push(node);
        const id = node.properties?.id;
        if (typeof id === 'string') ids.add(id);
        else if (/^h[1-6]$/.test(node.tagName)) {
          const slug = slugger.slug(ctx.textContent(node));
          ids.add(slug);
          ctx.setProperty(node, 'id', `${prefix}${slug}`);
        }
      }
      for (const child of node.children ?? []) walk(child);
    };
    walk(root);
    for (const node of nodes) {
      const { id, href, ariaDescribedBy } = node.properties ?? {};
      if (typeof id === 'string') ctx.setProperty(node, 'id', `${prefix}${id}`);
      if (node.tagName === 'a' && typeof href === 'string' && href.startsWith('#')) {
        let target = href.slice(1);
        try {
          target = decodeURIComponent(target);
        } catch {}
        if (ids.has(target)) ctx.setProperty(node, 'href', `#${prefix}${target}`);
      }
      // hast stores the token list as an array.
      if (Array.isArray(ariaDescribedBy)) {
        ctx.setProperty(
          node,
          'ariaDescribedBy',
          ariaDescribedBy.map((t) => (ids.has(t) ? `${prefix}${t}` : t)),
        );
      }
    }
  },
});

export default defineConfig({
  devToolbar: { enabled: false },
  markdown: {
    processor: satteri({ hastPlugins: [lazyImages, scopeIds] }),
    // prose.css swaps to the dark colors under .fx-dark.
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' } },
  },
});
