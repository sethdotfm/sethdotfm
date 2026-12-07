// The preview frame's own script (Preview.astro). It keeps one <article> for the life of the frame
// and patches its header and body when a new render arrives, so the read-aloud player and its
// <audio> survive edits; the player is told to line its words up again afterwards.
import { initListen } from '../scripts/blog/listen';

export interface PreviewApi {
  /** Put a rendered article in place. Returns the live article. */
  swap(html: string): HTMLElement;
  article(): HTMLElement | null;
}

export function initPreview() {
  const feed = document.querySelector<HTMLElement>('.feed')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let article: HTMLElement | null = null;
  let listening = false;

  const swap = (html: string) => {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const next = tpl.content.querySelector<HTMLElement>('article')!;
    if (!article) {
      feed.replaceChildren(next);
      article = next;
    } else {
      for (const name of ['id', 'data-title', 'aria-labelledby', 'class']) {
        const v = next.getAttribute(name);
        if (v === null) article.removeAttribute(name);
        else article.setAttribute(name, v);
      }
      // Keep the classes the player sets.
      if (listening) article.classList.add('is-listening');
      for (const part of ['.post-head', '.prose']) article.querySelector(part)!.replaceWith(next.querySelector(part)!);
    }
    const box = article.querySelector<HTMLElement>('.listen');
    const nextBox = next === article ? null : next.querySelector<HTMLElement>('.listen');
    if (next !== article) {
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
      } else if (box && !nextBox) {
        box.querySelector('audio')!.pause();
        box.remove();
      } else if (!box && nextBox) {
        article.querySelector('.post-head')!.after(nextBox);
      }
    }
    const live = article.querySelector<HTMLElement>('.listen');
    if (live && !live.dataset.ready) {
      live.dataset.ready = '';
      // One player per box. Its resync button lives on the body; drop any from an older box.
      initListen([article], still).shown(article);
      new MutationObserver(() => (listening = article!.classList.contains('is-listening'))).observe(article, {
        attributeFilter: ['class'],
      });
    } else if (live) {
      article.dispatchEvent(new Event('listen:refresh'));
    }
    return article;
  };

  // See editor.ts: skip the reload that follows the editor's own save.
  import.meta.hot?.on('vite:beforeFullReload', (payload: { path?: string }) => {
    const parent = window.parent as unknown as { blogEditorQuiet?: () => boolean };
    if (parent.blogEditorQuiet?.()) payload.path = '/blog-editor-skip-reload.html';
  });

  (window as unknown as { previewApi: PreviewApi }).previewApi = { swap, article: () => article };
  window.parent.postMessage({ type: 'preview-ready' }, location.origin);
}
