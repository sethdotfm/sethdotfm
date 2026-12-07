import { defineConfig } from 'astro/config';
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

export default defineConfig({
  devToolbar: { enabled: false },
  markdown: {
    processor: satteri({ hastPlugins: [lazyImages] }),
    // prose.css swaps to the dark colors under .fx-dark.
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' } },
  },
});
