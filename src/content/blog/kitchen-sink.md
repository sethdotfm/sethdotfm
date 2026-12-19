---
# Reference post: every element the blog styles. Unlisted, so it stays off /blog; open it at /blog/kitchen-sink.
title: Every Markdown feature in one post
date: 2026-12-05
tags: [markdown, test, layout]
summary: A dummy post that uses every element the blog styles, so the layout can be checked in one place.
unlisted: true
written: ai
---

This is a dummy post. It exists to show how each Markdown element looks on the page. The words are filler, so read the shapes, not the sentences.

A paragraph can hold **strong text**, *emphasis*, ~~struck text~~, `inline code`, a [primary link](https://astro.build) and a footnote.[^1] Long URLs wrap instead of running off the column:

https://example.com/a/very/long/path/that/would/otherwise/overflow/the/reading/column

![A fjord between rocky cliffs under a cloudy blue sky](https://picsum.photos/id/1015/1600/900)

## Headings

The post title is the top heading. Inside a post, `##` starts a section and `###` a subsection.

### A third-level heading

#### A fourth-level heading

Body text continues after each heading at the same size and measure.

## Video

Raw HTML passes through, so a YouTube embed is a plain iframe. The `youtube-nocookie.com` host sets no cookies until the reader presses play.

<figure class="embed">
  <iframe src="https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ" title="Big Buck Bunny, Blender Foundation" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>
  <figcaption>Big Buck Bunny, Blender Foundation, CC BY 3.0.</figcaption>
</figure>

## Lists

- An unordered item
- Another item, long enough to wrap onto a second line so the hanging indent shows
  - A nested item
  - Another nested item
- A last item

1. First step
2. Second step
3. Third step

- [x] A finished task
- [ ] An open task
- [ ] Another open task

## Quotes

> A blockquote sits behind a single hairline. It is for words someone else wrote.
>
> It can run to more than one paragraph.

## Code

Fenced code gets Shiki highlighting in light and dark themes.

```ts
// Stroke and serif weight share one axis.
export function strokeFor(wght: number): number {
  return 1 + wght * 0.0808;
}

console.log(strokeFor(400)); // 33.32
```

```bash
npm run dev
```

## Tables

| Weight | Stroke | Use                |
| -----: | -----: | :----------------- |
|    200 |   17.2 | lightest slider end |
|    400 |   33.3 | drawn default      |
|    800 |   65.6 | heaviest slider end |

## Figures

<figure>
  <img src="https://picsum.photos/id/1043/1600/1000" alt="Granite cliffs above a pine forest and a still river" loading="lazy" />
  <figcaption>A figure with a caption, written as raw HTML.</figcaption>
</figure>

## Other inline elements

Press <kbd>j</kbd> and <kbd>k</kbd> to move between posts. H<sub>2</sub>O and E = mc<sup>2</sup> use raw HTML tags.

<details>
  <summary>A disclosure</summary>
  <p>Hidden text that opens on click.</p>
</details>

---

The rule above is a thematic break.

[^1]: Footnotes collect at the end of the post, with a link back to where they were cited.
