# sethwilliams site

Astro, static output. `npm run dev` serves on 4321.

- Product facts live in PRODUCT.md, visual decisions in DESIGN.md. The landing page's direction contract is `.impeccable/surfaces/src-pages-index-astro.md`.
- `src/content/site.ts` holds the intro and contact links, which are Seth's own words. Keep each `PLACEHOLDER` note until its item is real.
- The S mark's path data is Seth's drawing. Never edit the curves. Only stroke width and color change.
- Stroke and serif weight share one axis: stroke = 1 + wght × 0.0808 (400 gives the drawn 33.33). The slider runs 200-800 and starts at a random value each load. The formula lives only in `global.css` (`--stroke`, a registered `<number>` property); scripts read it with `getComputedStyle`.
- `npm run wordmark` regenerates `brand/wordmark*.svg` (outlined text), `brand/s-mark-512.png` and the favicons in `public/`. Rerun it after changing the mark, name, colors or lockup spacing.
- `npm run orbit-fonts` decompresses the page's variable fonts to `src/assets/orbit/*.ttf` for the orbit effect's 3D text. Rerun it after bumping either `@fontsource-variable` package.
- Blog posts are Markdown in `src/content/blog`; the file name is the post id and URL hash. Front matter: `title`, `date`, `tags`, optional `summary` (shown as the dek), `draft` and `unlisted`. An unlisted post stays off `/blog` and search and gets its own page at `/blog/<id>` (noindex). There are no real posts yet; `kitchen-sink.md` is an unlisted reference post with every element the blog styles, at `/blog/kitchen-sink`. Both routes render `src/components/BlogPage.astro` (styles in `src/styles/blog.css`; the client script is `src/scripts/blog.ts` plus modules in `src/scripts/blog/`). All listed posts share one page, so a hast plugin (`src/lib/markdown-plugins.mjs`) prefixes each post's ids, raw HTML included, with `<id>--` at build time. Post file names must be lowercase kebab-case `.md`; the build fails otherwise. Raw HTML passes through Markdown, which is how posts embed YouTube (`<figure class="embed"><iframe>`).
- The 404 page (`src/pages/404.astro`) draws "404" from `src/brand/four-oh-four.mjs`. Those digits imitate Seth's hand and are not his drawing, so they may be redrawn freely. They share the S's units, so `--stroke` gives them the same weight.
