/** The teleprompter: while the recording plays, the page glides to hold the voice on a reading
 * line. Scrolling on your own detaches it; the resync button (listen.css, `.listen-sync`)
 * points back at the voice and reattaches. Reduced motion never scrolls for you. */

import { rangeOf, wordAt, type Timings } from './timings';

/** Where the voice is held, as a fraction of the viewport height, like a teleprompter's line. */
const READ_LINE = 0.38;
/** How quickly the scroll closes on the reading line; a time constant in ms. */
const GLIDE_MS = 350;
/** Keys that scroll the page, which hand the scroll back to the reader. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

interface Lines {
  of: Timings;
  /** Each line's middle, in page px, and when its first timed word starts. */
  y: Float64Array;
  start: Float64Array;
  /** The line of each timed word. */
  line: Uint32Array;
}

function measure(timings: Timings): Lines {
  const y: number[] = [];
  const start: number[] = [];
  const line = new Uint32Array(timings.words.length);
  for (const [k, w] of timings.words.entries()) {
    const r = rangeOf(w).getBoundingClientRect();
    const mid = scrollY + r.top + r.height / 2;
    if (!y.length || Math.abs(mid - y[y.length - 1]) > r.height / 2) {
      y.push(mid);
      start.push(timings.starts[k]);
    }
    line[k] = y.length - 1;
  }
  return { of: timings, y: Float64Array.from(y), start: Float64Array.from(start), line };
}

interface FollowOptions {
  post: HTMLElement;
  audio: HTMLAudioElement;
  resync: HTMLButtonElement;
  still: MediaQueryList;
  /** Off, the page never moves for the voice and scrolling never detaches. */
  enabled: () => boolean;
  timings: () => Timings;
  playhead: () => number;
}

export function createFollow({ post, audio, resync, still, enabled, timings, playhead }: FollowOptions) {
  // Set once the reader scrolls on their own; the page stops following until they resync.
  let detached = false;
  // Our own float position, since scrollY rounds and a slow glide would stall on it.
  let pos = -1;
  let last = 0;
  // Measured on demand and dropped whenever the post reflows.
  let lines: Lines | null = null;
  new ResizeObserver(() => (lines = null)).observe(post);

  // Where the voice is on the page at time t: it drifts down each line as the line is read,
  // so the page moves at the pace of the reading rather than jumping a line at a time.
  const voiceY = (t: number) => {
    const now = timings();
    const k = wordAt(now, t);
    if (k < 0) return null;
    if (lines?.of !== now) lines = measure(now);
    const i = lines.line[k];
    if (i + 1 >= lines.y.length) return lines.y[i];
    const p = (t - lines.start[i]) / (lines.start[i + 1] - lines.start[i] || 1);
    return lines.y[i] + (lines.y[i + 1] - lines.y[i]) * Math.min(1, Math.max(0, p));
  };

  // The arrow points at the voice, above or below the reading line.
  const aim = () => {
    const y = voiceY(playhead());
    if (y !== null) resync.dataset.voice = y < scrollY + innerHeight * READ_LINE ? 'up' : 'down';
  };

  const detach = () => {
    if (detached || !enabled() || !post.classList.contains('is-listening') || !post.classList.contains('is-shown')) return;
    detached = true;
    pos = -1;
    aim();
    resync.dataset.shown = '';
    resync.tabIndex = 0;
  };

  const attach = () => {
    if (!detached) return;
    detached = false;
    delete resync.dataset.shown;
    resync.tabIndex = -1;
    // Playing, the next frame glides back; paused, one move there.
    if (!audio.paused && !still.matches) return;
    const y = voiceY(playhead());
    if (y !== null) scrollTo({ top: y - innerHeight * READ_LINE, behavior: still.matches ? 'instant' : 'smooth' });
  };

  const step = (t: number, now: number) => {
    const dt = last ? Math.min(100, now - last) : 16;
    last = now;
    if (!enabled() || still.matches || audio.paused || detached || !post.classList.contains('is-shown')) {
      pos = -1;
      return;
    }
    // Anything else that moved the page (the scrollbar, find in page) counts as the reader's own.
    if (pos >= 0 && Math.abs(pos - scrollY) > 2) return detach();
    const y = voiceY(t);
    if (y === null) return;
    if (pos < 0) pos = scrollY;
    // Clamped to what the page can scroll, or the browser's own clamp would read as the reader's.
    const goal = Math.min(document.documentElement.scrollHeight - innerHeight, Math.max(0, y - innerHeight * READ_LINE));
    pos += (goal - pos) * (1 - Math.exp(-dt / GLIDE_MS));
    scrollTo({ top: pos, behavior: 'instant' });
  };

  // `.blog` is a size container, which would pin a fixed child to it rather than the window.
  document.body.append(resync);
  resync.addEventListener('mousedown', (e) => e.preventDefault());
  resync.addEventListener('click', attach);
  addEventListener('scroll', () => detached && aim(), { passive: true });
  addEventListener('wheel', detach, { passive: true });
  addEventListener('touchmove', detach, { passive: true });
  addEventListener('keydown', (e) => {
    if (SCROLL_KEYS.has(e.key) && !(e.target instanceof Element && e.target.closest('button, input, textarea'))) detach();
  });

  return {
    /** One frame of the glide, at playhead t and frame time now. */
    step,
    attach,
    /** Starts the frame clock afresh, so a resumed glide doesn't take one long step. */
    restart: () => (last = 0),
  };
}
