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

/** The post's prose as plain sentences, for search quotes. Code, tables, raw HTML and footnote
    markers are dropped; link and image syntax keeps its text. */
export function sentences(body = ''): string[] {
  return body
    .replace(/```[\s\S]*?```/g, '\n\n')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .split(/\n\s*\n/)
    .filter((block) => !/^\s*\|/.test(block))
    .map((block) =>
      block
        .replace(/^\[\^[^\]]+\]:\s*/gm, '')
        .replace(/\[\^[^\]]+\]/g, '')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+(\[[ x]\]\s+)?/gm, '')
        .replace(/[*_`~]/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .flatMap((block) => block.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/))
    .filter((line) => line.length > 1 && !/^-{3,}$/.test(line));
}

export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog', (p) => import.meta.env.DEV || !p.data.draft);
  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const longDate = (d: Date) =>
  d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
