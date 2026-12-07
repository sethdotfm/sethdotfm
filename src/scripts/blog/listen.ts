/** The read-aloud player (BlogPage.astro, `.listen`), for posts with an `audio` recording.
 *
 * The words are marked with the CSS Custom Highlight API, so the post's DOM is never touched:
 * one Range covers everything already read and one the word being spoken, and CSS colours them
 * (blog.css, `::highlight(listen-read)` and `::highlight(listen-now)`). Without the API the
 * player still plays. Timings load on first play from `/audio/<id>.words.json` and are lined up
 * with the rendered words then (align.ts). */

import { align, norm, splitTimed, words, type TimedWord } from './align';
import { req } from './dom';

const RATES = [1, 1.25, 1.5, 2, 0.75];
const RATE_KEY = 'listen-rate';
/** After the reader scrolls, the page leaves the scroll to them this long before following again. */
const HANDS_OFF_MS = 4000;
/** The spoken word is kept between these fractions of the viewport height. */
const FOLLOW_TOP = 0.12;
const FOLLOW_BOTTOM = 0.78;
/** Where a followed word lands. */
const FOLLOW_AT = 0.35;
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

const rateLabel = (r: number) => `${r}×`;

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
}

function createPlayer(box: HTMLElement, post: HTMLElement, still: MediaQueryList, onPlay: () => void): Player {
  const audio = req<HTMLAudioElement>(box, 'audio');
  const play = req<HTMLButtonElement>(box, '.listen-play');
  const seek = req<HTMLInputElement>(box, '.listen-seek');
  const now = req<HTMLElement>(box, '.listen-now');
  const total = req<HTMLElement>(box, '.listen-total');
  const rate = req<HTMLButtonElement>(box, '.listen-rate');
  const title = post.dataset.title ?? '';
  const highlights = typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null;

  // Page words that got a time, in order, with their times alongside.
  let timed: PageWord[] = [];
  let starts = new Float64Array(0);
  let ends = new Float64Array(0);
  let byNode = new Map<Text, number[]>();
  let loading: Promise<void> | null = null;
  let spoken = -1;
  let handsOffUntil = 0;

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

  const paint = (k: number) => {
    if (k === spoken || !highlights) return;
    spoken = k;
    highlights.delete('listen-read');
    highlights.delete('listen-now');
    if (k < 0 || !timed.length) return;
    const word = timed[k];
    if (k > 0) highlights.set('listen-read', new Highlight(rangeOf(timed[0], timed[k - 1])));
    highlights.set('listen-now', new Highlight(rangeOf(word, word)));
    follow(word);
  };

  // Keeps the spoken word on screen, unless the reader has taken the scroll or asks for less motion.
  const follow = (word: PageWord) => {
    if (still.matches || audio.paused || performance.now() < handsOffUntil || !post.classList.contains('is-shown')) return;
    const rect = rangeOf(word, word).getBoundingClientRect();
    if (rect.top >= innerHeight * FOLLOW_TOP && rect.bottom <= innerHeight * FOLLOW_BOTTOM) return;
    scrollTo({ top: scrollY + rect.top - innerHeight * FOLLOW_AT, behavior: 'smooth' });
  };
  for (const type of ['wheel', 'touchmove', 'keydown'] as const) {
    addEventListener(type, () => (handsOffUntil = performance.now() + HANDS_OFF_MS), { passive: true });
  }

  const sync = () => {
    const t = audio.currentTime;
    // Not while the thumb is held, or it would fight the drag.
    if (!seek.matches(':active')) seek.value = String(t);
    seek.style.setProperty('--p', String(t / (duration() || 1)));
    seek.setAttribute('aria-valuetext', `${clock(t)} of ${clock(duration())}`);
    now.textContent = clock(t);
    paint(wordAt(t));
  };

  // currentTime updates only a few times a second, so the highlight runs on frames while playing.
  let frame = 0;
  const tick = () => {
    sync();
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
    handsOffUntil = 0;
    // Another post's player may have painted over the shared highlights since.
    spoken = -2;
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
    if (box.dataset.state === 'idle') post.classList.add('is-listening');
    void load().then(sync);
  });

  const setRate = (r: number) => {
    audio.playbackRate = r;
    audio.defaultPlaybackRate = r;
    rate.textContent = rateLabel(r);
    rate.setAttribute('aria-label', `Speed ${rateLabel(r)}`);
  };
  const saved = Number(localStorage.getItem(RATE_KEY));
  setRate(RATES.includes(saved) ? saved : 1);
  rate.addEventListener('click', () => {
    const next = RATES[(RATES.indexOf(audio.playbackRate) + 1) % RATES.length] ?? 1;
    setRate(next);
    localStorage.setItem(RATE_KEY, String(next));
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
    if (audio.paused) play.click();
  });

  if ('mediaSession' in navigator) {
    audio.addEventListener('play', () => {
      navigator.mediaSession.metadata = new MediaMetadata({ title });
    });
  }

  return { pause: () => audio.pause() };
}

/** Sets up every player in the feed. `shown` pauses the others when a post turns. */
export function initListen(posts: HTMLElement[], still: MediaQueryList) {
  const players = new Map<HTMLElement, Player>();
  const pauseAll = () => players.forEach((p) => p.pause());
  for (const post of posts) {
    const box = post.querySelector<HTMLElement>('.listen');
    if (box) players.set(post, createPlayer(box, post, still, pauseAll));
  }
  return {
    shown: (post: HTMLElement) => players.forEach((p, owner) => owner !== post && p.pause()),
  };
}
