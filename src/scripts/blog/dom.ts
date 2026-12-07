/** Throws once with the selector named, so a markup change fails loudly instead of at first use. */
export function req<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`blog: missing ${selector}`);
  return el;
}

export function parentOf(el: Element): HTMLElement {
  if (!el.parentElement) throw new Error('blog: element has no parent');
  return el.parentElement;
}

/** The closest match above an event's target, which may be a non-element such as document. */
export function closestTo<T extends Element>(e: Event, selector: string): T | null {
  return e.target instanceof Element ? e.target.closest<T>(selector) : null;
}

/** A malformed escape in a hash (`#%E0%A4%A`) must not throw. */
export function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
