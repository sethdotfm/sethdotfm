/** Snippets: type a trigger, press Tab, then Tab through the fields (Shift-Tab goes back,
 * Escape leaves). Works in Vim's insert mode. A Tab that doesn't follow a trigger does what it
 * always did. */
import { snippet } from '@codemirror/autocomplete';
import { Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';

export interface Snippet {
  trigger: string;
  label: string;
  /** CodeMirror snippet template: `${1:placeholder}` fields, in Tab order. */
  template?: string;
  run?: (view: EditorView, from: number, to: number) => void;
}

const YT_ALLOW = 'accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen';

export const SNIPPETS: Snippet[] = [
  { trigger: 'link', label: 'Link', template: '[${1:text}](${2:https://})${}' },
  { trigger: 'img', label: 'Image', template: '![${1:alt text}](${2:https://})${}' },
  {
    trigger: 'fig',
    label: 'Figure with caption',
    template: '<figure>\n  <img src="${1:https://}" alt="${2:alt text}" />\n  <figcaption>${3:caption}</figcaption>\n</figure>\n${}',
  },
  {
    trigger: 'yt',
    label: 'YouTube embed',
    template: `<figure class="embed">\n  <iframe src="https://www.youtube-nocookie.com/embed/\${1:VIDEO_ID}" title="\${2:title}" allow="${YT_ALLOW}" allowfullscreen></iframe>\n  <figcaption>\${3:caption}</figcaption>\n</figure>\n\${}`,
  },
  { trigger: 'fn', label: 'Footnote', run: footnote },
  { trigger: 'more', label: 'Continue reading break (credits)', template: '<!-- more -->\n${}' },
  { trigger: 'code', label: 'Code block', template: '```${1:lang}\n${2}\n```\n${}' },
  { trigger: 'q', label: 'Quote', template: '> ${1:quote}${}' },
  { trigger: 'h2', label: 'Section heading', template: '## ${1:Heading}${}' },
  { trigger: 'h3', label: 'Subheading', template: '### ${1:Heading}${}' },
  { trigger: 'b', label: 'Bold', template: '**${1:text}**${}' },
  { trigger: 'i', label: 'Italic', template: '*${1:text}*${}' },
  { trigger: 'kbd', label: 'Key', template: '<kbd>${1:K}</kbd>${}' },
  {
    trigger: 'tbl',
    label: 'Table',
    template: '| ${1:Column} | ${2:Column} |\n| --- | --- |\n| ${3} | ${4} |\n${}',
  },
];

const byTrigger = new Map(SNIPPETS.map((s) => [s.trigger, s]));

/** Snippet templates treat `$`, `{`, `}` and `\` as syntax; escape text copied into one. */
const escape = (s: string) => s.replace(/[\\${}]/g, (c) => `\\${c}`);

/** A footnote: the mark goes at the cursor, its note after the current paragraph, numbered after
    the post's existing ones. Tab from the note returns to just after the mark. */
function footnote(view: EditorView, from: number, to: number) {
  const doc = view.state.doc.toString();
  const used = [...doc.matchAll(/\[\^(\d+)\]/g)].map((m) => Number(m[1]));
  const n = used.length ? Math.max(...used) + 1 : 1;
  // The paragraph ends at the next blank line, or the end of the post.
  const blank = /\n[ \t]*\n/g;
  blank.lastIndex = to;
  const end = blank.exec(doc)?.index ?? doc.length;
  const between = doc.slice(to, end);
  const template = `[^${n}]\${2}${escape(between)}\n\n[^${n}]: \${1:note}`;
  snippet(template)(view, null, from, end);
}

function expand(view: EditorView): boolean {
  const sel = view.state.selection.main;
  if (!sel.empty) return false;
  const line = view.state.doc.lineAt(sel.head);
  const before = line.text.slice(0, sel.head - line.from);
  // A footnote mark sits right after its word, so `fn` also works glued on: "claimfn".
  const m = /(?:^|[^\w])(\w+)$/.exec(before) ?? null;
  const word = /\wfn$/.test(before) ? 'fn' : m?.[1];
  const s = word && byTrigger.get(word);
  if (!word || !s) return false;
  const from = sel.head - word.length;
  if (s.run) s.run(view, from, sel.head);
  else snippet(s.template!)(view, null, from, sel.head);
  return true;
}

/** Ahead of Vim and the default keymap, so Tab after a trigger always expands. Inside a snippet,
    the autocomplete package's own Tab moves between fields first. */
export const snippetKeys = Prec.high(keymap.of([{ key: 'Tab', run: expand }]));
