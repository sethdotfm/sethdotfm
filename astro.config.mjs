import { defineConfig } from 'astro/config';
import { satteri } from '@astrojs/markdown-satteri';
import { lazyImages, scopeIds } from './src/lib/markdown-plugins.mjs';

export default defineConfig({
  devToolbar: { enabled: false },
  markdown: {
    processor: satteri({ hastPlugins: [lazyImages, scopeIds] }),
    // prose.css swaps to the dark colors under .fx-dark.
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' } },
  },
});
