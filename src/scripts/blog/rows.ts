export interface Row {
  id: string;
  li: HTMLLIElement;
  card: HTMLElement;
  /** Index into the feed's posts, or -1 for a card whose post isn't in the feed (an unlisted post's own page). */
  post: number;
}

export function buildRows(list: HTMLOListElement, posts: HTMLElement[]) {
  const index = new Map(posts.map((p, i) => [p.id, i]));
  const all = [...list.querySelectorAll<HTMLLIElement>(':scope > li')].map((li): Row => {
    const card = li.querySelector<HTMLElement>('.card')!;
    return { id: card.dataset.id!, li, card, post: index.get(card.dataset.id!) ?? -1 };
  });
  const byId = new Map(all.map((r) => [r.id, r]));
  const byLi = new Map<Element, Row>(all.map((r) => [r.li, r]));
  return {
    all,
    byId,
    /** Rows that have a post in the feed. */
    listed: all.filter((r) => r.post >= 0),
    /** Undefined for a post with no row of its own. */
    ofPost: (i: number) => byId.get(posts[i].id),
    /** In list order, which is rank order while a search is active. */
    shown: () => [...list.children].map((li) => byLi.get(li)!).filter((r) => !r.li.hidden),
    reveal({ li }: Row) {
      if (li.hidden || !list.offsetParent) return;
      const top = li.offsetTop - list.offsetTop;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (top + li.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + li.offsetHeight - list.clientHeight;
    },
  };
}

export type Rows = ReturnType<typeof buildRows>;
