import type { createGlide } from './glide';
import type { createPull } from './pull';
import type { createSearch } from './search';
import type { Dir } from './turns';

/** Two presses of g within this many ms make the vim `gg`. */
const CHORD_MS = 500;
/** Turn-button fill added per scrolling key press, so three presses turn the page. */
const KEY_PULL = 0.34;

interface Options {
  input: HTMLInputElement;
  search: ReturnType<typeof createSearch>;
  glide: ReturnType<typeof createGlide>;
  pull: ReturnType<typeof createPull>;
  go: (i: number) => void;
  count: number;
  /** Where the feed is headed, which may be a turn in flight. */
  target: () => number;
  /** Posts the search leaves visible, in list order. */
  visible: () => number[];
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function initKeys({ input, search, glide, pull, go, count, target, visible }: Options) {
  // Next or previous among the posts the search leaves visible, in list order.
  const step = (dir: Dir) => {
    const order = visible();
    if (!order.length) return;
    const from = target();
    const at = order.indexOf(from);
    if (at !== -1) return go(order[Math.max(0, Math.min(order.length - 1, at + dir))]);
    const sorted = [...order].sort((a, b) => a - b);
    go(dir === 1 ? (sorted.find((i) => i > from) ?? sorted[sorted.length - 1]) : (sorted.findLast((i) => i < from) ?? sorted[0]));
  };

  let lastG = 0;
  /** Returns true when the key was handled, so the browser's own action is suppressed. */
  const handle = (e: KeyboardEvent): boolean => {
    switch (e.key) {
      case 'j':
      case 'ArrowRight':
        step(1);
        return true;
      case 'k':
      case 'ArrowLeft':
        step(-1);
        return true;
      case 'G': {
        const order = visible();
        go(order.length ? Math.max(...order) : count - 1);
        return true;
      }
      case 'g': {
        if (e.timeStamp - lastG >= CHORD_MS) {
          lastG = e.timeStamp;
          return true;
        }
        lastG = 0;
        const order = visible();
        go(order.length ? Math.min(...order) : 0);
        return true;
      }
      case 'd':
        glide.by(innerHeight / 2);
        return true;
      case 'u':
        glide.by(-innerHeight / 2);
        return true;
      // At an end of the post, the scrolling keys pull the turn button a few presses' worth.
      case 'ArrowDown':
      case 'PageDown':
      case ' ':
        if (!pull.atEdge(1) || e.shiftKey) return false;
        pull.nudge(KEY_PULL, 1);
        return true;
      case 'ArrowUp':
      case 'PageUp':
        if (!pull.atEdge(-1)) return false;
        pull.nudge(KEY_PULL, -1);
        return true;
      case '/':
        search.focus();
        return true;
      case 'Escape':
        if (!input.value) return false;
        search.clear();
        return true;
      default:
        return false;
    }
  };

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && document.activeElement !== input) {
      e.preventDefault();
      return search.focus();
    }
    if (e.target === input) return search.keys(e);
    if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
    if (handle(e)) e.preventDefault();
  });
}
