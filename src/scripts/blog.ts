import { DIRS, type Dir } from './blog/dir';
import { createGlide, GLIDE_MS } from './blog/glide';
import { createPull } from './blog/pull';
import { buildRows } from './blog/rows';
import { createSearch } from './blog/search';
import { createTurns } from './blog/turns';

/** Two presses of g within this many ms make the vim `gg`. */
const CHORD_MS = 500;
/** Length of the rise-in a turn plays when view transitions are unavailable. */
const RISE_MS = 860;
/** Distance, in rem, the rise-in starts below its resting place. */
const RISE_REM = 3;
/** Turn-button fill added per scrolling key press, so three presses turn the page. */
const KEY_PULL = 0.34;
/** A footnote jump takes at least GLIDE_MS, adds this much per px of travel, and stops at the cap. */
const FOOTNOTE_BASE_MS = 300;
const FOOTNOTE_PX_PER_MS = 4;
const FOOTNOTE_MAX_MS = 900;

export function initBlog() {
  const input = document.getElementById('q') as HTMLInputElement;
  const list = document.getElementById('cards') as HTMLOListElement;
  const side = document.querySelector<HTMLElement>('.side')!;
  const blog = side.parentElement!;
  // On phones the previous turn covers the top bar, so the layout needs the bar's height.
  new ResizeObserver(() => blog.style.setProperty('--bar-h', `${side.offsetHeight}px`)).observe(side);
  const feed = document.querySelector<HTMLElement>('.feed')!;
  const posts = [...feed.querySelectorAll<HTMLElement>('.post')];
  if (!posts.length) return;

  const text: Record<string, string[]> = JSON.parse(document.getElementById('post-text')?.textContent || '{}');
  const buttons = { 1: feed.querySelector<HTMLAnchorElement>('.turn-next')!, [-1]: feed.querySelector<HTMLAnchorElement>('.turn-prev')! };
  const rows = buildRows(list, posts);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const read = posts.map(() => 0);
  const baseTitle = document.title;
  let current = Math.max(0, posts.findIndex((p) => p.classList.contains('is-shown')));

  const glide = createGlide(still);
  const pull = createPull({
    turns: buttons,
    blog,
    hasPost: (dir) => !!posts[current + dir],
    blocked: () => side.classList.contains('open'),
  });

  const visible = () => rows.shown().filter((r) => r.post >= 0).map((r) => r.post);

  const show = (i: number, rise?: Dir) => {
    const prev = current;
    current = i;
    for (const [k, p] of posts.entries()) p.classList.toggle('is-shown', k === i);
    for (const r of rows.all) r.card.setAttribute('aria-current', String(r.post === i));
    for (const dir of DIRS) {
      const next = posts[i + dir];
      buttons[dir].hidden = !next;
      if (!next) continue;
      buttons[dir].href = `#${next.id}`;
      for (const t of buttons[dir].querySelectorAll('.turn-title')) t.textContent = next.dataset.title!;
    }
    pull.reset();
    const row = rows.ofPost(i);
    if (row) {
      rows.reveal(row);
      // The hash names a listed post; an unlisted post's own path already names it.
      history.replaceState(null, '', `#${posts[i].id}`);
    }
    document.title = `${posts[i].dataset.title} · ${baseTitle}`;
    if (prev !== i && rise && !still.matches) {
      posts[i].animate(
        [
          { opacity: 0, transform: `translateY(${rise * RISE_REM}rem)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: RISE_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
    }
  };

  // Reading progress of the shown post. Rows keep the furthest point reached.
  const track = () => {
    const room = document.documentElement.scrollHeight - innerHeight;
    const p = room > 4 ? Math.min(1, scrollY / room) : 1;
    read[current] = Math.max(read[current], p);
    for (const r of rows.listed) r.card.style.setProperty('--p', String(r.post === current ? p : read[r.post]));
    pull.track();
  };
  let ticking = false;
  addEventListener('scroll', () => ticking || ((ticking = true), requestAnimationFrame(() => ((ticking = false), track()))), { passive: true });
  addEventListener('resize', track, { passive: true });

  const turns = createTurns({
    count: posts.length,
    current: () => current,
    still,
    swap: (i, rise) => {
      show(i, rise);
      window.scrollTo({ top: 0, behavior: 'instant' });
      track();
    },
    onGo: () => (pull.lock(), glide.stop()),
  });
  const go = turns.go;
  pull.listen((dir) => go(current + dir, dir));
  for (const dir of DIRS) {
    buttons[dir].addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      go(current + dir, dir);
    });
  }

  // Next or previous among the posts the search leaves visible, in list order.
  const step = (dir: Dir) => {
    const order = visible();
    if (!order.length) return;
    const target = turns.target();
    const at = order.indexOf(target);
    if (at !== -1) return go(order[Math.max(0, Math.min(order.length - 1, at + dir))]);
    const sorted = [...order].sort((a, b) => a - b);
    go(dir === 1 ? (sorted.find((i) => i > target) ?? sorted.at(-1)!) : (sorted.findLast((i) => i < target) ?? sorted[0]));
  };

  const search = createSearch({
    side,
    input,
    list,
    empty: side.querySelector<HTMLElement>('.empty')!,
    rows,
    text,
    current: () => current,
    go,
  });

  // Footnote refs and back-links land a third of the way down so the eye has context, and take
  // longer over longer distances. The URL keeps naming the post.
  const footnote = (e: MouseEvent, a: HTMLAnchorElement) => {
    const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!target || !posts[current].contains(target)) return;
    e.preventDefault();
    const top = target.getBoundingClientRect().top + scrollY - innerHeight / 3;
    glide.to(top, Math.min(FOOTNOTE_MAX_MS, Math.max(GLIDE_MS, FOOTNOTE_BASE_MS + Math.abs(top - scrollY) / FOOTNOTE_PX_PER_MS)));
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  };

  feed.addEventListener('click', (e) => {
    const jump = (e.target as Element).closest<HTMLAnchorElement>('.prose a[href^="#"]');
    if (jump && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return footnote(e, jump);
    const tag = (e.target as Element).closest<HTMLElement>('[data-tag]')?.dataset.tag;
    if (tag) search.set(tag);
  });

  // A link to another post, or to an id inside one, opens that post.
  const openHash = (hash = location.hash) => {
    const id = decodeURIComponent(hash.slice(1));
    if (!id) return;
    const target = document.getElementById(id);
    const i = target ? posts.findIndex((p) => p.contains(target)) : -1;
    if (i < 0) return;
    if (i !== current) go(i);
    if (target !== posts[i]) target!.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  addEventListener('hashchange', () => openHash());

  let lastG = 0;
  const keyAction = (e: KeyboardEvent): (() => void) | undefined => {
    switch (e.key) {
      case 'j':
      case 'ArrowRight':
        return () => step(1);
      case 'k':
      case 'ArrowLeft':
        return () => step(-1);
      case 'G':
        return () => {
          const order = visible();
          go(order.length ? Math.max(...order) : posts.length - 1);
        };
      case 'g': {
        const now = e.timeStamp;
        if (now - lastG >= CHORD_MS) {
          lastG = now;
          return () => {};
        }
        return () => {
          lastG = 0;
          const order = visible();
          go(order.length ? Math.min(...order) : 0);
        };
      }
      case 'd':
        return () => glide.by(innerHeight / 2);
      case 'u':
        return () => glide.by(-innerHeight / 2);
      // At an end of the post, the scrolling keys pull the turn button a few presses' worth.
      case 'ArrowDown':
      case 'PageDown':
      case ' ':
        return pull.atEdge(1) && !e.shiftKey ? () => pull.nudge(KEY_PULL, 1) : undefined;
      case 'ArrowUp':
      case 'PageUp':
        return pull.atEdge(-1) ? () => pull.nudge(KEY_PULL, -1) : undefined;
      case '/':
        return search.focus;
      case 'Escape':
        return input.value ? search.clear : undefined;
    }
  };

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && document.activeElement !== input) {
      e.preventDefault();
      return search.focus();
    }
    if (e.target === input) return search.keys(e);
    if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
    const act = keyAction(e);
    if (!act) return;
    e.preventDefault();
    act();
  });

  // show() rewrites the hash to the post's id, so a deep link to a footnote is read first.
  const landing = location.hash;
  document.documentElement.classList.add('paged');
  show(current);
  openHash(landing);
  track();
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
