/** The read-aloud player (BlogPage.astro, `.listen`), for posts with an `audio` recording.
 *
 * The words are marked with the CSS Custom Highlight API, so the post's DOM is never touched:
 * one Range covers everything already read, and the words around the voice sit in tone steps
 * that ramp up and fade out (blog.css, `::highlight(listen-read)` and `listen-1…`). Without the
 * API the player still plays. Timings load on first play from `/audio/<id>.words.json` and are lined up
 * with the rendered words then (align.ts). */

import { align, norm, splitTimed, words, type TimedWord } from './align';
import { req } from './dom';
import { initRateDial, MAX_RATE, MIN_RATE } from './rate-dial';

const RATES = [1, 1.25, 1.5, 2, 0.75];
const RATE_KEY = 'listen-rate';
/** Where the voice is held, as a fraction of the viewport height, like a teleprompter's line. */
const READ_LINE = 0.38;
/** How quickly the scroll closes on the reading line; a time constant in ms. */
const GLIDE_MS = 350;
/** A word brightens over this lead before it starts and fades this long after it ends, in s. */
const RISE = 0.12;
const FALL = 0.6;
/** Tone steps from read to spoken. Keep in step with `::highlight(listen-1…6)` in blog.css. */
const STEPS = 6;
/** Keys that scroll the page, which hand the scroll back to the reader. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);
/** Text the reader doesn't hear: code blocks, footnote marks, embeds. */
const SKIP = 'pre, sup, script, style, svg, iframe, .listen';

interface PageWord {
  node: Text;
  start: number;
  end: number;
}

/** The post's words in reading order: title, dek, then the prose. */
function pageWords(post: HTMLElement): PageWord[] {
  const out: PageWord[] = [];
  for (const root of post.querySelectorAll<HTMLElement>('.post-title, .post-dek, .prose')) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      for (const w of words(node.data)) out.push({ node, start: w.index, end: w.index + w.word.length });
    }
  }
  return out;
}

const clock = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

const rateLabel = (r: number) => `${Number(r.toFixed(2))}×`;

/** A word under a point, through whichever caret API the browser has. */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    return p && { node: p.offsetNode, offset: p.offset };
  }
  const r = document.caretRangeFromPoint?.(x, y);
  return r ? { node: r.startContainer, offset: r.startOffset } : null;
}

interface Player {
  pause: () => void;
  toggle: () => void;
}

function createPlayer(box: HTMLElement, post: HTMLElement, still: MediaQueryList, onPlay: () => void): Player {
  const audio = req<HTMLAudioElement>(box, 'audio');
  const play = req<HTMLButtonElement>(box, '.listen-play');
  const seek = req<HTMLInputElement>(box, '.listen-seek');
  const now = req<HTMLElement>(box, '.listen-now');
  const total = req<HTMLElement>(box, '.listen-total');
  const rate = req<HTMLButtonElement>(box, '.listen-rate');
  const resync = req<HTMLButtonElement>(box, '.listen-sync');
  // `.blog` is a size container, which would pin a fixed child to it rather than the window.
  document.body.append(resync);
  const title = post.dataset.title ?? '';
  const highlights = typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null;

  // Page words that got a time, in order, with their times alongside.
  let timed: PageWord[] = [];
  let starts = new Float64Array(0);
  let ends = new Float64Array(0);
  let byNode = new Map<Text, number[]>();
  let loading: Promise<void> | null = null;
  // Set once the reader scrolls on their own; the page stops following until they resync.
  let detached = false;

  const duration = () => (Number.isFinite(audio.duration) ? audio.duration : Number(seek.max));

  const load = () =>
    (loading ??= fetch(box.dataset.words ?? '')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((doc: { words?: TimedWord[] }) => {
        const heard = splitTimed(doc.words ?? []);
        const page = pageWords(post);
        const map = align(
          page.map((w) => norm(w.node.data.slice(w.start, w.end))),
          heard.map((w) => norm(w[0])),
        );
        timed = [];
        const s: number[] = [];
        const e: number[] = [];
        for (const [i, j] of map.entries()) {
          if (j < 0) continue;
          timed.push(page[i]);
          s.push(heard[j][1]);
          e.push(heard[j][2]);
        }
        lines = null;
        starts = Float64Array.from(s);
        ends = Float64Array.from(e);
        byNode = new Map();
        for (const [k, w] of timed.entries()) {
          const list = byNode.get(w.node) ?? [];
          list.push(k);
          byNode.set(w.node, list);
        }
      })
      .catch((err) => console.warn('listen: no word timings', err)));

  // The editor's preview (src/editor) changes the text under the player; this lines the words up
  // again, and fetches the timings afresh in case they were realigned.
  post.addEventListener('listen:refresh', () => {
    loading = null;
    lines = null;
    painted = '';
    if (post.classList.contains('is-listening')) void load().then(sync);
  });

  // The last word that has started by time t, or -1 before the first.
  const wordAt = (t: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid] <= t) ((found = mid), (lo = mid + 1));
      else hi = mid - 1;
    }
    return found;
  };

  const rangeOf = (from: PageWord, to: PageWord, fromStart = true) => {
    const r = new Range();
    r.setStart(from.node, fromStart ? from.start : from.end);
    r.setEnd(to.node, to.end);
    return r;
  };

  const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  // How lit word j is at time t, 0 to 1.
  const glow = (j: number, t: number) => {
    const s = starts[j];
    if (t < s) return ease(1 - (s - t) / RISE);
    return ease(1 - (t - Math.max(ends[j], s + 0.05)) / FALL);
  };

  let painted = '';
  const paint = (t: number) => {
    if (!highlights) return;
    const read = wordAt(t);
    const lit = new Map<number, number>();
    if (still.matches) {
      if (read >= 0) lit.set(read, STEPS);
    } else {
      // Only words near the voice can be lit; 64 back is far more than FALL covers.
      for (let j = wordAt(t + RISE); j >= 0 && j > read - 64; j--) {
        const level = Math.round(glow(j, t) * STEPS);
        if (level > 0) lit.set(j, level);
      }
    }
    const key = `${read}|${[...lit].join(',')}`;
    if (key === painted) return;
    painted = key;
    highlights.delete('listen-read');
    for (let l = 1; l <= STEPS; l++) highlights.delete(`listen-${l}`);
    if (!timed.length) return;
    if (read >= 0) highlights.set('listen-read', new Highlight(rangeOf(timed[0], timed[read])));
    const byLevel = new Map<number, Range[]>();
    for (const [j, l] of lit) byLevel.set(l, [...(byLevel.get(l) ?? []), rangeOf(timed[j], timed[j])]);
    for (const [l, ranges] of byLevel) {
      const h = new Highlight(...ranges);
      h.priority = 1;
      highlights.set(`listen-${l}`, h);
    }
  };

  // Each timed word's line, measured on demand and dropped whenever the post reflows.
  let lines: { y: Float64Array; start: Float64Array; of: Uint32Array } | null = null;
  new ResizeObserver(() => (lines = null)).observe(post);
  const measure = () => {
    const y: number[] = [];
    const start: number[] = [];
    const of = new Uint32Array(timed.length);
    for (const [k, w] of timed.entries()) {
      const r = rangeOf(w, w).getBoundingClientRect();
      const mid = scrollY + r.top + r.height / 2;
      if (!y.length || Math.abs(mid - y[y.length - 1]) > r.height / 2) {
        y.push(mid);
        start.push(starts[k]);
      }
      of[k] = y.length - 1;
    }
    return { y: Float64Array.from(y), start: Float64Array.from(start), of };
  };

  // Where the voice is on the page at time t: it drifts down each line as the line is read,
  // so the page moves at the pace of the reading rather than jumping a line at a time.
  const voiceY = (t: number) => {
    const k = wordAt(t);
    if (k < 0) return null;
    lines ??= measure();
    const i = lines.of[k];
    if (i + 1 >= lines.y.length) return lines.y[i];
    const p = (t - lines.start[i]) / (lines.start[i + 1] - lines.start[i] || 1);
    return lines.y[i] + (lines.y[i + 1] - lines.y[i]) * Math.min(1, Math.max(0, p));
  };

  // Our own float position, since scrollY rounds and a slow glide would stall on it.
  let pos = -1;
  let last = 0;
  const follow = (t: number, now: number) => {
    const dt = last ? Math.min(100, now - last) : 16;
    last = now;
    if (still.matches || audio.paused || detached || !post.classList.contains('is-shown')) {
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

  // The resync arrow points at the voice, above or below the reading line.
  const aim = () => {
    const y = voiceY(playhead());
    if (y !== null) resync.dataset.voice = y < scrollY + innerHeight * READ_LINE ? 'up' : 'down';
  };
  const detach = () => {
    if (detached || !post.classList.contains('is-listening') || !post.classList.contains('is-shown')) return;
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
  resync.addEventListener('mousedown', (e) => e.preventDefault());
  resync.addEventListener('click', attach);
  addEventListener('scroll', () => detached && aim(), { passive: true });
  addEventListener('wheel', detach, { passive: true });
  addEventListener('touchmove', detach, { passive: true });
  addEventListener('keydown', (e) => {
    if (SCROLL_KEYS.has(e.key) && !(e.target instanceof Element && e.target.closest('button, input, textarea'))) detach();
  });

  // currentTime moves in coarse steps in some browsers, so between steps the clock runs on
  // frame time; never more than a quarter second ahead of what the audio reported.
  let heard = -1;
  let heardAt = 0;
  const playhead = () => {
    const t = audio.currentTime;
    const now = performance.now();
    if (audio.paused || t !== heard) {
      heard = t;
      heardAt = now;
      return t;
    }
    return t + Math.min(0.25, ((now - heardAt) / 1000) * audio.playbackRate);
  };

  const sync = () => {
    const t = playhead();
    // Not while the thumb is held, or it would fight the drag.
    if (!seek.matches(':active')) seek.value = String(t);
    seek.style.setProperty('--p', String(t / (duration() || 1)));
    seek.setAttribute('aria-valuetext', `${clock(t)} of ${clock(duration())}`);
    now.textContent = clock(t);
    paint(t);
    return t;
  };

  // currentTime updates only a few times a second, so the highlight runs on frames while playing.
  let frame = 0;
  const tick = (now: number) => {
    follow(sync(), now);
    frame = audio.paused ? 0 : requestAnimationFrame(tick);
  };

  const start = async () => {
    onPlay();
    post.classList.add('is-listening');
    await load();
    // The listener may have paused while the timings loaded.
    if (box.dataset.state !== 'playing') return;
    try {
      await audio.play();
    } catch {
      box.dataset.state = 'paused';
    }
  };

  play.addEventListener('click', () => {
    if (box.dataset.state === 'playing') return audio.pause();
    box.dataset.state = 'playing';
    play.setAttribute('aria-label', 'Pause recording');
    void start();
  });
  audio.addEventListener('play', () => {
    box.dataset.state = 'playing';
    play.setAttribute('aria-label', 'Pause recording');
    attach();
    last = 0;
    // Another post's player may have painted over the shared highlights since.
    painted = '';
    if (!frame) frame = requestAnimationFrame(tick);
  });
  audio.addEventListener('pause', () => {
    box.dataset.state = 'paused';
    play.setAttribute('aria-label', 'Play recording');
    sync();
  });
  audio.addEventListener('ended', () => {
    box.dataset.state = 'ended';
    play.setAttribute('aria-label', 'Play recording again');
  });
  audio.addEventListener('loadedmetadata', () => {
    seek.max = String(audio.duration);
    total.textContent = clock(audio.duration);
  });
  audio.addEventListener('seeked', sync);

  seek.addEventListener('input', () => {
    audio.currentTime = Number(seek.value);
    attach();
    if (box.dataset.state === 'idle') post.classList.add('is-listening');
    void load().then(sync);
  });

  const setRate = (r: number, save = false) => {
    audio.playbackRate = r;
    audio.defaultPlaybackRate = r;
    rate.textContent = rateLabel(r);
    rate.setAttribute('aria-label', `Speed ${rateLabel(r)}`);
    if (save) localStorage.setItem(RATE_KEY, String(r));
  };
  const saved = Number(localStorage.getItem(RATE_KEY));
  setRate(saved >= MIN_RATE && saved <= MAX_RATE ? saved : 1);
  initRateDial({
    box,
    seek,
    button: rate,
    still,
    rate: () => audio.playbackRate,
    progress: (ahead = 0) => (audio.currentTime + (audio.paused ? 0 : ahead * audio.playbackRate)) / (duration() || 1),
    set: setRate,
  });
  rate.addEventListener('click', () => {
    const r = audio.playbackRate;
    // From a dialled rate, the next preset up in cycle order, as if it had been on the list.
    const at = RATES.indexOf(r);
    const next = at >= 0 ? RATES[(at + 1) % RATES.length] : (RATES.find((p) => p > r && p >= 1) ?? RATES[RATES.length - 1]);
    setRate(next, true);
  });

  // Clicking a word plays from it, once the post is being listened to. Links, selections and
  // controls keep their own behaviour.
  post.addEventListener('click', (e) => {
    if (!post.classList.contains('is-listening') || !timed.length) return;
    if (!(e.target instanceof Element) || e.target.closest('a, button, input, .listen')) return;
    if (!getSelection()?.isCollapsed) return;
    const caret = caretAt(e.clientX, e.clientY);
    if (!caret || !(caret.node instanceof Text)) return;
    const list = byNode.get(caret.node);
    const k = list?.find((k) => timed[k].end >= caret.offset);
    if (k === undefined) return;
    audio.currentTime = starts[k];
    attach();
    if (audio.paused) play.click();
  });

  if ('mediaSession' in navigator) {
    audio.addEventListener('play', () => {
      navigator.mediaSession.metadata = new MediaMetadata({ title });
    });
  }

  return { pause: () => audio.pause(), toggle: () => play.click() };
}

/** Sets up every player in the feed. `shown` pauses the others when a post turns. */
export function initListen(posts: HTMLElement[], still: MediaQueryList) {
  const players = new Map<HTMLElement, Player>();
  const pauseAll = () => players.forEach((p) => p.pause());
  for (const post of posts) {
    const box = post.querySelector<HTMLElement>('.listen');
    if (box) players.set(post, createPlayer(box, post, still, pauseAll));
  }
  let shown = posts.find((p) => p.classList.contains('is-shown'));
  // Space plays and pauses the open post's recording; a focused control keeps its own Space.
  addEventListener('keydown', (e) => {
    if (e.key !== ' ' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const control = e.target instanceof Element && e.target.closest('button, input, textarea, select, a, [contenteditable]');
    if (control && !control.matches('.listen-seek')) return;
    const player = shown && players.get(shown);
    if (!player) return;
    e.preventDefault();
    player.toggle();
  });
  return {
    shown: (post: HTMLElement) => {
      shown = post;
      players.forEach((p, owner) => owner !== post && p.pause());
    },
  };
}
