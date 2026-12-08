import { fuzzy, quote, type FuzzyHit, type Quote } from '../fuzzy';
import { closestTo, req } from './dom';
import type { Row, Rows } from './rows';

/** Closing waits this long, so a tap on a result in the open list lands before the list hides. */
const BLUR_MS = 150;
/** A body match adds this to a title match's score, so it breaks ties. */
const BODY_BONUS = 0.5;

interface Options {
  side: HTMLElement;
  input: HTMLInputElement;
  list: HTMLOListElement;
  empty: HTMLElement;
  rows: Rows;
  text: Record<string, string[]>;
  current: () => number;
  go: (i: number) => void;
}

function highlight(el: Element, text: string, hits: number[]) {
  const at = new Set(hits.filter((i) => i < text.length));
  el.replaceChildren(
    ...[...text].map((ch, i) => {
      if (!at.has(i)) return document.createTextNode(ch);
      const m = document.createElement('mark');
      m.textContent = ch;
      return m;
    }),
  );
  el.normalize();
}

export function createSearch({ side, input, list, empty, rows, text, current, go }: Options) {
  const toggle = req<HTMLButtonElement>(side, '.search-toggle');
  const pills = [...side.querySelectorAll<HTMLButtonElement>('.pill')];
  // The pressed pill's tag, lowercase; empty when none is pressed. It narrows the text query.
  let tag = '';
  const tagsOf = (row: Row): string[] => {
    try {
      return JSON.parse(row.card.dataset.tags ?? '[]');
    } catch {
      return [];
    }
  };
  // The row Enter opens. Arrows move it and open each post on the way.
  let cursor: Row | undefined;
  const setCursor = (row?: Row) => {
    cursor?.card.removeAttribute('data-cursor');
    cursor = row;
    cursor?.card.setAttribute('data-cursor', '');
  };

  // `open` shows the result list on phones; `searching` expands the icon into the field.
  const open = (on: boolean) => side.classList.toggle('open', on);
  const searching = (on: boolean) => {
    side.classList.toggle('searching', on);
    toggle.setAttribute('aria-expanded', String(on));
    input.tabIndex = on ? 0 : -1;
  };
  const focus = () => {
    searching(true);
    input.focus();
    input.select();
  };

  // An empty query matches every row with score 0, so the list returns to its original order.
  const match = (q: string, row: Row) => {
    if (tag && !tagsOf(row).includes(tag)) return { row, hit: null, said: null };
    const head: FuzzyHit | null = q ? fuzzy(q, row.card.dataset.hay ?? '') : { score: 0, hits: [] };
    const said: Quote | null = q ? quote(q, text[row.id] ?? []) : null;
    const hit = head || said ? { score: (head?.score ?? 0) + (said ? BODY_BONUS : 0), hits: head?.hits ?? [] } : null;
    return { row, hit, said };
  };

  const filter = () => {
    const q = input.value.trim().toLowerCase();
    // A title, tag or date match outranks a body-only one. The sort is stable.
    const ranked = rows.all.map((row) => match(q, row)).sort((a, b) => (b.hit?.score ?? -Infinity) - (a.hit?.score ?? -Infinity));
    for (const { row, hit, said } of ranked) {
      row.li.hidden = !hit;
      highlight(req(row.card, '.card-title'), row.card.dataset.title ?? '', hit?.hits ?? []);
      const line = req<HTMLElement>(row.card, '.card-quote');
      line.hidden = !said;
      if (said) highlight(line, said.text, said.hits);
      list.append(row.li);
    }
    empty.hidden = ranked.some((r) => r.hit);
    // A cleared query keeps the current post's row in view rather than jumping to the top.
    if (q || tag) list.scrollTop = 0;
    else {
      const row = rows.ofPost(current());
      if (row) rows.reveal(row);
    }
    setCursor(q ? ranked.find((r) => r.hit)?.row : undefined);
  };

  const clear = () => {
    input.value = '';
    filter();
  };

  const pressTag = (t: string) => {
    tag = t;
    for (const p of pills) p.setAttribute('aria-pressed', String(p.dataset.filter === tag));
  };
  const setTag = (t: string) => (pressTag(t), filter());
  for (const p of pills) p.addEventListener('click', () => setTag(p.dataset.filter === tag ? '' : (p.dataset.filter ?? '')));

  toggle.addEventListener('click', () => {
    if (side.classList.contains('searching') && !input.value) return searching(false);
    focus();
  });
  input.addEventListener('input', () => (filter(), open(true)));
  input.addEventListener('focus', () => (searching(true), open(true)));
  // When focus leaves the sidebar the list closes and an empty field folds back into the icon.
  const settle = () =>
    setTimeout(() => {
      if (side.contains(document.activeElement) && document.activeElement !== toggle) return;
      open(false);
      if (!input.value) searching(false);
    }, BLUR_MS);
  input.addEventListener('blur', settle);
  for (const p of pills) p.addEventListener('blur', settle);

  list.addEventListener('click', (e) => {
    const row = rows.byId.get(closestTo<HTMLElement>(e, '.card')?.dataset.id ?? '');
    // A row outside the feed is a plain link to its post's own page.
    if (!row || e.metaKey || e.ctrlKey || e.shiftKey || row.post === undefined) return;
    e.preventDefault();
    go(row.post);
    input.blur();
    open(false);
  });

  const keys = (e: KeyboardEvent) => {
    // Cmd or Ctrl with j/k (vim) or n/p (emacs). Cmd-N would open a window, so n/p stay Ctrl only.
    const key = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    const down = e.key === 'ArrowDown' || (mod && key === 'j') || (e.ctrlKey && key === 'n');
    const up = e.key === 'ArrowUp' || (mod && key === 'k') || (e.ctrlKey && key === 'p');
    if (down || up) {
      e.preventDefault();
      const shown = rows.shown();
      if (!shown.length) return;
      const at = cursor ? shown.indexOf(cursor) : shown.findIndex((r) => r.post === current());
      const next = shown[Math.max(0, Math.min(shown.length - 1, at + (down ? 1 : -1)))];
      setCursor(next);
      if (next.post !== undefined) go(next.post);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // The list click handler leaves a row outside the feed alone, so the browser follows its link.
      if (cursor) {
        if (cursor.post === undefined) return cursor.card.click();
        go(cursor.post);
      }
      input.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (input.value) clear();
      else input.blur();
    }
  };

  return {
    focus,
    clear,
    keys,
    /** Shows a post tag's posts: its pill when it has one, otherwise a text query. */
    showTag(t: string) {
      const key = t.toLowerCase();
      if (pills.some((p) => p.dataset.filter === key)) {
        input.value = '';
        setTag(key);
        input.focus();
        return;
      }
      pressTag('');
      input.value = t;
      filter();
      input.focus();
    },
  };
}
