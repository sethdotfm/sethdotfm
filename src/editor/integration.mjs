import { editorApi } from './api.mjs';

/** The blog post editor: a dev-only route at /editor. Under `astro build` this integration adds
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
        updateConfig({ vite: { plugins: [editorApi(() => config)] } });
      },
      'astro:config:done': ({ config: done }) => {
        config = done;
      },
    },
  };
}
