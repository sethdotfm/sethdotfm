// Markdown in the site's colors: structure in ink and weight, links in forest, syntax marks in stone.
import { HighlightStyle } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

export const markdownStyle = HighlightStyle.define([
  { tag: t.heading, fontWeight: '700' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: 'var(--forest)' },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator, t.quote], color: 'var(--stone)' },
  { tag: t.monospace, color: 'var(--forest)' },
  // Front matter keys.
  { tag: [t.propertyName, t.definition(t.propertyName)], color: 'var(--stone)' },
]);
