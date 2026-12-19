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
  alert: "#AF3E30"
  alert-dark: "#F58D7C"
  caution: "#AD7300"
  note: "#5FB8F2"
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
    fontSize: "0.875rem"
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
  post-title:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "clamp(2.5rem, 5vw, 4.25rem)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.025em"
  turn-title:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "clamp(1.5rem, 2.6vw, 2rem)"
    fontWeight: 400
    lineHeight: 1.1
  blog-name:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "1.375rem"
    fontWeight: 400
    lineHeight: 1.1
  article-lede:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "1.3125rem"
    fontWeight: 400
    lineHeight: 1.5
  article:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.7
  article-h2:
    fontFamily: "Hanken Grotesk Variable, Hanken Grotesk, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.2
  article-h3:
    fontFamily: "Hanken Grotesk Variable, Hanken Grotesk, system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 600
    lineHeight: 1.3
  caption:
    fontFamily: "Hanken Grotesk Variable, Hanken Grotesk, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
  code:
    fontFamily: "ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.6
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
    padding: "0.45rem 0"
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

The system is flat and quiet. There are no shadows or filled panels, and the only cards are the hairline frames of ongoing work on Credits. Structure comes from hairline rules, type size and white space. Green marks only the S, the slider and links, so it stays rare.

The mark is Seth's own drawing. The system exists to show it, never to restyle it.

**Key characteristics:**
- Cool off-white paper, near-black ink, one forest green.
- Serif for the name, sans for everything else.
- One shared weight axis drives stroke and serif weight.
- Hairline rules instead of boxes.
- The S writes itself once on load.
- A hidden effects slider restyles the whole page, from flipping light and dark to a 3D orbit.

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
A dark system setting swaps the same five roles in `src/styles/fx.css` (`fx-dark` on `<html>`), under every effect, and the landing page's invert stop shows the other scheme. Forest lifts to a pale sage so the mark and links hold contrast on near-black.
- **Paper dark** (oklch(0.185 0.006 155)), **Ink dark** (oklch(0.93 0.004 125)), **Forest dark** (oklch(0.76 0.075 155)), **Stone dark** (oklch(0.7 0.01 150)), **Rule dark** (oklch(0.33 0.008 150)).

### Signals
Only the dev editor and its preview use these, for its own state; no published page shows them. Tokens are in `global.css` (`--alert`, `--caution`, `--note`), with the dark alert in `fx.css`.
- **Alert** (#AF3E30, oklch(0.52 0.15 30); dark #F58D7C, oklch(0.75 0.13 30)): error text, a removed diff line's tint, words a recording dropped.
- **Caution** (#AD7300, oklch(0.6 0.13 75)): the wavy underline under words a recording read differently.
- **Note** (#5FB8F2, oklch(0.75 0.12 240)): the tint behind words a recording added.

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
- **Contact** (sans, 600, 0.875rem, ink): the contact rows, a step below the intro so its links lead.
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

A 12-column grid with the page gutter as column gap (clamp(1.25rem, 4vw, 3.5rem), also the side padding). The grid is at most 80rem wide plus the gutters, and centered, so on large monitors the two columns stay close together. The page is one screen: body is a 100svh flex column and the hero fills the viewport and centers its content, so nothing scrolls unless the content is taller than the viewport. Phones scroll. There is no header; the h1 is the first thing on the page. The intro takes columns 1 to 6 (max 36rem). The specimen takes columns 7 to 12, at most 74svh tall and 46rem.

At 960px and below the grid collapses to one column and the name breaks onto two lines. The S leaves the flow and sits behind the text as a pale figure (forest mixed 13% into paper), centered across the column. The slider turns horizontal and follows the contacts. The gaps, the name and the intro size shrink with viewport height. Phones may scroll when the content is taller than the screen. Short landscape screens (520px tall or less) keep the side-by-side layout with tighter type and gaps, since stacked they can't fit one screen.

There is no footer. A row of page links (`pages` in site.ts, only Blog for now) sits 1.25rem under the intro, in the primary link style at 1.125rem with 2rem between them, and the contact list sits 1.5rem under that.

The landing page has no header mark: the large S already carries the identity. Pages without the large mark use the full lockup in a header.

Spacing is loose and vertical. Contact rows pad 0.45rem top and bottom. Sections are separated by clamp(3rem, 8vw, 6rem).

## Elevation & depth

Flat. Nothing has a shadow. Depth comes from size and from one hairline rule above each list. The only layering is the slider thumb, which has a paper ring and a 1px forest outline.

**The Flat Rule.** Do not add box-shadow, blur or elevation to any element.

## Shapes

Geometry is round and hand-drawn only where Seth drew it. The mark uses round caps and round joins. The slider thumb is a circle (1.125rem). Everything else is rectilinear with no corner radius, apart from the 2px focus ring and the blog's tag filter pills. The slider track is a 1px line, vertical on desktop.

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

### Tag filter pills
- The blog's filters (`.pill`, list in `src/content/tags.ts`). A filter isn't a link, so it gets its own shape: a fully rounded 1px rule outline, sans 0.8125rem in stone. Hover turns the text ink and the outline stone. Pressed turns both forest. This is the one exception to the rectilinear rule and to keeping forest off buttons.
- Tags inside a post stay quiet links (dotted underline) even though clicking one presses its pill.

### Contact list
- A hairline above and below each row. Two columns: a 2.5rem column holding a 22px (1.375rem) filled icon in stone (envelope, GitHub, LinkedIn; the icon carries the accessible name), then the link. Icons are filled shapes, no strokes.

### Weight slider
- A vertical 1px forest line with a 1.125rem forest circle thumb, a paper ring and a 1px forest outline. Ends labeled 800 (top) and 200 (bottom). Turns horizontal at 960px and below.
- Double-click resets to 400. The thumb scales to 1.2 while pressed. Focus uses the global 2px forest ring.

### Effects slider
- Deliberately unlabeled on screen (its accessible name is "Effects"). A 1px rule-colored track under the mark with a 0.875rem paper thumb outlined in forest, which fills forest on hover. Stone dots below mark each stop.
- Stops: none, pixel, invert, mirror, split, runes, scatter, orbit. The none stop lands somewhere new on each load. Every stop follows the system's light or dark scheme, live; invert flips it (its accessible value reads Dark or Light), and the browser's theme color follows. A scheme change under a running effect restarts it with the new colors. Each stop toggles `fx-<name>` on `<html>`; the list lives in `src/scripts/effect-list.ts`.
- Effects never touch either slider, so a visitor can always slide back.

### Focus
- 2px forest outline, 4px offset, 2px radius. The weight slider uses a 2px offset and contact rows 0, so the ring sits between the hairlines. A focused contact row also turns forest, like hover. Do not remove the ring.

### AI badges
- Shields-style badges in `brand/ai-badge/` that say how a post or project was written: by hand, with AI, by AI. Flat is 20px (Hanken 600, 11px); large is 28px (Hanken 700, 10px caps, 1px tracking). `npm run ai-badges` (`scripts/build-ai-badges.mjs`) writes all six with the text outlined, to `brand/ai-badge/` and to `public/badges/` (served at `https://seth.fm/badges/`, the URL READMEs and PRs elsewhere use).
- **Green is the hand, the grid is the machine.** The value half is forest (#264D35) by hand and with AI, ink (#1B1F1C) by AI; the label half is #3A3F3B, a badge-only grey. A 1px grid (paper at 20%, 4px cells flat, 7px large) covers the machine's share: none by hand, the value half with AI, the whole badge by AI.
- **The S follows the same rule.** Drawn from the path at stroke 40 by hand and with AI. By AI it's a hand-set bitmap (8×12 flat, 11×17 large) with one cell per pixel, because a sampled one smears to grey at 12px. The bitmaps stand for the mark; they are not a redraw of it.
- **AAA.** Text (#F0F2EF) on the fills is 9.55:1 on grey, 8.50:1 on forest and 14.81:1 on ink. A grid line under a letter drops that to 5.04:1 on forest, so every gridded word carries a 2px halo of its section's fill (`paint-order: stroke`), and the bitmap S sits on a plain plate. No grid pixel touches a letter at 1× or 2×. Narrower halos left a stray pixel or two at some sizes.
- Square corners, no gradient or gloss, unlike shields.io's default.
- **On posts.** A post's `written` front matter puts the flat badge in the spec strip after Reading, sitting on the values' line. Its `Written` label is visually hidden because the badge says it. The badge links to `/blog/ai-policy`, which explains the three states.

### Motion
- **Write-on.** On load the S draws along its path: 1100ms, delay 150ms, ease-out `cubic-bezier(0.16, 1, 0.3, 1)`. The top serif stroke draws after, 520ms starting at 1000ms, eased in and out (`cubic-bezier(0.4, 0, 0.2, 1)`) because the short stroke would otherwise land in one frame. It crosses the main stroke, which hides more of it at heavy weights, so `src/scripts/serif-stroke.ts` retimes it at the current weight to hurry through the hidden part. Only the large specimen mark does this.
- **Reduced motion.** The animation lives inside `prefers-reduced-motion: no-preference`. With reduced motion the mark shows fully drawn and nothing animates.
- **Font gate.** The name, intro, contacts and slider labels stay hidden until both fonts load (at most 1.5s), so fallback fonts never flash. The S's write-on is paused until then, and the weight intro waits for it.
- **Weight intro.** The weight eases from 200 to the random start over 500ms.
- **Links.** Color and underline fade over 340ms with the same ease-out.
- The slider thumb scale uses the same ease-out at 160ms. Effects bring their own motion; split, runes, orbit's coast and the scatter and mirror transitions respect reduced motion. Scatter still moves letters away from the pointer, since the visitor drives it.

## Blog

`/blog` is titled "Frequency Modulation". All posts are on one page, but only one shows at a time, and each is at least a screen tall. Each post's id is its file name, and the URL hash names the open post. The sidebar sits at the window's left edge. The post column is the text measure wide and centered on the window when it fits beside the sidebar; otherwise it starts right of the sidebar.

- **Masthead.** At the top of the sidebar: the S at 2.75rem (links home), beside "Frequency Modulation" (blog-name) and "By Seth Williams" in label stone, with the name as a link home in ink, no underline, forest on hover.
- **Search.** A filled 24-unit magnifier in stone (forest on hover) at the foot of the sidebar, out of the way of the masthead and the list. Clicking it, `/` or Cmd-K grows it rightward into the search field over 420ms (ease-out); the icon turns forest and the field gets a hairline underline that turns forest on focus. An empty field folds back into the icon when it loses focus or on Esc. On phones the icon sits at the right end of the top bar instead and grows leftward over the masthead, which fades and slides 0.75rem left. Reduced motion swaps instantly.
- **Sidebar.** Sticky and full height, separated from the post by a full-height 1px rule. Under the masthead, one row per post with a hairline above the list and below each row, like the contact list. A row has the ISO date (readout) with the reading time at its right end, the title (sans 500, ink, forest when open, hovered or under the search cursor), then the tags (readout) separated by space, without dots. There is no key legend on screen. The rows stay unboxed (The Hairline Only Rule).
- **Reading progress.** A 3px line over each row's bottom hairline shows how far that post has been scrolled. The open post's line is forest and follows the scroll; other posts keep the furthest point reached, in stone.
- **Turning posts.** The foot of each post is the turn: a hairline, "Next" and "Keep scrolling" in readout, and the next (older) post's title (turn-title). Scrolling on past the end fills the turn from the left with forest, over a paper copy of its text. When it is full, the next post opens at its top (see Changing posts). Stopping drains the fill. Scrolling up past the top does the same for the previous (newer) post: its turn slides down from above the screen and the post moves down with it. Wheel momentum that reaches an edge doesn't count; a pull starts after a short pause there. Touch, the turn itself (a link) and, at an edge, the arrow, page and space keys work too. Tabbing to the hidden previous turn shows it as a full pull would.
- **Changing posts.** Every way of opening another post (the turn, `j`/`k`, the arrows, `gg`/`G`, search, the list) moves the feed alone like a page scroll: the open post and the new one travel one screen together over 760ms on an ease-in-out curve (cubic-bezier(0.65, 0, 0.35, 1)), with no fade. Toward an older post both move up; toward a newer one both move down. The old post starts where it was scrolled, and only the new post's first screen travels. A press during a turn finishes it at once and runs the next turn from there in 380ms; keys step from the post being opened, so quick presses never repeat or skip. The sidebar stays on top and crossfades its current row over 320ms. Embeds hide for the turn, since a cross-origin iframe that was hidden stalls the snapshot. Browsers without view transitions get a plain rise of the new post (3rem, 860ms). Reduced motion swaps instantly.
- **Search.** Fuzzy over title, tags and date: each typed word must appear in order, with runs and word starts ranked higher. Matched title letters turn forest and bold. The post text is searched too, literally: a post with a sentence holding every typed word of two or more letters shows that sentence as a quote under its row (serif italic, stone, about 120 characters around the match, matched words forest and upright). Title, tag and date matches rank above body-only ones. Ties keep date order.
- **Keys.** `j` and `k` (or the left and right arrows) open the next or previous post among the visible rows. `gg` and `G` open the newest and oldest, `d` and `u` scroll half a screen over 480ms, easing in and out (a press mid-scroll extends it; the wheel or a touch takes over). Footnote refs and back-links glide the same way to their target, landing it a third of the way down, over 480 to 900ms by distance, `/` or Cmd-K focuses search, and Esc clears it. In the field, the up and down arrows, Cmd or Ctrl with `j` and `k`, and Ctrl-N, Ctrl-P move the cursor and open each post on the way, and Enter closes the field.
- **Post header.** The title (post-title, the page's h1; the blog name in the masthead is plain text, at most 15em wide so long titles break into a block), its first line level with the masthead across the rule. Under it, 1rem down, the post's `summary` as a dek (article-lede size, ink) when the front matter has one; a post with a dek drops the lede style from its first paragraph. Then the spec strip, on the text measure (`--measure`, 43rem) so the header and body share a right edge: facts between a hairline above and below, each a readout label over an ink value, separated by 2.25rem of space rather than dividers. No. (the post's number counting from the oldest, two digits), Published and Reading sit left; Tags sit at the right end. Tags wear the quiet link's dotted underline and fill the search; block padding makes each a 24px tap target. On phones Tags drop to their own line, left-aligned.
- **Prose** (`src/styles/prose.css`). The article role in a 43rem column (`--measure`), about 78 characters a line. The first paragraph is the lede (article-lede), ragged right. Other paragraphs are justified with automatic hyphens, like the landing intro, from 40rem up; narrower columns stay ragged right and unhyphenated to avoid wide gaps. Quotes, lists and captions stay ragged. Headings are sans: `##` (article-h2) opens a section under a hairline with 3.5rem above, `###` (article-h3) and `####` (1rem) step down in size and space. Images, figures, embeds, code and tables take the full measure with 2.25rem above and below. Markdown images load lazily (a Sätteri hast plugin in `src/lib/markdown-plugins.mjs`, raw HTML included) and hold a 16:9 box until they load. Code blocks are a hairline box on the page ground with Shiki's github-light and github-dark colors, except comments, which take stone, and light-theme keywords (#cf222e) and variables (#953800), darkened so they pass 4.5:1. Tables are sans with tabular figures and hairline rows. Blockquotes hang off a 1px forest line. Reading time counts prose at 230 words a minute and code at half weight.
- **Dark.** The page follows the system setting with the landing page's `fx-dark` colors.
- **Phones (960px and below).** No side rule. The masthead row, with the search icon, is a bar at the top of the page with a hairline below it that turns forest while the field has focus. It scrolls away with the page rather than staying stuck. Pulling for the previous post slides the bar up and fades it while the turn takes its place at the top. The post list opens under the bar while searching.
- **Without JavaScript** every post shows, one after another, separated by a hairline.
- **Unlisted posts** (`unlisted: true`) get a page of their own at `/blog/<id>`: the same layout with that post alone in the feed, no number in its spec strip, no turns, and the sidebar listing the published posts. With no published posts, `/blog` says "No posts yet." in stone.

## Credits

`/credits` is the portfolio: one entry per project, newest first, grouped by year. Long-running work (a studio, a lab) is marked `ongoing` and kept out of the years: it gets a card at the top and its own page, so its growing write-up never pushes the shows down. Entries are Markdown in `src/content/credits` (AGENTS.md has the fields).

- **Ongoing cards.** Under the dek, an "Ongoing" heading styled like the year headings a step smaller (serif, 1.75 to 2.25rem, hairline below), two to a row up to 56rem and stacked at 960px and below. A card is a 1px rule frame on paper, square, no fill or shadow, and the whole card links to the credit's page: the title (serif 1.5rem), the role (sans 700 caps, 0.08em tracking), the one-line `summary` (serif 1rem), then "Since Mon YYYY" and the related credit count ("1 related credit", left out at none) in stone. On hover or keyboard focus the frame and title turn forest. The card text is regular weight and wraps, overriding the global single-line, semibold link style.
- **Index.** A sticky, full-height rail at the window's left edge behind a 1px rule, like the blog's sidebar. The lockup sits at its top and links home. Under it each year is a folder: the year (sans 600, 0.75rem, stone, ink while one of its entries is being read), then its projects (sans 0.9375rem, ink, forest on hover and while being read) hanging off a 1px rule spine, indented 0.9rem.
- **Reading progress.** Each project's stretch of the spine fills top to bottom with a 2px line as its entry's top passes a third of the way down the window. The entry being read is forest; finished ones stay stone. The page's end fills them all and makes the last entry current. After a jump the entry jumped to stays current, even when it is too short to reach the reading line, until the reader scrolls by hand (wheel, touch, scrollbar or a native scroll key).
- **Keys.** As on the blog: `j`/`k` or the side arrows step to the next or previous entry, `G` goes to the last and `gg` to the top, `d`/`u` glide half a screen. Quick presses step on from the entry being glided to. `gg` needs both presses within 500ms with no other key between.
- **Jumps.** Clicking a year or project glides there with the blog's eased scroll (`src/scripts/blog/glide.ts`: ease in and out, 480 to 900ms by distance) and lands it 24px from the top. Reduced motion jumps, and the index's color change is instant. Cmd-, Ctrl-, Shift-, Alt- and middle-clicks keep the browser's own behavior.
- **CV.** Under the lockup, above the index, between hairlines: "Curriculum vitae" (readout, stone), "View CV" (primary link), "Download PDF" (quiet link), and an optional "Updated" date. The values live in `site.ts`.
- **Entries.** Each year opens with its number (serif, clamp(2.25rem, 4vw, 3.5rem)) over a hairline. An entry has the title (serif, clamp(1.75rem, 3vw, 2.5rem)), a byline with the role (sans 700 caps, 0.08em tracking) and the org in stone, the Markdown write-up as body prose (no lede), then the image or YouTube embed at the column's width. Notes sit in a right margin (clamp(12rem, 20vw, 19rem)) reserved by the entry's padding; the text column beside it is at most 43rem, and nothing in it is narrower, so every aside lands on the same margin edge. Each aside floats into it level with the spot it was written at in the write-up, as a sidenote; one that would overlap an earlier aside drops below it. The front matter group floats by the title: Seth's note (serif 1rem), the quote (italic, hanging off a 1px forest line, attribution in caption stone), then references as hairline rows with a stone kind label (LinkedIn, Blog post, Video, Link) and a quiet link.
- **Venues.** A show whose `venue` is an ongoing credit's id names it in the byline as a quiet link to that credit's page.
- **Project pages.** `/credits/<id>` for each ongoing credit, in the same frame. The rail has the lockup, a "← Credits" link, then the write-up's `##` sections and "Related credits" as the index, with the same spine, reading progress, jumps and keys (each section runs from its heading to the next). The column holds the full entry: the title at the Credits heading's size, the `summary` as the dek, the byline with "Since", the write-up with its margin asides and `##` sections, the image or video, and the front matter notes beside the title. "Related credits" closes the page under a hairline: sans 600 heading, then hairline rows of year and a quiet link to the show on `/credits`.
- **Stand-ins.** An image or video without a file draws a 16:9 box in the prose image placeholder tint, labeled in stone.
- **Phones (960px and below).** The rail becomes a sticky bar across the top, paper behind it and a hairline below: the lockup, "← Credits" on a project page, and an "Index" toggle (dotted underline) at the right. The toggle opens a panel under the bar with the CV links, then the index, its rows 44px tall; picking a project closes it, and so does Esc. Jumps land below the bar. Asides drop into the text where they were written, between hairlines, and the front matter group closes the entry.

## CV

`/cv` is the resume, and its PDF goes to applicant tracking systems, so the layout is one column in reading order with no tables, grids, icons, images or content in headers and footers. Content lives in `src/content/cv.ts`.

- **Screen.** A top bar with the lockup (home), a quiet "Credits" link and a primary "Download PDF" link over a hairline. The document is a 43rem column centered on the window: the name (serif, clamp(2.5rem, 7vw, 4rem)), the headline, and the contact list (readout labels in stone, then plain values; email and LinkedIn written out as links). Sections (Summary, Experience, Skills, Selected Projects, Education, optional Certifications) open under a hairline with a serif h2. An entry has a sans 600 title with its dates (readout, tabular figures, stone) at the right, a stone line with company and location, and plain bullets. Dates read "Mon YYYY – Present".
- **Print.** US Letter, 0.6in margins, ink on white in any system theme, 10.5pt. The bar hides. Fonts switch to Georgia and Arial so the PDF embeds real TrueType fonts instead of Type 3 copies of the variable web fonts. Bullets are a real bullet character, not a list marker. Entries do not break across pages, and headings stay with what follows.
- **Phones.** The same column; the bar's links wrap under the lockup if they do not fit and are 44px tall.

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
- **Don't** use shadows, filled panels or rounded containers, or cards beyond the hairline-framed ongoing cards on Credits.
- **Don't** set body copy or headings in stone or forest.
- **Don't** center a name over a stack of links; the hero is asymmetric on purpose.
- **Don't** add decorative imagery or gradients. Icons only label a function, as the contact icons do: filled 24-unit shapes in stone, no strokes.

## Extending to portfolio and blog

- The blog (see Blog above) follows these rules.
- Use the full lockup in the header on pages whose h1 is not the name. Keep the 12-column grid, the gutter and the 960px breakpoint.
- Page titles are serif at display weight 400 and size down from the hero clamp. Article text is Source Serif 4 at 400 in ink, 65ch to 70ch wide; navigation, dates, tags and metadata are Hanken Grotesk in stone.
- Lists of posts or projects are rows between hairlines, like the contact list: a stone label (date or type) in a left column, a link on the right. No cards, no thumbnails in boxes.
- Any new specimen of the mark uses the specimen viewBox. Link color rules stay the same.
- Do not link to sections that do not exist yet. Placeholder copy stays labeled until Seth replaces it.
- The slider is for the landing page. Other pages show the mark at the default stroke.
