/** The edit that sets one top-level front matter key to a plain scalar, or removes it when `value`
    is null, as a CodeMirror change so undo and the caret survive. Null when there's nothing to do
    or no front matter block. */
export function setField(src: string, key: string, value: string | null): { from: number; to: number; insert: string } | null {
  const open = src.match(/^---\r?\n/);
  if (!open) return null;
  const start = open[0].length;
  const end = src.slice(start).search(/^---\s*$/m);
  if (end < 0) return null;
  const block = src.slice(start, start + end);
  const line = new RegExp(`^${key}:.*(?:\\r?\\n|$)`, 'm').exec(block);
  const text = value === null ? '' : `${key}: ${value}\n`;
  if (line) {
    if (line[0].trimEnd() === text.trimEnd()) return null;
    return { from: start + line.index, to: start + line.index + line[0].length, insert: text };
  }
  if (value === null) return null;
  return { from: start + end, to: start + end, insert: text };
}
