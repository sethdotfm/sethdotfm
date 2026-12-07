/** The speed button. A click steps through presets; press and hold (or swipe) to turn the
 * scrubber into a speed ruler. The speed is remembered. Styles: listen.css, `.listen-dial`. */

import { req } from './dom';

const PRESETS = [1, 1.25, 1.5, 2, 0.75];
const STORE_KEY = 'listen-rate';
const MIN_RATE = 0.5;
const MAX_RATE = 3;
/** A rate within this of a quarter step snaps to it. */
const DETENT = 0.03;
const HOLD_MS = 260;
/** Sideways travel, in px, that opens the dial before the hold time is up. */
const SWIPE_PX = 8;
/** Matches the close transition in listen.css. */
const CLOSE_MS = 420;

const frac = (r: number) => (r - MIN_RATE) / (MAX_RATE - MIN_RATE);
const clampRate = (r: number) => Math.min(MAX_RATE, Math.max(MIN_RATE, r));
const rateLabel = (r: number) => `${Number(r.toFixed(2))}×`;

/** From a dialled rate, the next preset up in cycle order, as if it had been on the list. */
function nextPreset(r: number) {
  const at = PRESETS.indexOf(r);
  if (at >= 0) return PRESETS[(at + 1) % PRESETS.length];
  return PRESETS.find((p) => p > r && p >= 1) ?? PRESETS[PRESETS.length - 1];
}

interface RateOptions {
  box: HTMLElement;
  audio: HTMLAudioElement;
  seek: HTMLInputElement;
  button: HTMLButtonElement;
  still: MediaQueryList;
  /** The recording's length in s. */
  duration: () => number;
}

export function initRate({ box, audio, seek, button, still, duration }: RateOptions) {
  const rate = () => audio.playbackRate;
  /** Sets the speed; `save` remembers it for the next visit. */
  const set = (r: number, save: boolean) => {
    audio.playbackRate = r;
    audio.defaultPlaybackRate = r;
    button.textContent = rateLabel(r);
    button.setAttribute('aria-label', `Speed ${rateLabel(r)}`);
    if (save) localStorage.setItem(STORE_KEY, String(r));
  };
  const saved = Number(localStorage.getItem(STORE_KEY));
  set(saved >= MIN_RATE && saved <= MAX_RATE ? saved : 1, false);

  /** Where the playhead is, 0 to 1, `ahead` seconds of wall time from now. */
  const progress = (ahead: number) => (audio.currentTime + (audio.paused ? 0 : ahead * rate())) / (duration() || 1);

  const dial = document.createElement('div');
  dial.className = 'listen-dial';
  dial.setAttribute('aria-hidden', 'true');
  dial.innerHTML =
    '<div class="listen-dial-scale"><div class="listen-dial-ticks"></div>' +
    [0.5, 1, 1.5, 2, 2.5, 3].map((r) => `<span style="--at:${frac(r)}">${r}×</span>`).join('') +
    '</div><i class="listen-dial-thumb"></i>';
  box.append(dial);
  const thumb = req<HTMLElement>(dial, '.listen-dial-thumb');

  let down: { x: number; id: number; rate: number } | null = null;
  let open = false;
  let timer = 0;
  let closing = 0;
  let swallowClick = false;
  let detent = NaN;

  const place = (f: number) => dial.style.setProperty('--d', String(f));

  const show = () => {
    if (open) return;
    open = true;
    clearTimeout(closing);
    dial.style.left = `${seek.offsetLeft}px`;
    dial.style.width = `${seek.offsetWidth}px`;
    dial.style.top = `${seek.offsetTop}px`;
    dial.style.height = `${seek.offsetHeight}px`;
    const from = progress(0);
    dial.style.setProperty('--o', String(from));
    dial.classList.add('is-dragging');
    place(from);
    void dial.offsetWidth;
    dial.classList.remove('is-dragging');
    box.dataset.dial = 'open';
    place(frac(rate()));
  };

  const hide = () => {
    if (!open) return;
    open = false;
    // Where the playhead will be when the glide ends, so the thumb hands over without a hop.
    const to = progress(still.matches ? 0 : CLOSE_MS / 1000);
    dial.style.setProperty('--o', String(to));
    place(to);
    box.dataset.dial = 'closing';
    closing = window.setTimeout(() => delete box.dataset.dial, still.matches ? 0 : CLOSE_MS);
  };

  const pop = () => {
    if (still.matches) return;
    thumb.animate([{ scale: 1.35 }, { scale: 1 }], { duration: 220, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    navigator.vibrate?.(6);
  };

  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    down = { x: e.clientX, id: e.pointerId, rate: rate() };
    button.setPointerCapture(e.pointerId);
    timer = window.setTimeout(show, HOLD_MS);
  });

  button.addEventListener('pointermove', (e) => {
    if (!down || e.pointerId !== down.id) return;
    const dx = e.clientX - down.x;
    if (!open && Math.abs(dx) > SWIPE_PX) (clearTimeout(timer), show());
    if (!open) return;
    dial.classList.add('is-dragging');
    let r = clampRate(down.rate + (dx / (dial.offsetWidth - thumb.offsetWidth)) * (MAX_RATE - MIN_RATE));
    const quarter = Math.round(r * 4) / 4;
    if (Math.abs(r - quarter) < DETENT) {
      if (quarter !== detent) pop();
      r = detent = quarter;
    } else {
      detent = NaN;
      r = Math.round(r * 100) / 100;
    }
    place(frac(r));
    set(r, false);
  });

  const release = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    clearTimeout(timer);
    down = null;
    dial.classList.remove('is-dragging');
    if (!open) return;
    swallowClick = e.type === 'pointerup';
    set(rate(), true);
    hide();
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  // Keeps mouse focus off the button, so Space still plays and pauses after a click.
  button.addEventListener('mousedown', (e) => e.preventDefault());
  // A long press would otherwise open the touch callout or context menu.
  button.addEventListener('contextmenu', (e) => e.preventDefault());

  // The click that ends a hold or swipe isn't a step to the next preset.
  button.addEventListener('click', () => {
    if (swallowClick) swallowClick = false;
    else set(nextPreset(rate()), true);
  });

  button.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 }[e.key];
    if (!step) return;
    e.preventDefault();
    set(clampRate(Math.round((rate() + step) * 100) / 100), true);
  });
}
