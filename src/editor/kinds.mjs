/** Shared by the page (EditorPage.astro), its client (through the page's data attributes) and the
    API (collections.mjs); keys match the content collections in src/content.config.ts. */
export const KINDS = {
  blog: {
    dir: 'src/content/blog',
    route: '/editor',
    title: 'Editor · Frequency Modulation',
    files: 'Posts',
    one: 'post',
    placeholder: 'my-post',
    becomes: 'It becomes the URL.',
    commits: 'post',
    shown: 'Listed',
    recordings: true,
    // The `written` front matter select (DESIGN.md, AI badges).
    written: true,
  },
  credits: {
    dir: 'src/content/credits',
    route: '/editor/credits',
    title: 'Credits editor',
    files: 'Credits',
    one: 'credit',
    placeholder: 'my-show',
    becomes: 'It becomes the hash on /credits.',
    commits: 'credit and its pictures',
    shown: 'Published',
    recordings: false,
    written: false,
  },
};
