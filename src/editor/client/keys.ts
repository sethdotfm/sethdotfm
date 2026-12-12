// Shortcut labels in the platform's own notation; editor.ts's onKeys matches the same keys.
export const MAC = /Mac|iPhone|iPad/.test(navigator.platform);

const NAMES: Record<string, [mac: string, pc: string]> = {
  mod: ['⌘', 'Ctrl+'],
  alt: ['⌥', 'Alt+'],
  enter: ['↩', 'Enter'],
};

/** "alt+W" becomes "⌥W" on a Mac and "Alt+W" elsewhere. */
export const keyLabel = (keys: string) =>
  keys
    .split(' / ')
    .map((combo) => combo.split('+').map((k) => NAMES[k.toLowerCase()]?.[MAC ? 0 : 1] ?? k).join(''))
    .join(' / ');

/** Fills [data-keys] elements, and the titles of those that also carry data-tip. */
export function labelKeys(root: ParentNode = document) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-keys]')) {
    const label = keyLabel(el.dataset.keys!);
    if (el.dataset.tip) el.title = `${el.dataset.tip} (${label})`;
    else el.textContent = label;
  }
}
