import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

const WPM = 230;

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** One Markdown strip for reading time and search quotes, so they cannot drift. `blocks` are the
    prose paragraphs as plain text: raw HTML, comments, tables, footnotes, rules and list or heading
    markers dropped, link and image syntax reduced to its text. `codeWords` counts fenced code. */
function plainText(body: string) {
  let codeWords = 0;
  // Inline code is parked behind private-use placeholders so no later strip touches its text.
  const spans: string[] = [];
  const blocks = body
    .replace(/```[\s\S]*?```/g, (block) => ((codeWords += words(block)), '\n\n'))
    .replace(/`([^`\n]+)`/g, (_, code) => `\uE000${spans.push(code) - 1}\uE001`)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // Only real tags: `a < b > c` has a space after `<`, so it stays.
    .replace(/<\/?[A-Za-z][^>]*>|<![^>]*>/g, ' ')
    .split(/\n\s*\n/)
    .filter((block) => !/^\s*\|/.test(block))
    .map((block) =>
      block
        .replace(/^\[\^[^\]]+\]:\s*/gm, '')
        .replace(/\[\^[^\]]+\]/g, '')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+(\[[ x]\]\s+)?/gm, '')
        .replace(/[*~]/g, '')
        // Underscores only at word edges, so snake_case survives.
        .replace(/(?<![A-Za-z0-9])_+(?=\S)|(?<=\S)_+(?![A-Za-z0-9])/g, '')
        .replace(/\uE000(\d+)\uE001/g, (_, i) => spans[+i])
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

/** A post's read-aloud recording and where its word timings live, checked at build time so a
    missing file fails the build instead of a silent player. */
export function recording(post: Post) {
  const src = post.data.audio;
  if (!src) return undefined;
  const words = `/audio/${post.id}.words.json`;
  const file = join(process.cwd(), 'public', words);
  if (!existsSync(file)) {
    throw new Error(`Post "${post.id}" has audio but no public${words}. Run: npm run align -- ${post.id} <recording>`);
  }
  if (!/^https?:\/\//.test(src) && !existsSync(join(process.cwd(), 'public', src))) {
    throw new Error(`Post "${post.id}" names audio ${src}, which is not in public/.`);
  }
  const { duration }: { duration: unknown } = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof duration !== 'number') throw new Error(`public${words} has no duration. Rerun: npm run align -- ${post.id} <recording>`);
  return { src, words, duration };
}

export type Recording = NonNullable<ReturnType<typeof recording>>;
