// The preview frame's own script (Preview.astro and CreditsPreview.astro). It keeps one <article> for the life of the frame
// and patches its header and body when a new render arrives, so the read-aloud player and its
// <audio> survive edits; the player is told to line its words up again afterwards.
import { initListen, type ListenOptions } from '../scripts/blog/listen';

export interface PreviewApi {
  /** Put a rendered article in place. Returns the live article. */
  swap(html: string): HTMLElement;
  article(): HTMLElement | null;
  /** The preview player's options, read live; both start off, since they fight editing. */
  player: ListenOptions;
}

const PATCHED = ['.post-head', '.prose'];

export function initPreview() {
  const feed = document.querySelector<HTMLElement>('.feed')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const player: ListenOptions = { wordSeek: false, follow: false };
  let article: HTMLElement | null = null;

  const swap = (html: string) => {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const next = tpl.content.querySelector<HTMLElement>('article')!;
    // Patching swaps these parts and keeps the rest (the player); an article without them swaps whole.
    if (!PATCHED.every((part) => next.querySelector(part))) {
      if (article) article.replaceWith(next);
      else feed.replaceChildren(next);
      article = next;
      return article;
    }
    if (!article) {
      feed.replaceChildren(next);
      article = next;
      if (article.querySelector('.listen')) initListen([article], still, player);
      return article;
    }
    // The render's classes, plus the one the player sets.
    const listening = article.classList.contains('is-listening');
    for (const name of ['id', 'data-title', 'aria-labelledby', 'class']) {
      const v = next.getAttribute(name);
      if (v === null) article.removeAttribute(name);
      else article.setAttribute(name, v);
    }
    article.classList.toggle('is-listening', listening);
    for (const part of PATCHED) article.querySelector(part)!.replaceWith(next.querySelector(part)!);

    const box = article.querySelector<HTMLElement>('.listen');
    const nextBox = next.querySelector<HTMLElement>('.listen');
    if (box && nextBox) {
      // Same player; a different or re-made recording.
      const audio = box.querySelector('audio')!;
      const src = nextBox.querySelector('audio')!.getAttribute('src')!;
      if (box.dataset.words !== nextBox.dataset.words || audio.getAttribute('src') !== src) {
        audio.pause();
        audio.setAttribute('src', src);
        audio.load();
        box.dataset.words = nextBox.dataset.words;
      }
      article.dispatchEvent(new Event('listen:refresh'));
    } else if (box) {
      box.querySelector('audio')!.pause();
      box.remove();
    } else if (nextBox) {
      article.querySelector('.post-head')!.after(nextBox);
      initListen([article], still, player);
    }
    return article;
  };

  // See editor.ts: skip the reload that follows the editor's own save.
  import.meta.hot?.on('vite:beforeFullReload', (payload: { path?: string }) => {
    const parent = window.parent as unknown as { blogEditorQuiet?: () => boolean };
    if (parent.blogEditorQuiet?.()) payload.path = '/blog-editor-skip-reload.html';
  });

  (window as unknown as { previewApi: PreviewApi }).previewApi = { swap, article: () => article, player };
}
