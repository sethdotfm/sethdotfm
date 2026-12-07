import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

const WPM = 230;

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** One Markdown strip for reading time and search quotes, so they cannot drift. `blocks` are the
    prose paragraphs as plain text: raw HTML, comments, tables, footnotes, rules and list or heading
    markers dropped, link and image syntax reduced to its text. `codeWords` counts fenced code. */
function plainText(body: string) {
  let codeWords = 0;
  const blocks = body
    .replace(/```[\s\S]*?```/g, (block) => ((codeWords += words(block)), '\n\n'))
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
    .filter((block) => !/^-{3,}$/.test(block));
  return { blocks, codeWords };
}

/** Minutes to read, from the Markdown source. Code counts at half weight, since readers skim it. */
export function readingMinutes(body = ''): number {
  const { blocks, codeWords } = plainText(body);
  return Math.max(1, Math.round((words(blocks.join(' ')) + codeWords / 2) / WPM));
}

/** The post's prose as plain sentences, for search quotes. */
export function sentences(body = ''): string[] {
  return plainText(body)
    .blocks.flatMap((block) => block.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/))
    .filter((line) => line.length > 1);
}

export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog', (p) => import.meta.env.DEV || !p.data.draft);
  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const longDate = (d: Date) =>
  d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
