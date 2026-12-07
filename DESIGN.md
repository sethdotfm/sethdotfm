---
name: Seth Williams
description: A specimen sheet for one glyph, Seth's handwritten S, on cool paper with forest green and hairline rules.
colors:
  paper: "#F0F2EF"
  ink: "#1B1F1C"
  forest: "#264D35"
  stone: "#5F6560"
  rule: "#CFD2CE"
  paper-dark: "#111311"
  ink-dark: "#E7E8E5"
  forest-dark: "#8BC09C"
  stone-dark: "#9AA09B"
  rule-dark: "#333733"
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
    fontSize: "clamp(0.9375rem, 100cqi / 27.2, 1.3rem)"
    fontWeight: 400
    lineHeight: 1.45
  contact:
    fontFamily: "Hanken Grotesk Variable, Hanken Grotesk, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  label:
    fontFamily: "Hanken Grotesk Variable, Hanken Grotesk, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  readout:
    fontFamily: "Hanken Grotesk Variable, Hanken Grotesk, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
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
    textColor: "{colors.ink}"
  contact-row:
    textColor: "{colors.ink}"
    padding: "0.7rem 0"
  contact-icon:
    textColor: "{colors.stone}"
    size: 1.375rem
  contact-link:
    textColor: "{colors.ink}"
    typography: "{typography.contact}"
  contact-link-hover:
    textColor: "{colors.forest}"
  quiet-link:
    textColor: "{colors.ink}"
  effects-slider-thumb:
    backgroundColor: "{colors.paper}"
    rounded: "50%"
    size: "0.875rem"
  lockup-mark:
    textColor: "{colors.forest}"
    height: "2rem"
---

# Design system: Seth Williams

## Overview

**Creative North Star: "The Specimen Sheet"**

The page treats Seth's S as a type specimen. The glyph is large and drawn in forest green. One weight slider thickens the mark and the serif name together, so the mark and the wordmark read as one family. Paper, ink and hairlines carry everything else.

The system is flat and quiet. There are no cards, shadows or filled panels. Structure comes from hairline rules, type size and white space. Green marks only the S, the slider and links, so it stays rare.

The mark is Seth's own drawing. The system exists to show it, never to restyle it.

**Key characteristics:**
- Cool off-white paper, near-black ink, one forest green.
- Serif for the name, sans for everything else.
- One shared weight axis drives stroke and serif weight.
- Hairline rules instead of boxes.
- The S writes itself once on load.
- A hidden effects slider restyles the whole page, from a dark theme to a 3D orbit.

## Colors

A cool, nearly neutral paper and ink pair with one deep green. Values are authored in OKLCH in `src/styles/global.css`; the hex values here are the portable equivalents.

### Primary
- **Forest** (#264D35, oklch(0.385 0.062 155)): the S mark, the slider track and thumb, links, text selection background, focus ring, `accent-color`.

### Neutral
- **Paper** (#F0F2EF, oklch(0.958 0.004 125)): page ground, `theme-color`, favicon tile, slider thumb border.
- **Ink** (#1B1F1C, oklch(0.235 0.008 155)): body text, the lockup name.
- **Stone** (#5F6560, oklch(0.5 0.012 150)): contact icons, slider end labels, effect ticks, the quiet link's dotted underline. Never for body copy.
- **Rule** (#CFD2CE, oklch(0.86 0.006 140)): every hairline and the effects slider track.

### Dark
The dark effect stop (and a dark system setting on load) swaps the same five roles in `src/styles/fx.css`. Forest lifts to a pale sage so the mark and links hold contrast on near-black.
- **Paper dark** (oklch(0.185 0.006 155)), **Ink dark** (oklch(0.93 0.004 125)), **Forest dark** (oklch(0.76 0.075 155)), **Stone dark** (oklch(0.7 0.01 150)), **Rule dark** (oklch(0.33 0.008 150)).

### Named rules
**The Green Is Rare Rule.** Forest appears on the mark, the slider and links. Do not use it for headings, backgrounds, buttons or decoration. Effect stops are play modes and may borrow it, as the floating runes do.

**The Hairline Only Rule.** Separation is a 1px rule in the rule color. No fills, no shadows, no boxes.

## Typography

**Display and wordmark:** Source Serif 4 Variable, with Georgia as fallback.
**Text and labels:** Hanken Grotesk Variable, with system-ui as fallback.

**Character:** A bookish serif for the name against a plain grotesk for everything functional. The serif's weight axis is the one that moves.

### Hierarchy
- **Display** (serif, wght from `--w`, default 400, clamp(3rem, 7.2vw, 6rem), line-height 0.98, tracking -0.025em): the h1 "Seth Williams". Balanced wrapping.
- **Wordmark** (serif, 500): the lockup name in `brand/wordmark.svg`. Fixed at 500, it does not follow the slider.
- **Body** (sans, 400, 1.45): the intro, justified with auto hyphens. It is 48ch wide on desktop and 30ch on phones, where justified lines stretch least, and its size follows the column (container units) so the breaks stay the same at every width. Re-measure both if the intro changes.
- **Contact** (sans, 600, 1rem, ink): the contact rows.
- **Label** (sans, 400, 0.875rem, stone): reserved for metadata on future pages; the landing page has none.
- **Readout** (sans, 400, 0.75rem, tabular figures, stone): the 200 and 800 slider end labels.

### The shared weight axis
One custom property, `--w`, holds a wght value from 200 to 800, inside Source Serif 4's 200-900 axis. Each page load picks a random value and eases there from 200 over 500ms (CSS `ease`); reduced motion jumps straight to it, and touching the slider stops the run. The h1 uses it as `font-weight`. The mark uses it through `--stroke`.

**Stroke = 1 + wght × 0.0808**, in mark viewBox units. 400 gives 33.4, close to the drawn 33.33. 200 gives 17, 800 gives 66. The formula lives only in `global.css`; scripts read the computed `--stroke`.

Above a stroke of about 45 the inner side of the lower bend folds into a sharp cusp. The large mark runs through a blur-and-threshold filter (`smooth` on `SMark`) that rounds it: blur stdDeviation is stroke × 0.07, then a steep alpha ramp. The path data stays untouched.

### Named rules
**The One Axis Rule.** Mark stroke and serif weight change together or not at all. Do not add a second slider or tie either to a different value.

**The Sans Carries Function Rule.** Anything that is a label, number or control is Hanken Grotesk. The serif is only for names.

## Layout

A 12-column grid with the page gutter as column gap (clamp(1.25rem, 4vw, 3.5rem), also the side padding). The grid is at most 80rem wide plus the gutters, and centered, so on large monitors the two columns stay close together. The page is one screen: body is a 100svh flex column and the hero fills the viewport and centers its content, so nothing scrolls unless the content is taller than the viewport (phones). There is no header; the h1 is the first thing on the page. The intro takes columns 1 to 6 (max 36rem). The specimen takes columns 7 to 12, at most 74svh tall and 46rem.

At 960px and below the grid collapses to one column and the name breaks onto two lines. The S leaves the flow and sits behind the text as a pale figure (forest mixed 13% into paper), centered across the column. The slider turns horizontal and follows the contacts. The gaps, the name and the intro size shrink with viewport height so phones down to 548px tall fit on one screen. Short landscape screens (520px tall or less) keep the side-by-side layout with tighter type and gaps, since stacked they can't fit one screen.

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
- **Favicon.** A paper (#F0F2EF) tile with corner radius about 22% of the side, the mark in forest (#264D35) at stroke 52, which is heavier than the page default so it holds at 16px. Regenerate with `npm run wordmark`.

## Components

Components are plain elements with rules and type, not boxes.

### Links
- The global `a` rule is the primary link: forest, weight 600, never wraps, with a 1px underline (offset 0.22em) that is transparent at rest. Hover fades the color to ink and the underline in over 340ms.
- Contact links change three things: ink text, no underline at any time, and the row layout. Hover fades them to forest over 340ms. The icon sits inside the link and turns forest with it. All three look the same; email is first.
- Secondary links (`quiet: true` on an intro part in site.ts, class `quiet` in CSS) keep the text color and weight, wrap normally, and show a 1px dotted underline in stone. Hover turns them forest with a solid-color underline. Use them for things worth following but not worth highlighting, like a blog post.

### Contact list
- A hairline above and below each row. Two columns: a 2.5rem column holding a 22px (1.375rem) filled icon in stone (envelope, GitHub, LinkedIn; the icon carries the accessible name), then the link. Icons are filled shapes, no strokes.

### Weight slider
- A vertical 1px forest line with a 1.125rem forest circle thumb, a paper ring and a 1px forest outline. Ends labeled 800 (top) and 200 (bottom). Turns horizontal at 960px and below.
- Double-click resets to 400. The thumb scales to 1.2 while pressed. Focus uses the global 2px forest ring.

### Effects slider
- Deliberately unlabeled on screen (its accessible name is "Effects"). A 1px rule-colored track under the mark with a 0.875rem paper thumb outlined in forest, which fills forest on hover. Stone dots below mark each stop.
- Stops: none, pixel, dark, mirror, split, runes, scatter, orbit. The none stop lands somewhere new on each load; a dark system setting opens on dark, and the browser's theme color follows the dark stop. Each stop toggles `fx-<name>` on `<html>`; the list lives in `src/scripts/effect-list.ts`.
- Effects never touch either slider, so a visitor can always slide back.

### Focus
- 2px forest outline, 4px offset, 2px radius. The weight slider uses a 2px offset and contact rows 0, so the ring sits between the hairlines. A focused contact row also turns forest, like hover. Do not remove the ring.

### Motion
- **Write-on.** On load the S draws along its path: 1100ms, delay 150ms, ease-out `cubic-bezier(0.16, 1, 0.3, 1)`. The top serif stroke draws after, 520ms starting at 1000ms, eased in and out (`cubic-bezier(0.4, 0, 0.2, 1)`) because the short stroke would otherwise land in one frame. It crosses the main stroke, which hides more of it at heavy weights, so `src/scripts/serif-stroke.ts` retimes it at the current weight to hurry through the hidden part. Only the large specimen mark does this.
- **Reduced motion.** The animation lives inside `prefers-reduced-motion: no-preference`. With reduced motion the mark shows fully drawn and nothing animates.
- **Font gate.** The name, intro, contacts and slider labels stay hidden until both fonts load (at most 1.5s), so fallback fonts never flash. The S's write-on is paused until then, and the weight intro waits for it.
- **Weight intro.** The weight eases from 200 to the random start over 500ms.
- **Links.** Color and underline fade over 340ms with the same ease-out.
- The slider thumb scale uses the same ease-out at 160ms. Effects bring their own motion; split, runes, orbit's coast and the scatter and mirror transitions respect reduced motion. Scatter still moves letters away from the pointer, since the visitor drives it.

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
- **Don't** add decorative imagery or gradients. Icons only label a function, as the contact icons do: filled 24-unit shapes in stone, no strokes.

## Extending to portfolio and blog

- Use the full lockup in the header on pages whose h1 is not the name. Keep the 12-column grid, the gutter and the 960px breakpoint.
- Page titles are serif at display weight 400 and size down from the hero clamp. Article text is Source Serif 4 at 400 in ink, 65ch to 70ch wide; navigation, dates, tags and metadata are Hanken Grotesk in stone.
- Lists of posts or projects are rows between hairlines, like the contact list: a stone label (date or type) in a left column, a link on the right. No cards, no thumbnails in boxes.
- Any new specimen of the mark uses the specimen viewBox. Link color rules stay the same.
- Do not link to sections that do not exist yet. Placeholder copy stays labeled until Seth replaces it.
- The slider is for the landing page. Other pages show the mark at the default stroke.
