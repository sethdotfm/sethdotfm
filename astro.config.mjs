import { defineConfig } from 'astro/config';
import { satteri } from '@astrojs/markdown-satteri';
import { lazyImages, moreBreak, scopeIds } from './src/lib/markdown-plugins.mjs';
import { blogEditor } from './src/editor/integration.mjs';

export default defineConfig({
  devToolbar: { enabled: false },
  // The post editor at /editor. Dev only: `astro build` gets no route or code from it.
  integrations: [blogEditor()],
  markdown: {
    processor: satteri({ hastPlugins: [lazyImages, moreBreak, scopeIds] }),
    // prose.css swaps to the dark colors under .fx-dark.
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' } },
  },
});
