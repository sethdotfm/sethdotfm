# sethwilliams site

Astro, static output. `npm run dev` serves on 4321.

- Product facts live in PRODUCT.md, visual decisions in DESIGN.md. The landing page's direction contract is `.impeccable/surfaces/src-pages-index-astro.md`.
- `src/content/site.ts` holds the intro and contact links. Every value there is a placeholder until Seth replaces it; keep the `PLACEHOLDER` notes until then.
- The S mark's path data is Seth's drawing. Never edit the curves. Only stroke width and color change.
- Stroke and serif weight share one axis: stroke = 1 + wght × 0.0808 (400 gives the drawn 33.33). The slider runs 100-1000 and starts at a random value each load; the serif clamps to its 200-900 axis. The formula appears in `global.css` and the slider script in `index.astro` and must stay in step.
- `npm run wordmark` regenerates `brand/wordmark*.svg` (outlined text), `brand/s-mark-512.png` and the favicons in `public/`. Rerun it after changing the mark, name, colors or lockup spacing.
