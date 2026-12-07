---
name: Seth Williams
description: A specimen sheet for one glyph, Seth's handwritten S, on cool paper with forest green and hairline rules.
colors:
  paper: "#F2F2EE"
  ink: "#1C211E"
  forest: "#2D4B39"
  forest-deep: "#163824"
  stone: "#636963"
  rule: "#CFD2CE"
typography:
  display:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "clamp(3rem, 7.2vw, 6rem)"
    fontWeight: 400
    lineHeight: 0.98
    letterSpacing: "-0.025em"
  wordmark:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "1.25rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Hanken Grotesk Variable, Hanken Grotesk, system-ui, sans-serif"
    fontSize: "clamp(1.125rem, 1.4vw, 1.3rem)"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Hanken Grotesk Variable, Hanken Grotesk, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
spacing:
  gutter: "clamp(1.25rem, 4vw, 3.5rem)"
  row: "0.7rem"
  section: "clamp(3rem, 8vw, 6rem)"
rounded:
  focus: "2px"
components:
  link:
    textColor: "{colors.forest}"
  link-hover:
    textColor: "{colors.forest-deep}"
  contact-row:
    textColor: "{colors.ink}"
    padding: "0.7rem 0"
  contact-icon:
    textColor: "{colors.stone}"
    size: 1.125rem
  contact-link:
    textColor: "{colors.forest}"
  lockup-mark:
    textColor: "{colors.forest}"
    height: "2rem"
---

# Design system: Seth Williams

## Overview

**Creative North Star: "The Specimen Sheet"**

The page treats Seth's S as a type specimen. The glyph is large, drawn in forest green,. One weight slider thickens the mark and the serif name together, so the mark and the wordmark read as one family. Paper, ink and hairlines carry everything else.

The system is flat and quiet. There are no cards, shadows or filled panels. Structure comes from hairline rules, type size and white space. Green marks only the S, the slider and links, so it stays rare.

The mark is Seth's own drawing. The system exists to show it, never to restyle it.

**Key characteristics:**
- Cool off-white paper, near-black ink, one forest green.
- Serif for the name, sans for everything else.
- One shared weight axis drives stroke and serif weight.
- Hairline rules instead of boxes.
- The S writes itself once on load.

## Colors

A cool, nearly neutral paper and ink pair with one deep green. Values are authored in OKLCH in `src/styles/global.css`; the hex values here are the portable equivalents.

### Primary
- **Forest** (#2D4B39, oklch(0.385 0.062 155)): the S mark, the slider track and thumb, links, text selection background, focus ring, `accent-color`.
- **Forest deep** (#163824, oklch(0.31 0.055 155)): link hover only.

### Neutral
- **Paper** (#F2F2EE, oklch(0.958 0.004 125)): page ground, `theme-color`, favicon tile, slider thumb border.
- **Ink** (#1C211E, oklch(0.235 0.008 155)): body text, the lockup name.
- **Stone** (#636963, oklch(0.5 0.012 150)): labels, captions, section titles. Never for body copy.
- **Rule** (#CFD2CE, oklch(0.86 0.006 140)): every hairline, and the resting underline on contact links.

### Named rules
**The Green Is Rare Rule.** Forest appears on the mark, the slider and links. Do not use it for headings, backgrounds, buttons or decoration.

**The Hairline Only Rule.** Separation is a 1px rule in the rule color. No fills, no shadows, no boxes.

## Typography

**Display and wordmark:** Source Serif 4 Variable, with Georgia as fallback.
**Text and labels:** Hanken Grotesk Variable, with system-ui as fallback.

**Character:** A bookish serif for the name against a plain grotesk for everything functional. The serif's weight axis is the one that moves.

### Hierarchy
- **Display** (serif, wght from `--w`, default 400, clamp(3rem, 7.2vw, 6rem), line-height 0.98, tracking -0.025em): the h1 "Seth Williams". Balanced wrapping.
- **Wordmark** (serif, 500): the lockup name in `brand/wordmark.svg`. Fixed at 500, it does not follow the slider.
- **Body** (sans, 400, 1.45): the intro, justified with auto hyphens. It is 48ch wide on desktop and 30ch on phones, where justified lines stretch least, and its size follows the column (container units) so the breaks stay the same at every width. Re-measure both if the intro changes.
- **About** (serif, 400, clamp(1.25rem, 1.7vw, 1.5rem), 1.125rem on phones, ink, line-height 1.45, justified, hyphenated at build time with soft hyphens (`hyphens: manual`) and each line's first letter nudged so its ink sits on the left edge, max 38rem, centered on wide screens): the paragraph in its own section below a full-width hairline under the hero. Serif so it reads as the page's second voice after the name.
- **Section title** (serif, 500, clamp(1.75rem, 2.6vw, 2.25rem), ink, tracking -0.015em): heads the about section, left-aligned over the paragraph.
- **Label** (sans, 400, 0.875rem, stone): section titles at weight 600, footer.
- **Readout** (sans, 600 for values, 0.75rem to 0.875rem, tabular figures, stone for names and ink for values): slider ends, weight and stroke numbers, weight captions. Values sit in a fixed-width `output` (2.2em) so digits do not shift.

### The shared weight axis
One custom property, `--w`, holds a wght value from 200 to 800, inside Source Serif 4's 200-900 axis. Each page load picks a random value and eases there from 200 over 500ms (CSS `ease`); reduced motion jumps straight to it, and touching the slider stops the run. The h1 uses it as `font-weight`. The mark uses it through `--stroke`.

**Stroke = 1 + wght × 0.0808**, in mark viewBox units. 400 gives 33.4, close to the drawn 33.33. 200 gives 17, 800 gives 66. The formula lives in `global.css` and the slider script in `index.astro`; keep them in step.

Above a stroke of about 45 the inner side of the lower bend folds into a sharp cusp. The large mark runs through a blur-and-threshold filter (`smooth` on `SMark`) that rounds it: blur stdDeviation is stroke × 0.07, then a steep alpha ramp. The path data stays untouched.

### Named rules
**The One Axis Rule.** Mark stroke and serif weight change together or not at all. Do not add a second slider or tie either to a different value.

**The Sans Carries Function Rule.** Anything that is a label, number or control is Hanken Grotesk. The serif is only for names.

## Layout

A 12-column grid with the page gutter as column gap (clamp(1.25rem, 4vw, 3.5rem), also the side padding). The hero fills the viewport (min-height 100svh minus 5rem). There is no header; the h1 is the first thing on the page. The footer is one centered line, items centered vertically. The intro takes columns 1 to 6 (max 36rem). The specimen takes columns 7 to 12, at most 74svh tall and 46rem.

At 960px and below the grid collapses to one column and the name breaks onto two lines. The S leaves the flow and sits behind the text as a pale figure (forest mixed 13% into paper), anchored top right and running off the right edge. The slider turns horizontal and follows the contacts. The about section stays below its rule.

The landing page has no header mark: the large S already carries the identity. Pages without the large mark use the full lockup in a header.

Spacing is loose and vertical. Contact rows pad 0.7rem top and bottom. Sections are separated by clamp(3rem, 8vw, 6rem).

## Elevation & depth

Flat. Nothing has a shadow. Depth comes from size and from one hairline rule above each list. The only layering is the slider thumb, which has a paper ring and a 1px forest outline.

**The Flat Rule.** Do not add box-shadow, blur or elevation to any element.

## Shapes

Geometry is round and hand-drawn only where Seth drew it. The mark uses round caps and round joins. The slider thumb is a circle (1.125rem). Everything else is rectilinear with no corner radius; the only radius is 2px on the focus ring. The slider track is a 1px line, vertical on desktop.

### The S mark
- **Path data is never edited.** Two paths, copied from `brand/s-mark.svg`. Only stroke width and color change. Color is `currentColor`, almost always forest.
- **Round caps and joins**, fill none, `pathLength="1"` on each path so the write-on animation works.
- **Two viewBoxes.** `tight` (186 404 194 318) fits the default 33.33 stroke and is used in the lockup. `specimen` (158 376 250 374) leaves room for strokes up to 82 (more than the 66 the slider reaches) and is used for the large mark. Use specimen anywhere stroke can vary.
- **Lockup proportions.** Mark height is 1.6 times the name size (2rem against 1.25rem). Gap is 0.48 times the name size (0.6rem). Name is serif at wght 500. `scripts/build-wordmark.mjs` encodes the same ratios for `brand/wordmark.svg`; keep them in step.
- **Favicon.** A paper (#F2F2EE) tile with corner radius about 22% of the side, the mark in forest (#2D4B39) at stroke 52, which is heavier than the page default so it holds at 16px. Regenerate with `npm run wordmark`.

## Components

Components are plain elements with rules and type, not boxes.

### Links
- Forest text, 1px underline offset 0.22em. Hover goes to forest deep with a 2px underline.
- Intro links are forest at weight 600 with no underline; hover fades them to ink and fades in a 1px underline over 340ms. They never wrap.
- Contact links are ink at weight 600 with no underline; hover fades them to forest over 340ms, still without an underline. The icon sits inside the link and turns forest with it. All three look the same; email is first.
- Secondary links (`class="quiet"` in site.ts) keep the text color and weight, with a 1px dotted underline in stone. Hover turns them forest. Use them for things worth following but not worth highlighting, like a blog post.

### Contact list
- A hairline above and below each row. Two columns: a 2.5rem column holding an 18px filled icon in stone (envelope, GitHub, LinkedIn; the icon carries the accessible name), then the link. Icons are filled shapes, no strokes.

### Weight slider
- A vertical 1px forest line with a 1.125rem forest circle thumb, a paper ring and a 1px forest outline. Ends labeled 800 (top) and 200 (bottom). Turns horizontal at 960px and below.
- Double-click resets to 400. The thumb scales to 1.2 while pressed. Focus uses the global 2px forest ring.

### Focus
- 2px forest outline, 4px offset (2px on the slider), 2px radius. Do not remove it.

### Motion
- **Write-on.** On load the S draws along its path: 1100ms, delay 150ms, ease-out `cubic-bezier(0.16, 1, 0.3, 1)`. The top serif stroke draws after, 420ms starting at 1000ms. Only the large specimen mark does this.
- **Reduced motion.** The animation lives inside `prefers-reduced-motion: no-preference`. With reduced motion the mark shows fully drawn and nothing animates.
- The slider thumb scale uses the same ease-out at 160ms. Nothing else moves.

## Do's and Don'ts

### Do:
- **Do** keep the S path data exactly as drawn and vary only stroke width and color.
- **Do** derive stroke from `--w` with 1 + wght × 0.0808 wherever the mark and serif share a weight.
- **Do** use hairline rules in the rule color to separate content.
- **Do** keep green to the mark, the slider and links.
- **Do** use Hanken Grotesk with tabular figures for any number, label or control.
- **Do** put the large mark and the name in the same row on wide screens and stack them under 960px.
- **Do** gate any new motion behind `prefers-reduced-motion: no-preference` with a finished static state.

### Don't:
- **Don't** redraw, round off or recolor the S beyond forest and ink.
- **Don't** use cards, shadows, filled panels or rounded containers.
- **Don't** set body copy or headings in stone or forest.
- **Don't** center a name over a stack of links; the hero is asymmetric on purpose.
- **Don't** add decorative imagery, gradients or icons.

## Extending to portfolio and blog

- Use the full lockup in the header on pages whose h1 is not the name. Keep the 12-column grid, the gutter and the 960px breakpoint.
- Page titles are serif at display weight 400 and size down from the hero clamp. Article text is Source Serif 4 at 400 in ink, 65ch to 70ch wide; navigation, dates, tags and metadata are Hanken Grotesk in stone.
- Lists of posts or projects are rows between hairlines, like the contact list: a stone label (date or type) in a left column, a forest link on the right. No cards, no thumbnails in boxes.
- Any new specimen of the mark uses the specimen viewBox. Link color rules stay the same.
- Do not link to sections that do not exist yet. Placeholder copy stays labeled until Seth replaces it.
- The slider is for the landing page. Other pages show the mark at the default stroke.
