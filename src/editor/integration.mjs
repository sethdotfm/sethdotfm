import { editorApi } from './api.mjs';

/** The post and credits editor: dev-only routes at /editor and /editor/credits. Under `astro build` this integration adds
    nothing, so no editor route, script or style reaches dist. */
export function blogEditor() {
  let config;
  return {
    name: 'blog-editor',
    hooks: {
      'astro:config:setup': ({ command, injectRoute, updateConfig }) => {
        if (command !== 'dev') return;
        injectRoute({ pattern: '/editor', entrypoint: new URL('./Editor.astro', import.meta.url), prerender: true });
        injectRoute({ pattern: '/editor/preview', entrypoint: new URL('./Preview.astro', import.meta.url), prerender: true });
        injectRoute({ pattern: '/editor/credits', entrypoint: new URL('./CreditsEditor.astro', import.meta.url), prerender: true });
        injectRoute({ pattern: '/editor/credits/preview', entrypoint: new URL('./CreditsPreview.astro', import.meta.url), prerender: true });
        updateConfig({ vite: { plugins: [editorApi(() => config)] } });
      },
      'astro:config:done': ({ config: done }) => {
        config = done;
      },
    },
  };
}
