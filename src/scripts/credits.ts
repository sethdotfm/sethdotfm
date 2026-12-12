import { createGlide } from './blog/glide';
import { initLightbox } from './lightbox';

/** Where a jump lands its target, in px from the top of the window. */
const LAND_PX = 24;
/** Two presses of g within this many ms make the vim `gg`, as on the blog. */
const CHORD_MS = 500;
/** How long after a jump a key steps on from its target; the longest glide is 900ms. */
const GLIDE_WINDOW_MS = 900;

/** Keys and index behavior are specified in DESIGN.md, Credits. */
export function initCredits() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const glide = createGlide(reduce);
  // Loops autoplay in the markup so they run without this script; reduced motion holds them on the poster.
  if (reduce.matches) for (const v of document.querySelectorAll<HTMLVideoElement>('video.loop')) v.pause();
  const items = new Map(
    [...document.querySelectorAll<HTMLAnchorElement>('.tree-item')].map((a) => [a.dataset.id!, a]),
  );
  // The stops keys and the index step through: entries on /credits, section headings on a project page.
  const entries = [...items.keys()].flatMap((id) => document.getElementById(id) ?? []);
  const years = [...document.querySelectorAll<HTMLAnchorElement>('.tree-year')];
  // A heading's section runs to the next heading beside it, or to the end of what holds it.
  const bottom = (i: number) => {
    const el = entries[i];
    if (el.matches('.entry')) return el.getBoundingClientRect().bottom;
    const next = entries[i + 1];
    if (next?.parentElement === el.parentElement) return next.getBoundingClientRect().top;
    return el.parentElement!.getBoundingClientRect().bottom;
  };

  // The entry last jumped to. It stays current until the reader scrolls by hand: a short entry, or
  // the last one, lands above the reading line and would otherwise never light up.
  let aimed = -1;
  let aimedAt = 0;

  // An entry is read as its top passes a third of the way down the window. The page's end fills them all.
  const update = () => {
    const line = innerHeight / 3;
    const atEnd = scrollY >= document.documentElement.scrollHeight - innerHeight - 2;
    let reading: HTMLElement | undefined;
    entries.forEach((el, i) => {
      const top = el.getBoundingClientRect().top;
      const p = atEnd ? 1 : Math.min(1, Math.max(0, (line - top) / Math.max(1, bottom(i) - top)));
      items.get(el.id)?.style.setProperty('--p', p.toFixed(3));
      if (top <= line) reading = el;
    });
    // Above the first section heading the reader is in the intro, which has no index row.
    const first = entries[0]?.matches('.entry') ? entries[0] : undefined;
    const current = entries[aimed] ?? (atEnd ? entries.at(-1) : reading) ?? first;
    for (const [id, a] of items) {
      if (id === current?.id) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    }
    const year = current?.closest('.year')?.id;
    for (const y of years) y.classList.toggle('is-current', y.dataset.year === year);
  };
  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      update();
    });
  };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  clampEntries(reduce, queue);
  initLightbox('.entry-media img, .entry-media video, .entry-prose img');
  update();

  // Under 960px the rail is a sticky bar across the top (credits.css), so jumps land below it.
  const rail = document.querySelector<HTMLElement>('.rail');
  const phone = matchMedia('(max-width: 960px)');
  const land = () => LAND_PX + (phone.matches ? (rail?.offsetHeight ?? 0) : 0);

  const release = () => {
    if (aimed === -1) return;
    aimed = -1;
    queue();
  };
  const aim = (i: number) => {
    aimed = i;
    aimedAt = performance.now();
    queue();
  };
  const jump = (target: HTMLElement, hash: string) => {
    history.replaceState(null, '', hash);
    glide.toElement(target, land());
    // Focus follows for keyboard and screen reader users, without the native jump.
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  };
  const go = (i: number) => {
    const el = entries[Math.max(0, Math.min(entries.length - 1, i))];
    if (!el) return;
    aim(entries.indexOf(el));
    jump(el, `#${el.id}`);
  };
  // A quick second press steps on from the entry still gliding in, not from the scroll position.
  const step = (dir: 1 | -1) => {
    if (aimed !== -1 && performance.now() - aimedAt < GLIDE_WINDOW_MS) return go(aimed + dir);
    const offset = land();
    const tops = entries.map((el) => el.getBoundingClientRect().top - offset);
    const i = dir === 1 ? tops.findIndex((t) => t > 2) : tops.findLastIndex((t) => t < -2);
    if (i === -1 && dir === -1) {
      release();
      return glide.to(0);
    }
    go(i === -1 ? entries.length - 1 : i);
  };
  addEventListener('wheel', release, { passive: true });
  addEventListener('touchstart', release, { passive: true });
  // For the scrollbar. An index click comes after its pointerdown, so it still aims.
  addEventListener('pointerdown', release, { passive: true });

  const toggle = document.querySelector<HTMLButtonElement>('.tree-toggle');
  const setOpen = (open: boolean) => {
    rail?.classList.toggle('is-open', open);
    toggle?.setAttribute('aria-expanded', String(open));
  };
  toggle?.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));

  // Hash links in the index and the write-ups glide.
  document.querySelector('.credits')?.addEventListener('click', (e) => {
    const me = e as MouseEvent;
    const a = (me.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a || me.button !== 0 || me.metaKey || me.ctrlKey || me.shiftKey || me.altKey) return;
    const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!target) return;
    e.preventDefault();
    setOpen(false);
    // A year aims at its first entry.
    const stop = entries.includes(target)
      ? target
      : (target.closest<HTMLElement>('.entry') ?? target.querySelector<HTMLElement>('.entry'));
    const i = stop ? entries.indexOf(stop) : -1;
    if (i >= 0) aim(i);
    jump(target, a.hash);
  });

  let lastG = -Infinity;
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    // Some synthetic and remapped keyboards send shift+g as `g`.
    const key = e.metaKey || e.ctrlKey || e.altKey ? '' : e.key === 'g' && e.shiftKey ? 'G' : e.key;
    if (key === 'Shift') return;
    if (key !== 'g') lastG = -Infinity;
    switch (key) {
      case 'j':
      case 'ArrowRight':
        step(1);
        break;
      case 'k':
      case 'ArrowLeft':
        step(-1);
        break;
      case 'G':
        go(entries.length - 1);
        break;
      case 'g':
        if (e.timeStamp - lastG >= CHORD_MS) {
          lastG = e.timeStamp;
          break;
        }
        lastG = -Infinity;
        release();
        history.replaceState(null, '', location.pathname);
        glide.to(0);
        break;
      case 'd':
        release();
        glide.by(innerHeight / 2);
        break;
      case 'u':
        release();
        glide.by(-innerHeight / 2);
        break;
      case 'Escape':
        if (!rail?.classList.contains('is-open')) return;
        setOpen(false);
        toggle?.focus();
        break;
      default:
        // Space, the page keys and the vertical arrows scroll natively.
        release();
        return;
    }
    e.preventDefault();
  });
}

/** Hidden text shorter than this many px opens in full; a few lines aren't worth a click. */
const CLAMP_MIN_HIDDEN = 120;
/** How far past the lead paragraph the clamp runs, in px, so the fade covers what comes next. */
const CLAMP_FADE = 48;

/** The block before a `<!-- more -->` line in the Markdown (markdown-plugins.mjs makes it
    .more-break), or the lead paragraph without one. */
function breakAfter(prose: HTMLElement): HTMLElement | null {
  const mark = prose.querySelector(':scope > .more-break');
  if (!mark) return prose.firstElementChild as HTMLElement | null;
  let prev = mark.previousElementSibling;
  while (prev && !(prev instanceof HTMLElement)) prev = prev.previousElementSibling;
  return prev as HTMLElement | null;
}

/** Long write-ups on /credits show their lead (up to a `<!-- more -->` line, if any) and a Continue
    reading button. */
function clampEntries(reduce: MediaQueryList, onOpen: () => void) {
  for (const prose of document.querySelectorAll<HTMLElement>('.entry:not(.entry-page) .entry-prose')) {
    const lead = breakAfter(prose);
    if (!lead) continue;
    // is-clamped makes the prose the lead's offsetParent, so measure with it on.
    prose.classList.add('is-clamped');
    const fit = () => (prose.style.maxHeight = `${lead.offsetTop + lead.offsetHeight + CLAMP_FADE}px`);
    if (prose.scrollHeight - lead.offsetTop - lead.offsetHeight - CLAMP_FADE < CLAMP_MIN_HIDDEN) {
      prose.classList.remove('is-clamped');
      continue;
    }
    fit();
    addEventListener('resize', fit);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'entry-more';
    button.textContent = 'Continue reading…';
    button.setAttribute('aria-expanded', 'false');
    prose.after(button);
    button.addEventListener('click', () => {
      removeEventListener('resize', fit);
      const open = () => {
        prose.classList.remove('is-clamped', 'is-opening');
        prose.style.maxHeight = '';
        button.remove();
        prose.tabIndex = -1;
        prose.focus({ preventScroll: true });
        onOpen();
      };
      if (reduce.matches) return open();
      prose.classList.add('is-opening');
      prose.style.maxHeight = `${prose.scrollHeight}px`;
      button.setAttribute('aria-expanded', 'true');
      prose.addEventListener('transitionend', open, { once: true });
    });
  }
}
