import { closestTo, decode, parentOf, req } from './blog/dom';
import { createGlide } from './blog/glide';
import { initKeys } from './blog/keys';
import { initListen } from './blog/listen';
import { createPull } from './blog/pull';
import { buildRows, isListed } from './blog/rows';
import { createSearch } from './blog/search';
import { createTurns, DIRS, type Dir } from './blog/turns';

/** Length of the rise-in a turn plays when view transitions are unavailable. */
const RISE_MS = 860;
/** Distance, in rem, the rise-in starts below its resting place. */
const RISE_REM = 3;

// The server inlines every post's plain text for body search.
function readPostText(): Record<string, string[]> {
  try {
    const data: unknown = JSON.parse(document.getElementById('post-text')?.textContent || '{}');
    if (!data || typeof data !== 'object') return {};
    return Object.fromEntries(Object.entries(data).filter((e): e is [string, string[]] => Array.isArray(e[1]) && e[1].every((t) => typeof t === 'string')));
  } catch {
    return {};
  }
}

export function initBlog() {
  const input = req<HTMLInputElement>(document, '#q');
  const list = req<HTMLOListElement>(document, '#cards');
  const side = req<HTMLElement>(document, '.side');
  const blog = parentOf(side);
  // On phones the previous turn covers the top bar, so the layout needs the bar's height.
  new ResizeObserver(() => blog.style.setProperty('--bar-h', `${side.offsetHeight}px`)).observe(side);
  const feed = req<HTMLElement>(document, '.feed');
  const posts = [...feed.querySelectorAll<HTMLElement>('.post')];
  const rows = buildRows(list, posts);
  let current = Math.max(0, posts.findIndex((p) => p.classList.contains('is-shown')));
  const search = createSearch({
    side,
    input,
    list,
    empty: req<HTMLElement>(side, '.empty'),
    rows,
    text: readPostText(),
    current: () => current,
    go: (i) => go(i),
  });
  // An empty feed still gets search and its shortcuts, so / and Cmd-K never fall through to the browser.
  if (!posts.length) return initKeys({ input, search });

  const buttons: Record<Dir, HTMLAnchorElement> = { 1: req(feed, '.turn-next'), [-1]: req(feed, '.turn-prev') };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const read = posts.map(() => 0);
  const baseTitle = document.title;

  const glide = createGlide(still);
  const listen = initListen(posts, still);
  const pull = createPull({
    turns: buttons,
    blog,
    hasPost: (dir) => !!posts[current + dir],
    blocked: () => side.classList.contains('open'),
    onFull: (dir) => go(current + dir, dir),
  });

  const visible = () => rows.shown().filter(isListed).map((r) => r.post);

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
      for (const t of buttons[dir].querySelectorAll('.turn-title')) t.textContent = next.dataset.title ?? '';
    }
    pull.reset();
    listen.shown(posts[i]);
    const row = rows.ofPost(i);
    if (row) {
      rows.reveal(row);
      // The hash names a listed post; an unlisted post's own path already names it. A hash already
      // inside the post stays, since the browser scrolls to it once more after load.
      const here = document.getElementById(decode(location.hash.slice(1)));
      if (!here || !posts[i].contains(here)) history.replaceState(null, '', `#${posts[i].id}`);
    }
    document.title = `${posts[i].dataset.title ?? ''} · ${baseTitle}`;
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
  });
  // Every way of changing post comes through here. A started turn locks the pull so trackpad
  // momentum can't start the next one, and cancels a glide in progress.
  function go(i: number, from?: Dir) {
    if (!turns.go(i, from)) return;
    pull.lock();
    glide.stop();
  }
  for (const dir of DIRS) {
    buttons[dir].addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      go(current + dir, dir);
    });
  }

  // The URL keeps naming the post.
  const footnote = (e: MouseEvent, a: HTMLAnchorElement) => {
    const target = document.getElementById(decode(a.hash.slice(1)));
    if (!target || !posts[current].contains(target)) return;
    e.preventDefault();
    glide.toElement(target);
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  };

  feed.addEventListener('click', (e) => {
    const jump = closestTo<HTMLAnchorElement>(e, '.prose a[href^="#"]');
    if (jump && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return footnote(e, jump);
    const tag = closestTo<HTMLElement>(e, '[data-tag]')?.dataset.tag;
    if (tag) search.showTag(tag);
  });

  // A link to another post, or to an id inside one, opens that post.
  const openHash = () => {
    const id = decode(location.hash.slice(1));
    if (!id) return;
    const target = document.getElementById(id);
    const i = target ? posts.findIndex((p) => p.contains(target)) : -1;
    if (i < 0) return;
    if (i !== current) go(i);
    if (target && target !== posts[i]) target.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  addEventListener('hashchange', openHash);

  initKeys({ input, search, nav: { glide, pull, go, count: posts.length, target: turns.target, visible } });

  document.documentElement.classList.add('paged');
  show(current);
  openHash();
  track();
}
