import { getCollection, type CollectionEntry } from 'astro:content';

export type Credit = CollectionEntry<'credits'>;

export async function getCredits(): Promise<Credit[]> {
  const credits = await getCollection('credits', (c) => import.meta.env.DEV || !c.data.draft);
  return credits.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

/** Credits grouped by year, newest first: the sections of the page and the folders of the index. */
export function byYear(credits: Credit[]) {
  const years = new Map<number, Credit[]>();
  for (const c of credits) {
    const y = c.data.date.getUTCFullYear();
    years.set(y, [...(years.get(y) ?? []), c]);
  }
  return [...years].map(([year, items]) => ({ year, items }));
}

export const linkLabel = { linkedin: 'LinkedIn', post: 'Blog post', video: 'Video', web: 'Link' } as const;
