import { createGlide } from './blog/glide';

/** Where a jump lands its target, in px from the top of the window. */
const LAND_PX = 24;
/** Two presses of g within this many ms make the vim `gg`, as on the blog. */
const CHORD_MS = 500;
/** How long after a jump a key steps on from its target; the longest glide is 900ms. */
const GLIDE_WINDOW_MS = 900;

/** The index's reading progress and eased jumps on /credits (DESIGN.md, Credits). */
export function initCredits() {
  const glide = createGlide(matchMedia('(prefers-reduced-motion: reduce)'));
  const entries = [...document.querySelectorAll<HTMLElement>('.entry')];
  const items = new Map(
    [...document.querySelectorAll<HTMLAnchorElement>('.tree-item')].map((a) => [a.dataset.id!, a]),
  );
  const years = [...document.querySelectorAll<HTMLAnchorElement>('.tree-year')];

  // An entry is read as its top passes a third of the way down the window, so the one in view
  // fills while it is being read. The page's end fills them all.
  const update = () => {
    const line = innerHeight / 3;
    const atEnd = scrollY >= document.documentElement.scrollHeight - innerHeight - 2;
    let current: HTMLElement | undefined;
    for (const el of entries) {
      const r = el.getBoundingClientRect();
      const p = atEnd ? 1 : Math.min(1, Math.max(0, (line - r.top) / r.height));
      const a = items.get(el.id);
      a?.style.setProperty('--p', p.toFixed(3));
      if (r.top <= line) current = el;
    }
    current ??= entries[0];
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
  update();

  // The entry a key last aimed at, while its glide may still be running, so quick presses step
  // on from it rather than from wherever the scroll has got to.
  let aimed = -1;
  let aimedAt = 0;
  const jump = (target: HTMLElement, hash: string) => {
    history.replaceState(null, '', hash);
    glide.toElement(target, LAND_PX);
    // Focus follows for keyboard and screen reader users, without the native jump.
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  };
  const go = (i: number) => {
    const el = entries[Math.max(0, Math.min(entries.length - 1, i))];
    if (!el) return;
    aimed = entries.indexOf(el);
    aimedAt = performance.now();
    jump(el, `#${el.id}`);
  };
  // Next is the first entry below the landing line, previous the last one above it.
  const step = (dir: 1 | -1) => {
    if (aimed !== -1 && performance.now() - aimedAt < GLIDE_WINDOW_MS) return go(aimed + dir);
    const tops = entries.map((el) => el.getBoundingClientRect().top - LAND_PX);
    const i = dir === 1 ? tops.findIndex((t) => t > 2) : tops.findLastIndex((t) => t < -2);
    if (i === -1 && dir === -1) {
      aimed = -1;
      return glide.to(0);
    }
    go(i === -1 ? entries.length - 1 : i);
  };
  addEventListener('wheel', () => (aimed = -1), { passive: true });
  addEventListener('touchstart', () => (aimed = -1), { passive: true });

  document.querySelector('.tree')?.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!target) return;
    e.preventDefault();
    aimed = entries.indexOf(target);
    aimedAt = performance.now();
    jump(target, a.hash);
  });

  // The blog's keys (DESIGN.md, Blog): j and k or the side arrows step through entries, gg and G
  // go to the top and the last entry, d and u glide half a screen.
  let lastG = 0;
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    // Some synthetic and remapped keyboards send shift+g as `g`.
    switch (e.key === 'g' && e.shiftKey ? 'G' : e.key) {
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
        lastG = 0;
        aimed = -1;
        history.replaceState(null, '', location.pathname);
        glide.to(0);
        break;
      case 'd':
        aimed = -1;
        glide.by(innerHeight / 2);
        break;
      case 'u':
        aimed = -1;
        glide.by(-innerHeight / 2);
        break;
      default:
        return;
    }
    e.preventDefault();
  });
}
