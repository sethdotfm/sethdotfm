import { getCollection, type CollectionEntry } from 'astro:content';

export type Credit = CollectionEntry<'credits'>;

export async function getCredits(): Promise<Credit[]> {
  const credits = await getCollection('credits', (c) => import.meta.env.DEV || !c.data.draft);
  return credits.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

/** "Since Nov 2025" for an ongoing credit's start. */
export const since = (d: Date) => `Since ${d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}`;

export const PINS_PER_YEAR = 3;

/** Credits grouped by year, newest first: the sections of the page and the folders of the index.
 *  Pinned credits lead their year; the rest keep the input's order. */
export function byYear(credits: Credit[]) {
  const years = new Map<number, Credit[]>();
  for (const c of credits) {
    const y = c.data.date.getUTCFullYear();
    years.set(y, [...(years.get(y) ?? []), c]);
  }
  return [...years].map(([year, items]) => {
    const pinned = items.filter((c) => c.data.pinned);
    if (pinned.length > PINS_PER_YEAR) {
      const ids = pinned.map((c) => c.id).join(', ');
      throw new Error(`Credits: ${year} has ${pinned.length} pinned (${ids}). The limit is ${PINS_PER_YEAR} per year.`);
    }
    return { year, items: [...pinned, ...items.filter((c) => !c.data.pinned)] };
  });
}

/** Credits that ran at or belong to an ongoing credit (their `venue` or `under` is its id), newest first. */
export const relatedTo = (all: Credit[], id: string) => all.filter((c) => c.data.venue === id || c.data.under === id);

/** "1 related credit", "3 related credits"; empty for none. */
export const relatedCount = (n: number) => (n ? `${n} related ${n === 1 ? 'credit' : 'credits'}` : '');

export const linkLabel = { linkedin: 'LinkedIn', post: 'Blog post', video: 'Video', web: 'Link' } as const;
