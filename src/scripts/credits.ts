import { createGlide } from './blog/glide';

/** Where a jump lands its target, in px from the top of the window. */
const LAND_PX = 24;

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

  document.querySelector('.tree')?.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!target) return;
    e.preventDefault();
    history.pushState(null, '', a.hash);
    glide.toElement(target, LAND_PX);
    // Focus follows for keyboard and screen reader users, without the native jump.
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  });
}
