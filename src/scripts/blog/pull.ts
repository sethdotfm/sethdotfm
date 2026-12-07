import { DIRS, type Dir } from './dir';

/** Wheel travel, in px, past the end of a post that fills the turn button. */
const WHEEL_PULL = 520;
/** Finger travel, in px, past the end of a post that fills the turn button. */
const TOUCH_PULL = 160;
/** Wheel events this soon after reaching an edge are the scroll's own momentum, not a pull. */
const SETTLE_MS = 220;
/** Inputs are ignored this long after a turn, so trackpad momentum can't start the next one. */
const TURN_LOCK_MS = 1100;
/** An unfinished pull holds this long, then drains. */
const DECAY_MS = 450;
/** Fill lost per frame while draining. */
const DRAIN = 0.025;
/** Px per line in wheel events that report lines. */
const LINE_PX = 16;

interface Options {
  turns: Record<Dir, HTMLElement>;
  /** Shared parent: on phones the top bar moves aside as the previous turn comes in. */
  blog: HTMLElement;
  hasPost: (dir: Dir) => boolean;
  /** True while something else (the phone result list) owns wheel and key input. */
  blocked: () => boolean;
}

// Pulling past either end of a post fills that end's turn button. A full button turns the page.
export function createPull({ turns, blog, hasPost, blocked }: Options) {
  let fill = 0;
  let dir: Dir = 1;
  let lockUntil = 0;
  let decay = 0;
  let touchY: number | null = null;
  let onFull: (dir: Dir) => void = () => {};
  const edgeAt: Record<Dir, number> = { 1: 0, [-1]: 0 };

  const locked = () => performance.now() < lockUntil;
  const atEdge = (d: Dir) =>
    hasPost(d) && (d === 1 ? innerHeight + scrollY >= document.documentElement.scrollHeight - 2 : scrollY <= 0);

  const set = (value: number, d: Dir) => {
    if (d !== dir) turns[dir].style.setProperty('--fill', '0');
    fill = Math.max(0, Math.min(1, value));
    dir = d;
    turns[d].style.setProperty('--fill', String(fill));
    blog.style.setProperty('--pull-up', String(d === -1 ? fill : 0));
  };

  const drain = () => {
    if (fill <= 0 || locked()) return;
    set(fill - DRAIN, dir);
    requestAnimationFrame(drain);
  };

  /** Returns true when the pull filled the button and the turn started. */
  const pullTo = (value: number, d: Dir) => {
    if (locked()) return false;
    clearTimeout(decay);
    set(value, d);
    if (fill < 1) return false;
    onFull(d);
    return true;
  };

  const nudge = (amount: number, d: Dir) => {
    if (blocked() || !atEdge(d)) return;
    if (!pullTo((d === dir ? fill : 0) + amount, d)) decay = window.setTimeout(drain, DECAY_MS);
  };

  const listen = (turn: (dir: Dir) => void) => {
    onFull = turn;
    addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        const d: Dir = e.deltaY > 0 ? 1 : -1;
        const since = edgeAt[d] ? performance.now() - edgeAt[d] : 0;
        // Momentum that carried the page to the edge doesn't count. A pull starts after a pause.
        if (!atEdge(d) || (since < SETTLE_MS && fill === 0)) return;
        const px = Math.abs(e.deltaY) * (e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? innerHeight : 1);
        nudge(px / WHEEL_PULL, d);
      },
      { passive: true },
    );
    addEventListener('touchstart', (e) => (touchY = e.touches[0].clientY), { passive: true });
    addEventListener(
      'touchmove',
      (e) => {
        if (touchY === null) return;
        const dy = touchY - e.touches[0].clientY;
        const d: Dir = dy > 0 ? 1 : -1;
        if (!atEdge(d)) return void (touchY = e.touches[0].clientY);
        if (pullTo(Math.abs(dy) / TOUCH_PULL, d)) touchY = null;
      },
      { passive: true },
    );
    addEventListener('touchend', () => ((touchY = null), drain()), { passive: true });
  };

  return {
    atEdge,
    nudge,
    listen,
    lock: () => (lockUntil = performance.now() + TURN_LOCK_MS),
    reset: () => set(0, 1),
    /** Call on scroll and resize: empties a pull that left its edge and stamps when each edge was reached. */
    track() {
      if (!atEdge(dir)) set(0, dir);
      for (const d of DIRS) edgeAt[d] = atEdge(d) ? edgeAt[d] || performance.now() : 0;
    },
  };
}
