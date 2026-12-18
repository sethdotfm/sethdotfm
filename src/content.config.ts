import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    summary: z.string().optional(),
    // Drafts build in dev only.
    draft: z.boolean().default(false),
    // Unlisted posts stay out of /blog and search; each has its own page at /blog/<id>.
    unlisted: z.boolean().default(false),
    // A recording of the post read aloud: a path under public/ or a full URL. Its word timings
    // live at public/audio/<post id>.words.json (`npm run align`).
    audio: z.string().optional(),
    // How much AI wrote: the badge in the spec strip (DESIGN.md, AI badges). Unset shows none.
    written: z.enum(['hand', 'with-ai', 'ai']).optional(),
  }),
});

// One project Seth can talk about per file; the file name is the id and URL hash on /credits, and an
// ongoing credit's page at /credits/<id>.
const credits = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/credits' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      role: z.string(),
      // Who it was for.
      org: z.string().optional(),
      // Where it ran: another credit's id (an ongoing credit, whose page then lists this one) or plain text.
      venue: z.string().optional(),
      // An ongoing credit's id this work belongs to, though it ran elsewhere; its page then lists this one.
      under: z.string().optional(),
      // Sorts the page, newest first; the page shows only the year. For an ongoing credit, its start.
      date: z.coerce.date(),
      // Leads its year with a pin icon. At most 3 per year; byYear in src/lib/credits.ts fails the build past that.
      pinned: z.boolean().default(false),
      // Long-running work (a studio, a lab) gets a card above the years and its own page.
      ongoing: z.boolean().default(false),
      // One line for an ongoing credit's card and the dek of its page.
      summary: z.string().optional(),
      // The src is a file next to the entry. Without one the page draws a labeled stand-in.
      image: z.object({ src: image().optional(), alt: z.string(), caption: z.string().optional() }).optional(),
      // A muted loop that plays like a GIF; the files live in public/, so src and poster are site paths.
      video: z.object({ src: z.string(), poster: z.string(), alt: z.string(), caption: z.string().optional() }).optional(),
      // A YouTube video id. Without one the page draws a labeled stand-in.
      youtube: z.object({ id: z.string().optional(), title: z.string() }).optional(),
      // Seth's own aside, shown in the notes column.
      note: z.string().optional(),
      quote: z.object({ text: z.string(), who: z.string() }).optional(),
      links: z
        .array(z.object({ kind: z.enum(['linkedin', 'post', 'video', 'web']), label: z.string(), href: z.string().optional() }))
        .default([]),
      // Drafts build in dev only.
      draft: z.boolean().default(false),
    }),
});

export const collections = { blog, credits };
