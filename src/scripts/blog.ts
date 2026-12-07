import { fuzzy } from './fuzzy';

/** Two presses of g within this many ms make the vim `gg`. */
const CHORD_MS = 500;
/** Wheel travel, in px, past the end of a post that fills the turn button. */
const WHEEL_PULL = 520;
/** Finger travel, in px, past the end of a post that fills the turn button. */
const TOUCH_PULL = 160;
/** Wheel events this soon after reaching an edge are the scroll's own momentum, not a pull. */
const SETTLE_MS = 220;
/** Inputs are ignored this long after a turn, so trackpad momentum can't start the next one. */
const TURN_LOCK_MS = 1100;

type Dir = 1 | -1;

export function initBlog() {
  const input = document.getElementById('q') as HTMLInputElement;
  const list = document.getElementById('cards') as HTMLOListElement;
  const side = document.querySelector<HTMLElement>('.side')!;
  const feed = document.querySelector<HTMLElement>('.feed')!;
  const empty = side.querySelector<HTMLElement>('.empty')!;
  const posts = [...feed.querySelectorAll<HTMLElement>('.post')];
  const items = [...list.children] as HTMLLIElement[];
  const turns = { 1: feed.querySelector<HTMLAnchorElement>('.turn-next')!, [-1]: feed.querySelector<HTMLAnchorElement>('.turn-prev')! };
  if (!posts.length) return;

  scopeIds(posts);
  const cardOf = (i: number) => list.querySelector<HTMLElement>(`.card[data-id="${CSS.escape(posts[i].id)}"]`)!;
  const indexOf = (id: string) => posts.findIndex((p) => p.id === id);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const read = posts.map(() => 0);
  const baseTitle = document.title;

  let current = posts.findIndex((p) => p.classList.contains('is-shown'));
  if (current < 0) current = 0;

  // In list order, which is rank order while a search is active.
  const visible = () =>
    ([...list.children] as HTMLLIElement[]).filter((li) => !li.hidden).map((li) => indexOf(li.querySelector<HTMLElement>('.card')!.dataset.id!));

  const show = (i: number, from?: Dir) => {
    const prev = current;
    current = i;
    for (const [k, p] of posts.entries()) p.classList.toggle('is-shown', k === i);
    for (const card of list.querySelectorAll<HTMLElement>('.card')) card.setAttribute('aria-current', String(card.dataset.id === posts[i].id));
    keepInView(cardOf(i).parentElement as HTMLLIElement);
    for (const dir of [1, -1] as Dir[]) {
      const j = i + dir;
      const turn = turns[dir];
      turn.hidden = !posts[j];
      if (!posts[j]) continue;
      turn.href = `#${posts[j].id}`;
      for (const t of turn.querySelectorAll('.turn-title')) t.textContent = posts[j].dataset.title!;
    }
    setPull(0, 1);
    history.replaceState(null, '', `#${posts[i].id}`);
    document.title = `${posts[i].dataset.title} · ${baseTitle}`;
    if (prev !== i && from && !still.matches) {
      posts[i].animate(
        [
          { opacity: 0, transform: `translateY(${from * 3}rem)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 860, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
    }
  };

  // A turn to an older post slides the old one up and out and the new one up into place; a turn
  // to a newer post runs the other way, so the eye can follow the direction. The keyframes live in
  // the page's CSS (::view-transition-*). Without view transitions, show() plays a plain rise-in.
  const go = (i: number, from?: Dir) => {
    i = Math.max(0, Math.min(posts.length - 1, i));
    if (i === current) return void window.scrollTo({ top: 0, behavior: smooth() });
    const dir = from ?? (i > current ? 1 : -1);
    lockUntil = performance.now() + TURN_LOCK_MS;
    const swap = (rise?: Dir) => {
      show(i, rise);
      window.scrollTo({ top: 0, behavior: 'instant' });
      track();
    };
    if (still.matches || !document.startViewTransition) return swap(dir);
    const root = document.documentElement;
    root.dataset.turn = dir === 1 ? 'next' : 'prev';
    transition?.skipTransition();
    transition = document.startViewTransition(() => swap());
    transition.finished.finally(() => {
      transition = undefined;
      delete root.dataset.turn;
    });
  };
  let transition: ViewTransition | undefined;
  const smooth = (): ScrollBehavior => (still.matches ? 'instant' : 'smooth');

  const keepInView = (li: HTMLLIElement) => {
    if (li.hidden || !list.offsetParent) return;
    const top = li.offsetTop - list.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + li.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + li.offsetHeight - list.clientHeight;
  };

  // Next or previous among the posts the search leaves visible, in list order.
  const step = (dir: Dir) => {
    const order = visible();
    if (!order.length) return;
    const at = order.indexOf(current);
    if (at !== -1) return go(order[Math.max(0, Math.min(order.length - 1, at + dir))]);
    const sorted = [...order].sort((a, b) => a - b);
    go(dir === 1 ? (sorted.find((i) => i > current) ?? sorted.at(-1)!) : (sorted.findLast((i) => i < current) ?? sorted[0]));
  };

  // Reading progress of the shown post. Rows keep the furthest point reached.
  const track = () => {
    const room = document.documentElement.scrollHeight - innerHeight;
    const p = room > 4 ? Math.min(1, scrollY / room) : 1;
    read[current] = Math.max(read[current], p);
    for (const [i, r] of read.entries()) cardOf(i).style.setProperty('--p', String(i === current ? p : r));
    if (!atEdge(pullDir)) setPull(0, pullDir);
    if (atEdge(1) && !edgeAt[1]) edgeAt[1] = performance.now();
    if (atEdge(-1) && !edgeAt[-1]) edgeAt[-1] = performance.now();
    if (!atEdge(1)) edgeAt[1] = 0;
    if (!atEdge(-1)) edgeAt[-1] = 0;
  };
  let ticking = false;
  addEventListener('scroll', () => ticking || ((ticking = true), requestAnimationFrame(() => ((ticking = false), track()))), { passive: true });
  addEventListener('resize', track, { passive: true });

  // Pulling past either end of a post fills that end's turn button. A full button turns the page.
  let pull = 0;
  let pullDir: Dir = 1;
  let lockUntil = 0;
  let decay = 0;
  const edgeAt: Record<Dir, number> = { 1: 0, [-1]: 0 };
  const atEdge = (dir: Dir) =>
    !!posts[current + dir] &&
    (dir === 1 ? innerHeight + scrollY >= document.documentElement.scrollHeight - 2 : scrollY <= 0);

  function setPull(value: number, dir: Dir) {
    if (dir !== pullDir) turns[pullDir].style.setProperty('--fill', '0');
    pull = Math.max(0, Math.min(1, value));
    pullDir = dir;
    turns[dir].style.setProperty('--fill', String(pull));
    feed.style.setProperty('--pull-up', String(dir === -1 ? pull : 0));
  }

  const add = (amount: number, dir: Dir) => {
    if (performance.now() < lockUntil || side.classList.contains('open')) return;
    if (!atEdge(dir)) return;
    setPull((dir === pullDir ? pull : 0) + amount, dir);
    clearTimeout(decay);
    if (pull >= 1) return go(current + dir, dir);
    decay = window.setTimeout(release, 450);
  };

  // An unfinished pull drains back to empty.
  const release = () => {
    const tick = () => {
      if (pull <= 0 || performance.now() < lockUntil) return;
      setPull(pull - 0.025, pullDir);
      requestAnimationFrame(tick);
    };
    tick();
  };

  addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const dir: Dir = e.deltaY > 0 ? 1 : -1;
      const since = edgeAt[dir] ? performance.now() - edgeAt[dir] : 0;
      // Momentum that carried the page to the edge doesn't count. A pull starts after a pause.
      if (!atEdge(dir) || (since < SETTLE_MS && pull === 0)) return;
      const px = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
      add(px / WHEEL_PULL, dir);
    },
    { passive: true },
  );

  let touchY: number | null = null;
  addEventListener('touchstart', (e) => (touchY = e.touches[0].clientY), { passive: true });
  addEventListener(
    'touchmove',
    (e) => {
      if (touchY === null) return;
      const dy = touchY - e.touches[0].clientY;
      const dir: Dir = dy > 0 ? 1 : -1;
      if (!atEdge(dir)) return void (touchY = e.touches[0].clientY);
      if (performance.now() < lockUntil) return;
      clearTimeout(decay);
      setPull(Math.abs(dy) / TOUCH_PULL, dir);
      if (pull >= 1) (touchY = null), go(current + dir, dir);
    },
    { passive: true },
  );
  addEventListener('touchend', () => ((touchY = null), release()), { passive: true });

  for (const dir of [1, -1] as Dir[]) {
    turns[dir].addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      go(current + dir, dir);
    });
  }

  const filter = () => {
    const q = input.value.trim().toLowerCase();
    if (!q) {
      for (const li of items) {
        li.hidden = false;
        const card = li.querySelector<HTMLElement>('.card')!;
        card.querySelector('.card-title')!.textContent = card.dataset.title!;
        card.removeAttribute('data-cursor');
        list.append(li);
      }
      empty.hidden = true;
      return;
    }
    const hits = items
      .map((li) => {
        const card = li.querySelector<HTMLElement>('.card')!;
        return { li, card, hit: fuzzy(q, card.dataset.hay!) };
      })
      .sort((a, b) => (b.hit?.score ?? -Infinity) - (a.hit?.score ?? -Infinity));
    for (const { li, card, hit } of hits) {
      li.hidden = !hit;
      highlight(card.querySelector('.card-title')!, card.dataset.title!, hit?.hits ?? []);
      list.append(li);
    }
    empty.hidden = hits.some((h) => h.hit);
    list.scrollTop = 0;
    setCursor(hits.find((h) => h.hit)?.card);
  };

  // The search cursor: the row Enter opens. Arrows move it and open each post on the way.
  let cursor: HTMLElement | undefined;
  const setCursor = (card?: HTMLElement) => {
    cursor?.removeAttribute('data-cursor');
    cursor = card;
    cursor?.setAttribute('data-cursor', '');
  };

  // `open` shows the result list on phones; `searching` expands the icon into the field.
  const toggle = side.querySelector<HTMLButtonElement>('.search-toggle')!;
  const open = (on: boolean) => side.classList.toggle('open', on);
  const searching = (on: boolean) => {
    side.classList.toggle('searching', on);
    toggle.setAttribute('aria-expanded', String(on));
    input.tabIndex = on ? 0 : -1;
  };
  toggle.addEventListener('click', () => {
    if (side.classList.contains('searching') && !input.value) return searching(false);
    focusSearch();
  });
  input.addEventListener('input', () => (filter(), open(true)));
  input.addEventListener('focus', () => (searching(true), open(true)));
  // Closing waits, so a tap on a result in the open list lands before the list hides. An empty
  // field folds back into the icon.
  input.addEventListener('blur', () =>
    setTimeout(() => {
      if (side.contains(document.activeElement) && document.activeElement !== toggle) return;
      open(false);
      if (!input.value) searching(false);
    }, 150),
  );

  list.addEventListener('click', (e) => {
    const card = (e.target as Element).closest<HTMLElement>('.card');
    if (!card || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    go(indexOf(card.dataset.id!));
    input.blur();
    open(false);
  });

  feed.addEventListener('click', (e) => {
    const tag = (e.target as Element).closest<HTMLElement>('[data-tag]')?.dataset.tag;
    if (!tag) return;
    input.value = tag;
    filter();
    input.focus();
  });

  // A link to another post, or to an id inside one, opens that post.
  addEventListener('hashchange', () => openHash(true));
  const openHash = (jump: boolean) => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    const target = document.getElementById(id);
    const i = target ? posts.findIndex((p) => p.contains(target)) : -1;
    if (i < 0) return;
    if (i !== current) go(i);
    if (target !== posts[i] && jump) target!.scrollIntoView({ block: 'start', behavior: 'instant' });
  };

  let lastG = 0;
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && document.activeElement !== input) {
      e.preventDefault();
      return focusSearch();
    }
    if (e.target === input) return searchKeys(e);
    if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
    const act = keyAction(e);
    if (!act) return;
    e.preventDefault();
    act();
  });

  const keyAction = (e: KeyboardEvent): (() => void) | undefined => {
    switch (e.key) {
      case 'j':
      case 'ArrowRight':
        return () => step(1);
      case 'k':
      case 'ArrowLeft':
        return () => step(-1);
      case 'G':
        return () => go(visible().length ? Math.max(...visible()) : posts.length - 1);
      case 'g': {
        const now = e.timeStamp;
        if (now - lastG < CHORD_MS) return () => ((lastG = 0), go(visible().length ? Math.min(...visible()) : 0));
        lastG = now;
        return () => {};
      }
      case 'd':
        return () => scrollBy({ top: innerHeight / 2, behavior: smooth() });
      case 'u':
        return () => scrollBy({ top: -innerHeight / 2, behavior: smooth() });
      // At an end of the post, the scrolling keys pull the turn button a third of the way per press.
      case 'ArrowDown':
      case 'PageDown':
      case ' ':
        return atEdge(1) && !e.shiftKey ? () => add(0.34, 1) : undefined;
      case 'ArrowUp':
      case 'PageUp':
        return atEdge(-1) ? () => add(0.34, -1) : undefined;
      case '/':
        return focusSearch;
      case 'Escape':
        return input.value ? () => ((input.value = ''), filter()) : undefined;
    }
  };

  const focusSearch = () => {
    searching(true);
    input.focus();
    input.select();
  };

  const searchKeys = (e: KeyboardEvent) => {
    const down = e.key === 'ArrowDown' || (e.ctrlKey && (e.key === 'n' || e.key === 'j'));
    const up = e.key === 'ArrowUp' || (e.ctrlKey && (e.key === 'p' || e.key === 'k'));
    if (down || up) {
      e.preventDefault();
      const rows = ([...list.children] as HTMLLIElement[]).filter((li) => !li.hidden).map((li) => li.querySelector<HTMLElement>('.card')!);
      if (!rows.length) return;
      const at = cursor ? rows.indexOf(cursor) : rows.findIndex((c) => c.dataset.id === posts[current].id);
      const next = rows[Math.max(0, Math.min(rows.length - 1, at + (down ? 1 : -1)))];
      setCursor(next);
      go(indexOf(next.dataset.id!));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (cursor) go(indexOf(cursor.dataset.id!));
      input.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (input.value) (input.value = ''), filter();
      else input.blur();
    }
  };

  document.documentElement.classList.add('paged');
  show(current);
  openHash(true);
  track();
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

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

/** All posts share one page, so heading and footnote ids repeat across posts. Prefix them with the
    post id. Done here because Sätteri has no per-document id prefix. */
function scopeIds(posts: HTMLElement[]) {
  for (const post of posts) {
    const prose = post.querySelector('.prose');
    if (!prose) continue;
    const ids = new Set<string>();
    for (const el of prose.querySelectorAll<HTMLElement>('[id]')) {
      ids.add(el.id);
      el.id = `${post.id}--${el.id}`;
    }
    for (const a of prose.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
      const id = decodeURIComponent(a.getAttribute('href')!.slice(1));
      if (ids.has(id)) a.setAttribute('href', `#${post.id}--${id}`);
    }
    for (const el of prose.querySelectorAll('[aria-describedby]')) {
      const id = el.getAttribute('aria-describedby')!;
      if (ids.has(id)) el.setAttribute('aria-describedby', `${post.id}--${id}`);
    }
  }
}
