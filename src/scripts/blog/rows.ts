import { req } from './dom';

export interface Row {
  id: string;
  li: HTMLLIElement;
  card: HTMLElement;
  /** Index into the feed's posts. Absent for a card whose post isn't in the feed (an unlisted post's own page). */
  post?: number;
}

export type Listed = Row & { post: number };
export const isListed = (r: Row): r is Listed => r.post !== undefined;

export function buildRows(list: HTMLOListElement, posts: HTMLElement[]) {
  const index = new Map(posts.map((p, i) => [p.id, i]));
  const all = [...list.querySelectorAll<HTMLLIElement>(':scope > li')].map((li): Row => {
    const card = req<HTMLElement>(li, '.card');
    const id = card.dataset.id ?? '';
    return { id, li, card, post: index.get(id) };
  });
  const byId = new Map(all.map((r) => [r.id, r]));
  const byLi = new Map<Element, Row>(all.map((r) => [r.li, r]));
  return {
    all,
    byId,
    /** Rows that have a post in the feed. */
    listed: all.filter(isListed),
    /** Undefined for a post with no row of its own. */
    ofPost: (i: number) => (posts[i] ? byId.get(posts[i].id) : undefined),
    /** In list order, which is rank order while a search is active. */
    shown: () => [...list.children].flatMap((li) => byLi.get(li) ?? []).filter((r) => !r.li.hidden),
    reveal({ li }: Row) {
      if (li.hidden || !list.offsetParent) return;
      const top = li.offsetTop - list.offsetTop;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (top + li.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + li.offsetHeight - list.clientHeight;
    },
  };
}

export type Rows = ReturnType<typeof buildRows>;
