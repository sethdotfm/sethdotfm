import { getCollection, type CollectionEntry } from 'astro:content';

export type Credit = CollectionEntry<'credits'>;

export async function getCredits(): Promise<Credit[]> {
  const credits = await getCollection('credits', (c) => import.meta.env.DEV || !c.data.draft);
  return credits.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

/** "Since Nov 2025" for an ongoing credit's start. */
export const since = (d: Date) => `Since ${d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}`;

/** Credits grouped by year, newest first: the sections of the page and the folders of the index. */
export function byYear(credits: Credit[]) {
  const years = new Map<number, Credit[]>();
  for (const c of credits) {
    const y = c.data.date.getUTCFullYear();
    years.set(y, [...(years.get(y) ?? []), c]);
  }
  return [...years].map(([year, items]) => ({ year, items }));
}

/** Credits that ran at an ongoing credit (their `venue` is its id), newest first. */
export const relatedTo = (all: Credit[], id: string) => all.filter((c) => c.data.venue === id);

/** "1 related credit", "3 related credits"; empty for none. */
export const relatedCount = (n: number) => (n ? `${n} related ${n === 1 ? 'credit' : 'credits'}` : '');

export const linkLabel = { linkedin: 'LinkedIn', post: 'Blog post', video: 'Video', web: 'Link' } as const;
