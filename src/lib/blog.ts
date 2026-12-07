import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

const WPM = 230;

/** Minutes to read, from the Markdown source. Code counts at half weight, since readers skim it. */
export function readingMinutes(body = ''): number {
  let code = 0;
  const prose = body
    .replace(/```[\s\S]*?```/g, (block) => ((code += words(block)), ' '))
    .replace(/<[^>]+>/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|-]/g, ' ');
  return Math.max(1, Math.round((words(prose) + code / 2) / WPM));
}

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog', (p) => import.meta.env.DEV || !p.data.draft);
  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const longDate = (d: Date) =>
  d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
