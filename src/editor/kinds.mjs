/** What the editor edits, shared by the page (EditorPage.astro), its client (through the page's data
    attributes) and the API (collections.mjs). One entry per content collection. */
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
    recordings: true,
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
    recordings: false,
  },
};
