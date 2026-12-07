/** The read-aloud player (BlogPage.astro, `.listen`), for posts with an `audio` recording: play
 * and pause, the scrubber and clock, and clicking a word to play from it. Timings load on first
 * play (timings.ts); the highlight (highlight.ts), the teleprompter scroll (follow.ts) and the
 * speed button (rate-dial.ts) are their own modules. */

import { clock } from './clock';
import { req } from './dom';
import { createFollow } from './follow';
import { createHighlight } from './highlight';
import { initRate } from './rate-dial';
import { loadTimings, NO_TIMINGS, wordAtPoint } from './timings';

type State = 'idle' | 'playing' | 'paused' | 'ended';

const PLAY_LABEL: Record<State, string> = {
  idle: 'Play recording',
  playing: 'Pause recording',
  paused: 'Play recording',
  ended: 'Play recording again',
};

/** What the player does on its own. Read at each use, so a host can change them while it plays:
 * the editor's preview (src/editor) starts with both off, since they fight editing. */
export interface ListenOptions {
  /** Clicking a word plays from it. */
  wordSeek: boolean;
  /** The teleprompter scroll (follow.ts). */
  follow: boolean;
}

interface Player {
  pause: () => void;
  toggle: () => void;
}

function createPlayer(box: HTMLElement, post: HTMLElement, still: MediaQueryList, options: ListenOptions, onPlay: () => void): Player {
  const audio = req<HTMLAudioElement>(box, 'audio');
  const play = req<HTMLButtonElement>(box, '.listen-play');
  const seek = req<HTMLInputElement>(box, '.listen-seek');
  const elapsed = req<HTMLElement>(box, '.listen-now');
  const total = req<HTMLElement>(box, '.listen-total');
  const wordsUrl = box.dataset.words;
  if (!wordsUrl) throw new Error('listen: missing data-words');

  let state: State = 'idle';
  const setState = (next: State) => {
    state = next;
    box.dataset.state = next;
    play.setAttribute('aria-label', PLAY_LABEL[next]);
  };

  let timings = NO_TIMINGS;
  let loading: Promise<void> | undefined;
  const load = () =>
    (loading ??= loadTimings(wordsUrl, post).then(
      (t) => void (timings = t),
      (err) => console.warn('listen: no word timings', err),
    ));

  const duration = () => (Number.isFinite(audio.duration) ? audio.duration : Number(seek.max));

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

  const highlight = createHighlight(still);
  const follow = createFollow({
    post,
    audio,
    resync: req<HTMLButtonElement>(box, '.listen-sync'),
    still,
    enabled: () => options.follow,
    timings: () => timings,
    playhead,
  });
  initRate({ box, audio, seek, button: req<HTMLButtonElement>(box, '.listen-rate'), still, duration });

  const sync = () => {
    const t = playhead();
    // Not while the thumb is held, or it would fight the drag.
    if (!seek.matches(':active')) seek.value = String(t);
    seek.style.setProperty('--p', String(t / (duration() || 1)));
    seek.setAttribute('aria-valuetext', `${clock(t)} of ${clock(duration())}`);
    elapsed.textContent = clock(t);
    highlight.paint(timings, t);
    return t;
  };

  // currentTime updates only a few times a second, so the highlight runs on frames while playing.
  let frame = 0;
  const tick = (now: number) => {
    follow.step(sync(), now);
    frame = audio.paused ? 0 : requestAnimationFrame(tick);
  };

  const start = async () => {
    onPlay();
    post.classList.add('is-listening');
    await load();
    // The listener may have paused while the timings loaded.
    if (state !== 'playing') return;
    try {
      await audio.play();
    } catch {
      setState('paused');
    }
  };

  play.addEventListener('click', () => {
    if (state === 'playing') {
      setState('paused');
      return audio.pause();
    }
    setState('playing');
    void start();
  });
  audio.addEventListener('play', () => {
    setState('playing');
    follow.attach();
    follow.restart();
    highlight.invalidate();
    if (!frame) frame = requestAnimationFrame(tick);
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: post.dataset.title });
  });
  audio.addEventListener('pause', () => {
    setState('paused');
    sync();
  });
  audio.addEventListener('ended', () => setState('ended'));
  audio.addEventListener('loadedmetadata', () => {
    seek.max = String(audio.duration);
    total.textContent = clock(audio.duration);
  });
  audio.addEventListener('seeked', sync);

  seek.addEventListener('input', () => {
    audio.currentTime = Number(seek.value);
    follow.attach();
    post.classList.add('is-listening');
    void load().then(sync);
  });

  // The editor's preview (src/editor) changes the text under the player: line the words up
  // again, refetching the timings in case they were realigned.
  post.addEventListener('listen:refresh', () => {
    loading = undefined;
    highlight.invalidate();
    if (post.classList.contains('is-listening')) void load().then(sync);
  });

  // Clicking a word plays from it, once the post is being listened to. Links, selections and
  // controls keep their own behaviour.
  post.addEventListener('click', (e) => {
    if (!options.wordSeek || !post.classList.contains('is-listening')) return;
    if (!(e.target instanceof Element) || e.target.closest('a, button, input, .listen')) return;
    if (!getSelection()?.isCollapsed) return;
    const k = wordAtPoint(timings, e.clientX, e.clientY);
    if (k === undefined) return;
    audio.currentTime = timings.starts[k];
    follow.attach();
    if (audio.paused) play.click();
  });

  return { pause: () => audio.pause(), toggle: () => play.click() };
}

/** Sets up every player in the feed. `shown` pauses the others when a post turns. */
export function initListen(posts: HTMLElement[], still: MediaQueryList, options: ListenOptions = { wordSeek: true, follow: true }) {
  const players = new Map<HTMLElement, Player>();
  const pauseAll = () => players.forEach((p) => p.pause());
  for (const post of posts) {
    const box = post.querySelector<HTMLElement>('.listen');
    if (box) players.set(post, createPlayer(box, post, still, options, pauseAll));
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
