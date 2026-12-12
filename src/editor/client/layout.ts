// The CSS (editor.css) lays the page out from these data attributes; localStorage keeps them per browser.
import { req } from '../../scripts/blog/dom';

// The preview's wide layout is at least this many CSS pixels across, scaled down to fit the pane,
// so the page's own desktop breakpoints apply.
const WIDE_PX = 1200;

/** A choice from a fixed set, restored on load and saved on every change. */
function remembered<T extends string>(key: string, values: readonly T[], apply: (value: T) => void) {
  const set = (value: T) => {
    apply(value);
    localStorage.setItem(key, value);
  };
  const saved = localStorage.getItem(key) as T | null;
  set(saved && values.includes(saved) ? saved : values[0]);
  return set;
}

export function createLayout({ remeasure }: { remeasure: () => void }) {
  const foldBtn = req<HTMLButtonElement>(document, '#fold-files');
  const unfoldBtn = req<HTMLButtonElement>(document, '#unfold-files');
  // Below 1280px the narrow layout's tabs own the columns, so the fold buttons hide there.
  const setFiles = remembered('editor-files', ['open', 'closed'] as const, (state) => {
    document.body.dataset.files = state;
    for (const b of [foldBtn, unfoldBtn]) b.setAttribute('aria-expanded', String(state === 'open'));
    requestAnimationFrame(remeasure);
  });
  foldBtn.addEventListener('click', () => (setFiles('closed'), unfoldBtn.focus()));
  unfoldBtn.addEventListener('click', () => (setFiles('open'), foldBtn.focus()));

  const foldTools = req<HTMLButtonElement>(document, '#fold-tools');
  const unfoldTools = req<HTMLButtonElement>(document, '#unfold-tools');
  const setTools = remembered('editor-tools', ['open', 'closed'] as const, (state) => {
    document.body.dataset.tools = state;
    for (const b of [foldTools, unfoldTools]) b.setAttribute('aria-expanded', String(state === 'open'));
    requestAnimationFrame(remeasure);
  });
  const toggleTools = () => setTools(document.body.dataset.tools === 'closed' ? 'open' : 'closed');
  foldTools.addEventListener('click', () => (setTools('closed'), unfoldTools.focus()));
  unfoldTools.addEventListener('click', () => (setTools('open'), foldTools.focus()));

  const stage = req<HTMLElement>(document, '#stage');
  const widthBtns = [...document.querySelectorAll<HTMLButtonElement>('.ed-widths button')];
  const fit = () => stage.style.setProperty('--scale', String(stage.clientWidth / Math.max(WIDE_PX, stage.clientWidth)));
  const setWidth = remembered('editor-preview-width', ['narrow', 'wide'] as const, (width) => {
    stage.dataset.width = width;
    for (const b of widthBtns) b.setAttribute('aria-pressed', String(b.dataset.width === width));
    fit();
  });
  new ResizeObserver(fit).observe(stage);
  for (const b of widthBtns) b.addEventListener('click', () => setWidth(b.dataset.width === 'wide' ? 'wide' : 'narrow'));

  return {
    toggleFiles: () => setFiles(document.body.dataset.files === 'closed' ? 'open' : 'closed'),
    toggleTools,
  };
}
