/** Opens the credits' photos and loops in a modal at full size. Styles in credits.css (.lightbox). */
export function initLightbox(selector: string) {
  const media = [...document.querySelectorAll<HTMLImageElement | HTMLVideoElement>(selector)];
  if (media.length === 0) return;

  const dialog = document.createElement('dialog');
  dialog.className = 'lightbox';
  dialog.innerHTML = `<button class="lightbox-close" type="button" aria-label="Close">×</button><figure><div class="lightbox-frame"></div><figcaption></figcaption></figure>`;
  document.body.append(dialog);
  const frame = dialog.querySelector<HTMLElement>('.lightbox-frame')!;
  const caption = dialog.querySelector<HTMLElement>('figcaption')!;
  const close = () => dialog.close();
  dialog.querySelector('.lightbox-close')!.addEventListener('click', close);
  // A click anywhere but the picture, its caption or a video's controls closes.
  dialog.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('img, video, figcaption')) close();
  });
  // Stop a loop once the closing fade ends so it doesn't play unseen.
  dialog.addEventListener('close', () => setTimeout(() => dialog.open || frame.replaceChildren(), 300));

  const open = (el: HTMLImageElement | HTMLVideoElement) => {
    let big: HTMLImageElement | HTMLVideoElement;
    if (el instanceof HTMLVideoElement) {
      big = Object.assign(document.createElement('video'), {
        src: el.currentSrc || el.src,
        poster: el.poster,
        muted: true,
        loop: true,
        autoplay: true,
        playsInline: true,
        controls: true,
      });
      big.setAttribute('aria-label', el.getAttribute('aria-label') ?? '');
    } else {
      // The widest srcset candidate; Markdown images have only a src.
      const widest = el.srcset.split(',').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean).at(-1);
      big = Object.assign(document.createElement('img'), { src: widest || el.currentSrc || el.src, alt: el.alt });
    }
    frame.replaceChildren(big);
    const text = el.closest('figure')?.querySelector('figcaption')?.textContent ?? '';
    caption.textContent = text;
    caption.hidden = !text;
    dialog.showModal();
  };

  for (const el of media) {
    el.classList.add('zoomable');
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `Open ${el instanceof HTMLVideoElement ? 'video' : 'photo'}: ${el.getAttribute('alt') ?? el.getAttribute('aria-label') ?? ''}`);
    el.addEventListener('click', () => open(el));
    el.addEventListener('keydown', (e) => {
      const { key } = e as KeyboardEvent;
      if (key !== 'Enter' && key !== ' ') return;
      e.preventDefault();
      open(el);
    });
  }
}
