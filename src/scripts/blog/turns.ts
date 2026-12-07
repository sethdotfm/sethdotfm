import type { Dir } from './dir';

interface Options {
  count: number;
  current: () => number;
  still: MediaQueryList;
  swap: (i: number, rise?: Dir) => void;
  /** Runs when a request starts a turn, before it is queued or run. */
  onGo: () => void;
}

// A turn to an older post slides the old one up and out and the new one up into place; a turn
// to a newer post runs the other way, so the eye can follow the direction. The keyframes live in
// the page's CSS (::view-transition-*). Without view transitions, swap() plays a plain rise-in.
export function createTurns({ count, current, still, swap, onGo }: Options) {
  // Where the feed is headed: the open post, or the one a turn in flight will open. Keys step from it.
  let target = current();
  let queued: { i: number; dir: Dir } | undefined;
  let transition: ViewTransition | undefined;

  const turn = (i: number, dir: Dir, quick: boolean) => {
    if (i === current()) return;
    const root = document.documentElement;
    root.dataset.turn = dir === 1 ? 'next' : 'prev';
    root.toggleAttribute('data-turn-quick', quick);
    // The old snapshot is laid out from the feed's top, so it must start shifted up by the scroll.
    root.style.setProperty('--turn-from', `${scrollY}px`);
    const t = document.startViewTransition(() => swap(i));
    transition = t;
    // A skipped transition (hidden tab, a newer turn) rejects ready; the swap still happens.
    t.ready.catch(() => {});
    t.finished.finally(() => {
      if (transition !== t) return;
      transition = undefined;
      delete root.dataset.turn;
      root.removeAttribute('data-turn-quick');
      root.style.removeProperty('--turn-from');
    });
  };

  const go = (to: number, from?: Dir) => {
    const i = Math.max(0, Math.min(count - 1, to));
    if (i === target) {
      if (!transition) window.scrollTo({ top: 0, behavior: still.matches ? 'instant' : 'smooth' });
      return;
    }
    const dir: Dir = from ?? (i > target ? 1 : -1);
    target = i;
    onGo();
    if (still.matches || !document.startViewTransition) return swap(i, dir);
    if (!transition) return turn(i, dir, false);
    // A turn is in flight: finish it at once and start the latest request from where it landed,
    // faster. Presses in between only replace the request.
    const waiting = queued !== undefined;
    queued = { i, dir };
    if (waiting) return;
    transition.skipTransition();
    transition.updateCallbackDone.finally(() => {
      const next = queued!;
      queued = undefined;
      turn(next.i, next.dir, true);
    });
  };

  return { go, target: () => target };
}
