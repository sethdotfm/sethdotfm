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
  }),
});

export const collections = { blog };
