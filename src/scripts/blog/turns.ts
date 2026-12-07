export type Dir = 1 | -1;
export const DIRS: Dir[] = [1, -1];

interface Options {
  count: number;
  current: () => number;
  still: MediaQueryList;
  swap: (i: number, rise?: Dir) => void;
}

// A turn to an older post slides the old one up and out and the new one up into place; a turn
// to a newer post runs the other way, so the eye can follow the direction. The keyframes live in
// the page's CSS (::view-transition-*). Without view transitions, swap() plays a plain rise-in.
export function createTurns({ count, current, still, swap }: Options) {
  // Where the feed is headed: the open post, or the one a turn in flight will open. Keys step from it.
  let target = current();
  let queued: { i: number; from?: Dir } | undefined;
  let transition: ViewTransition | undefined;

  // The direction is resolved here, against the page that is actually open, because a skipped
  // turn lands on an older target than the one go() last saw.
  const turn = (i: number, from: Dir | undefined, quick: boolean) => {
    if (i === current()) return;
    const dir: Dir = from ?? (i > current() ? 1 : -1);
    if (still.matches || !document.startViewTransition) return swap(i, dir);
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

  /** Returns true when the request starts or queues a turn. */
  const go = (to: number, from?: Dir) => {
    const i = Math.max(0, Math.min(count - 1, to));
    if (i === target) {
      if (!transition) window.scrollTo({ top: 0, behavior: still.matches ? 'instant' : 'smooth' });
      return false;
    }
    target = i;
    if (!transition) {
      turn(i, from, false);
      return true;
    }
    // A turn is in flight: finish it at once and start the latest request from where it landed,
    // faster. Presses in between only replace the request.
    const waiting = queued !== undefined;
    queued = { i, from };
    if (waiting) return true;
    transition.skipTransition();
    transition.updateCallbackDone.finally(() => {
      const next = queued;
      queued = undefined;
      if (next) turn(next.i, next.from, true);
    });
    return true;
  };

  return { go, target: () => target };
}
