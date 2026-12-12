// The practice curriculum: motions, then edits, then the editor's own keys. Each level's ghost is
// its shortest known key sequence and sets its par; the passages are sample credit write-ups.

/** What a target can see of the editor after each key. */
export interface Ctx {
  doc: string;
  cursor: number;
  register(name: string): string;
  /** A mark's offset, or null when it isn't set. */
  mark(name: string): number | null;
  /** Practice ex commands run this attempt, with the buffer as it stood when each ran. */
  ran: Map<string, { doc: string; arg: string }>;
  /** How Insert mode was last left: 'jk', 'esc' or null. */
  leftWith: string | null;
}

export type Target =
  | { kind: 'cursor'; at: number; label: string }
  | { kind: 'text'; goal: string; label: string; also?: (c: Ctx) => boolean }
  | { kind: 'check'; label: string; test: (c: Ctx) => boolean; at?: number };

export interface Level {
  id: string;
  section: string;
  title: string;
  goal: string;
  keys: [keys: string, meaning: string][];
  text: string;
  start: number;
  targets: Target[];
  /** Vim key notation: `<Esc>`, `<CR>`, `<Tab>`, `<C-r>`; any other character is one key. */
  ghost: string;
  /** Changes made after load, each its own undo step. */
  history?: [find: string, replace: string][];
}

export const PASSAGE = `---
title: Riverside Lights
role: Lighting designer
date: 2025-06-14
---

The festival wanted the river at dusk. We hung forty fixtures along the
north bank and ran them all from one console in the old boathouse.

Rain pushed the load-in back a day, so the crew focused the rig in two
hours on opening night. Nothing was cut, and every cue ran clean.

- Fixtures: 24 wash, 16 beam
  - Spares: two of each
- Console: a borrowed compact desk

See the [photo set](https://example.com/riverside) for the whole rig.`;

const EARLIER = `## Earlier work

Harbour Run, 2024
Night Market, 2023
Winter Pier, 2023
Studio Open Day, 2022`;

/** The offset of the nth match of `needle`, plus `delta`. */
function at(text: string, needle: string, nth = 1, delta = 0) {
  let i = -1;
  for (let k = 0; k < nth; k++) {
    i = text.indexOf(needle, i + 1);
    if (i < 0) throw new Error(`practice: no ${nth}× "${needle}"`);
  }
  return i + delta;
}

/** The offset of a 1-based line and 0-based column. */
function lc(text: string, line: number, col = 0) {
  const lines = text.split('\n');
  if (line > lines.length || col > lines[line - 1].length) throw new Error(`practice: no ${line}:${col}`);
  return lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + col;
}

/** `text` with its nth `find` replaced. */
function swap(text: string, find: string, replace: string, nth = 1) {
  const i = at(text, find, nth);
  return text.slice(0, i) + replace + text.slice(i + find.length);
}

const swaps = (text: string, ...pairs: [string, string][]) => pairs.reduce((s, [f, r]) => swap(s, f, r), text);

const cursor = (at: number, label: string): Target => ({ kind: 'cursor', at, label });
const text = (goal: string, label = 'Make the buffer match the goal'): Target => ({ kind: 'text', goal, label });

const P = PASSAGE;
const MOTIONS = 'Motions';
const EDITS = 'Edits';
const OWN = "The editor's own";

const withFigure = swap(
  P,
  P.slice(at(P, '- Fixtures')),
  '<figure>\n  <img src="/riverside/dusk.jpg" alt="The north bank at dusk" />\n  <figcaption>Draft caption</figcaption>\n</figure>',
);
const titled = swaps(P, ['title: Riverside Lights', 'title: Riverside Lights (working title)\nsummary: "Forty lights, one river"']);
const typos = swaps(P, ['festival', 'festivval'], ['river', 'rixer']);
const swapped = swaps(P, ['the river', 'teh river'], ['the rig', 'rig the']);
const tail = `${P}\n\n`;

export const LEVELS: Level[] = [
  {
    id: 'hjkl',
    section: MOTIONS,
    title: 'Four directions',
    goal: 'Move onto each highlighted letter in turn. Keep your fingers on the home row.',
    keys: [['h j k l', 'left, down, up, right']],
    text: P,
    start: lc(P, 7),
    targets: [cursor(lc(P, 8, 2), 'The r in “north”'), cursor(lc(P, 7, 1), 'The h in “The”')],
    ghost: 'jllkh',
  },
  {
    id: 'words',
    section: MOTIONS,
    title: 'Words',
    goal: 'Hop by words instead of letters: forward to a word’s start, to its end, and back.',
    keys: [
      ['w', 'next word’s start'],
      ['e', 'this or next word’s end'],
      ['b', 'back to a word’s start'],
    ],
    text: P,
    start: lc(P, 7),
    targets: [
      cursor(at(P, 'wanted'), 'Start of “wanted”'),
      cursor(at(P, 'river', 1, 4), 'End of “river”'),
      cursor(at(P, 'river'), 'Start of “river”'),
    ],
    ghost: 'wweeeb',
  },
  {
    id: 'line-ends',
    section: MOTIONS,
    title: 'Line ends',
    goal: 'Jump to the end of the line, its very start, then its first character that isn’t a space.',
    keys: [
      ['$', 'end of line'],
      ['0', 'column zero'],
      ['^', 'first non-blank'],
    ],
    text: P,
    start: at(P, 'Spares'),
    targets: [
      cursor(at(P, 'two of each', 1, 10), 'The last letter'),
      cursor(lc(P, 14), 'Column zero'),
      cursor(at(P, '- Spares'), 'The dash'),
    ],
    ghost: '$0^',
  },
  {
    id: 'top-bottom',
    section: MOTIONS,
    title: 'Top and bottom',
    goal: 'Go to the last line, then back to the first.',
    keys: [
      ['G', 'last line'],
      ['gg', 'first line'],
    ],
    text: P,
    start: at(P, 'Rain'),
    targets: [cursor(at(P, 'See the'), 'The last line'), cursor(0, 'The first line')],
    ghost: 'Ggg',
  },
  {
    id: 'counts',
    section: MOTIONS,
    title: 'Counts',
    goal: 'A number before a motion repeats it. Count the words (the full stop is one), then the lines: the relative numbers in the gutter do the counting for you.',
    keys: [
      ['10w', 'ten words on'],
      ['4j', 'four lines down'],
    ],
    text: P,
    start: lc(P, 7),
    targets: [cursor(at(P, 'forty'), '“forty”, ten words on'), cursor(lc(P, 11, 47), 'Four lines below it')],
    ghost: '10w4j',
  },
  {
    id: 'find',
    section: MOTIONS,
    title: 'Find in the line',
    goal: 'Jump straight to a character on the line. ; repeats the last find, and , repeats it backwards.',
    keys: [
      ['f{char}', 'onto the next {char}'],
      ['t{char}', 'just before it'],
      [';', 'repeat the find'],
      [',', 'repeat it backwards'],
    ],
    text: P,
    start: lc(P, 11),
    targets: [
      cursor(at(P, 'night.', 1, 5), 'The full stop'),
      cursor(at(P, 'cue'), 'The c of “cue”'),
      cursor(at(P, 'cut'), 'Back to the c of “cut”'),
      cursor(at(P, 'and every'), 'Just before the n of “and”'),
    ],
    ghost: 'f.fc;,tn',
  },
  {
    id: 'brackets',
    section: MOTIONS,
    title: 'Matching brackets',
    goal: '% jumps to the bracket that pairs with the one under (or after) the cursor.',
    keys: [['%', 'matching bracket']],
    text: P,
    start: at(P, 'See the'),
    targets: [cursor(at(P, '](', 1), 'The ] after “photo set”'), cursor(at(P, 'riverside)', 1, 9), 'The ) after the address')],
    ghost: '%l%',
  },
  {
    id: 'paragraphs',
    section: MOTIONS,
    title: 'Paragraphs',
    goal: 'Braces jump between blank lines, a paragraph at a time.',
    keys: [
      ['}', 'next blank line'],
      ['{', 'previous blank line'],
    ],
    text: P,
    start: lc(P, 7),
    targets: [cursor(lc(P, 12), 'The blank line after the rain'), cursor(lc(P, 16), 'The blank line after the list'), cursor(lc(P, 9), 'Back up to the first blank line')],
    ghost: '}}}{{',
  },
  {
    id: 'search',
    section: MOTIONS,
    title: 'Search',
    goal: 'Search for “rig”, step to the next match, then back.',
    keys: [
      ['/text↵', 'search forward'],
      ['n', 'next match'],
      ['N', 'previous match'],
      ['?text↵', 'search backward'],
    ],
    text: P,
    start: lc(P, 7),
    targets: [cursor(at(P, 'rig in'), 'The first “rig”'), cursor(at(P, 'rig.'), 'The next one'), cursor(at(P, 'rig in'), 'Back to the first')],
    ghost: '/rig<CR>nN',
  },
  {
    id: 'marks',
    section: MOTIONS,
    title: 'Marks',
    goal: 'Leave mark a on “crew”, go to the bottom, and jump back to the mark.',
    keys: [
      ['m{a-z}', 'set a mark'],
      ['`a', 'back to mark a, exactly'],
      ["'a", 'back to its line'],
    ],
    text: P,
    start: at(P, 'crew'),
    targets: [
      { kind: 'check', label: 'Mark a on “crew”', test: (c) => c.mark('a') === at(P, 'crew'), at: at(P, 'crew') },
      cursor(at(P, 'See the'), 'The last line'),
      cursor(at(P, 'crew'), 'Back on “crew”'),
    ],
    ghost: 'maG`a',
  },
  {
    id: 'insert',
    section: EDITS,
    title: 'Insert and append',
    goal: 'Make it the wide river, and forty-two fixtures. Escape returns to Normal mode.',
    keys: [
      ['i', 'insert before the cursor'],
      ['a', 'append after it'],
      ['Esc', 'back to Normal mode'],
    ],
    text: P,
    start: at(P, 'river'),
    targets: [text(swaps(P, ['the river', 'the wide river'], ['forty', 'forty-two']))],
    ghost: 'iwide <Esc>fya-two<Esc>',
  },
  {
    id: 'open-line',
    section: EDITS,
    title: 'Open a line',
    goal: 'Add a Haze item above the fixtures and a Cable item below the console.',
    keys: [
      ['O', 'open a line above'],
      ['o', 'open a line below'],
    ],
    text: P,
    start: at(P, '- Fixtures'),
    targets: [text(swaps(P, ['- Fixtures', '- Haze\n- Fixtures'], ['compact desk', 'compact desk\n- Cable']))],
    ghost: 'O- Haze<Esc>3jo- Cable<Esc>',
  },
  {
    id: 'line-insert',
    section: EDITS,
    title: 'Line start and end',
    goal: 'Make Harbour Run a list item and add “lights” to its end, wherever the cursor starts on the line.',
    keys: [
      ['I', 'insert at the first non-blank'],
      ['A', 'append at the line’s end'],
    ],
    text: EARLIER,
    start: at(EARLIER, 'Run'),
    targets: [text(swap(EARLIER, 'Harbour Run, 2024', '- Harbour Run, 2024, lights'))],
    ghost: 'I- <Esc>A, lights<Esc>',
  },
  {
    id: 'x-r',
    section: EDITS,
    title: 'Fix a letter',
    goal: 'Two typos: delete the extra v, and replace the x.',
    keys: [
      ['x', 'delete the letter'],
      ['r{char}', 'replace it with {char}'],
    ],
    text: typos,
    start: lc(typos, 7),
    targets: [text(P)],
    ghost: 'fvxfxrv',
  },
  {
    id: 'delete',
    section: EDITS,
    title: 'Delete words',
    goal: 'Cut “all” and “old” from the second line. d takes a motion: dw deletes to the next word.',
    keys: [
      ['dw', 'delete a word'],
      ['5w', 'count, then move'],
      ['d$ or D', 'delete to the line’s end'],
    ],
    text: P,
    start: lc(P, 8),
    targets: [text(swaps(P, ['all from', 'from'], ['old boathouse', 'boathouse']))],
    ghost: '5wdw5wdw',
  },
  {
    id: 'change',
    section: EDITS,
    title: 'Change',
    goal: 'Make it thirty fixtures, and change the rest of the line to “on the”. c deletes and leaves you in Insert mode.',
    keys: [
      ['cw', 'change a word'],
      ['C', 'change to the line’s end'],
    ],
    text: P,
    start: at(P, 'forty'),
    targets: [text(swap(P, 'forty fixtures along the', 'thirty fixtures on the'))],
    ghost: 'cwthirty<Esc>2wCon the<Esc>',
  },
  {
    id: 'lines',
    section: EDITS,
    title: 'Move and copy lines',
    goal: 'Move the console to the top of the list, then copy the spares line under it.',
    keys: [
      ['dd', 'delete (cut) the line'],
      ['yy', 'yank (copy) the line'],
      ['p / P', 'put below / above'],
    ],
    text: P,
    start: at(P, '- Console'),
    targets: [
      text(
        swap(
          P,
          '- Fixtures: 24 wash, 16 beam\n  - Spares: two of each\n- Console: a borrowed compact desk',
          '- Console: a borrowed compact desk\n  - Spares: two of each\n- Fixtures: 24 wash, 16 beam\n  - Spares: two of each',
        ),
      ),
    ],
    ghost: 'dd{p2jyy2kp',
  },
  {
    id: 'objects',
    section: EDITS,
    title: 'Text objects',
    goal: 'The crew “lit” the rig, and the load-in wasn’t pushed “back”. A text object acts on the whole word, wherever the cursor sits in it.',
    keys: [
      ['ciw', 'change inner word'],
      ['daw', 'delete a word and its space'],
      ['F{char}', 'find backwards'],
    ],
    text: P,
    start: at(P, 'focused', 1, 2),
    targets: [text(swaps(P, ['back a day', 'a day'], ['focused', 'lit']))],
    ghost: 'ciwlit<Esc>Fkdaw',
  },
  {
    id: 'quotes',
    section: EDITS,
    title: 'Quotes and brackets',
    goal: 'Drop the “(working title)” and its space, and change the summary inside its quotes.',
    keys: [
      ['da(', 'delete around the brackets'],
      ['ci"', 'change inside the quotes'],
    ],
    text: titled,
    start: at(titled, 'working'),
    targets: [text(swaps(P, ['title: Riverside Lights', 'title: Riverside Lights\nsummary: "Three nights"']))],
    ghost: 'da(xjci"Three nights<Esc>',
  },
  {
    id: 'blocks',
    section: EDITS,
    title: 'Paragraphs and tags',
    goal: 'Delete the rain paragraph, then caption the figure “Dusk”. Vim’s tag object (cit) can’t see HTML inside Markdown in this editor, so change up to the next < instead.',
    keys: [
      ['dap', 'delete a paragraph'],
      ['ct<', 'change up to the <'],
    ],
    text: withFigure,
    start: at(withFigure, 'Rain'),
    targets: [text(swaps(withFigure, [withFigure.slice(at(withFigure, 'Rain'), at(withFigure, '<figure>')), ''], ['Draft caption', 'Dusk']))],
    ghost: 'dap2jfDct<Dusk<Esc>',
  },
  {
    id: 'repeat',
    section: EDITS,
    title: 'Repeat',
    goal: 'End each list line with a semicolon. Do it once, then let . repeat the change.',
    keys: [['.', 'repeat the last change']],
    text: P,
    start: at(P, '- Fixtures'),
    targets: [text(swaps(P, ['16 beam', '16 beam;'], ['two of each', 'two of each;'], ['compact desk', 'compact desk;']))],
    ghost: 'A;<Esc>j.j.',
  },
  {
    id: 'undo',
    section: EDITS,
    title: 'Undo and redo',
    goal: 'Someone cut “old” and changed forty to four. Undo both, then redo the first.',
    keys: [
      ['u', 'undo'],
      ['Ctrl-r', 'redo'],
    ],
    text: P,
    start: lc(P, 7),
    history: [
      ['old boathouse', 'boathouse'],
      ['forty', 'four'],
    ],
    targets: [text(P, 'Undo both'), text(swap(P, 'old boathouse', 'boathouse'), 'Redo the cut of “old”')],
    ghost: 'uu<C-r>',
  },
  {
    id: 'visual',
    section: EDITS,
    title: 'Visual',
    goal: 'Select from “Nothing” to the first e of “every”, and change it to a capital E.',
    keys: [
      ['v', 'select by character'],
      ['c / d / y', 'act on the selection'],
    ],
    text: P,
    start: at(P, 'Nothing'),
    targets: [text(swap(P, 'Nothing was cut, and every', 'Every'))],
    ghost: 'vfecE<Esc>',
  },
  {
    id: 'visual-line',
    section: EDITS,
    title: 'Visual line',
    goal: 'Delete the rain paragraph and the blank line after it.',
    keys: [['V', 'select whole lines']],
    text: P,
    start: at(P, 'Rain'),
    targets: [text(swap(P, P.slice(at(P, 'Rain'), at(P, '- Fixtures')), ''))],
    ghost: 'Vjjd',
  },
  {
    id: 'visual-block',
    section: EDITS,
    title: 'Visual block',
    goal: 'Turn all four credits into list items at once.',
    keys: [
      ['Ctrl-v', 'select a column'],
      ['I', 'insert on every line'],
    ],
    text: EARLIER,
    start: at(EARLIER, 'Harbour'),
    targets: [text(EARLIER.replace(/^(?=[A-Z])/gm, '- '))],
    ghost: '<C-v>3jI- <Esc>',
  },
  {
    id: 'named-register',
    section: EDITS,
    title: 'Named registers',
    goal: 'Yank Harbour Run into register a, delete Night Market, then put register a at the bottom. A plain p would put Night Market.',
    keys: [
      ['"ayy', 'yank the line into a'],
      ['"ap', 'put from a'],
    ],
    text: EARLIER,
    start: at(EARLIER, 'Harbour'),
    targets: [text(swaps(EARLIER, ['Night Market, 2023\n', ''], ['Studio Open Day, 2022', 'Studio Open Day, 2022\nHarbour Run, 2024']))],
    ghost: '"ayyjddG"ap',
  },
  {
    id: 'yank-register',
    section: EDITS,
    title: 'The yank register',
    goal: 'Yank Harbour Run, delete Night Market, then put Harbour Run under Winter Pier. "0 keeps the last yank when a delete takes the unnamed register.',
    keys: [['"0p', 'put the last yank']],
    text: EARLIER,
    start: at(EARLIER, 'Harbour'),
    targets: [text(swaps(EARLIER, ['Night Market, 2023\n', ''], ['Winter Pier, 2023', 'Winter Pier, 2023\nHarbour Run, 2024']))],
    ghost: 'yyjdd"0p',
  },
  {
    id: 'clipboard',
    section: EDITS,
    title: 'The clipboard',
    goal: 'Yank the address inside the brackets to the system clipboard, ready to paste anywhere.',
    keys: [
      ['"+', 'the system clipboard'],
      ['yi(', 'yank inside the brackets'],
    ],
    text: P,
    start: at(P, 'https'),
    targets: [{ kind: 'check', label: 'The address in register +', test: (c) => c.register('+') === 'https://example.com/riverside' }],
    ghost: '"+yi(',
  },
  {
    id: 'put',
    section: EDITS,
    title: 'Swap and put',
    goal: 'Fix “teh”, then put “rig” back after “the”. xp swaps two letters; P puts before the cursor.',
    keys: [
      ['xp', 'swap two letters'],
      ['p / P', 'put after / before'],
    ],
    text: swapped,
    start: at(swapped, 'teh', 1, 1),
    targets: [text(P)],
    ghost: 'xp/rig<CR>dwwP',
  },
  {
    id: 'macro',
    section: EDITS,
    title: 'Macros',
    goal: 'Record a macro that makes one line a list item ending in a full stop, then play it on the other three.',
    keys: [
      ['qa … q', 'record into a'],
      ['3@a', 'play it three times'],
      ['@@', 'play the last one again'],
    ],
    text: EARLIER,
    start: at(EARLIER, 'Harbour'),
    targets: [text(EARLIER.replace(/^([A-Z].*)$/gm, '- $1.'))],
    ghost: 'qaI- <Esc>A.<Esc>jq3@a',
  },
  {
    id: 'jk',
    section: OWN,
    title: 'jk',
    goal: 'Make it the wide river, and leave Insert mode with jk instead of reaching for Escape.',
    keys: [['jk', 'leave Insert mode']],
    text: P,
    start: at(P, 'river'),
    targets: [{ ...(text(swap(P, 'the river', 'the wide river')) as Extract<Target, { kind: 'text' }>), also: (c) => c.leftWith === 'jk' }],
    ghost: 'iwide jk',
  },
  {
    id: 'Y',
    section: OWN,
    title: 'Y',
    goal: 'Night Market was 2024 too. Here Y yanks to the line’s end, as in Neovim; viwp puts over a word.',
    keys: [
      ['Y', 'yank to the line’s end'],
      ['viwp', 'replace a word with the yank'],
    ],
    text: EARLIER,
    start: at(EARLIER, '2024'),
    targets: [text(swap(EARLIER, 'Night Market, 2023', 'Night Market, 2024'))],
    ghost: 'Yjwviwp',
  },
  {
    id: 'write',
    section: OWN,
    title: ':w',
    goal: 'Cut “old”, then save with :w. Practice only: nothing is written here.',
    keys: [
      [':w↵', 'save (⌘S in the editor)'],
      ['dw', 'delete a word'],
    ],
    text: P,
    start: at(P, 'old'),
    targets: [
      text(swap(P, 'old boathouse', 'boathouse')),
      { kind: 'check', label: 'Saved with :w', test: (c) => c.ran.get('write')?.doc === swap(P, 'old boathouse', 'boathouse') },
    ],
    ghost: 'dw:w<CR>',
  },
  {
    id: 'commit',
    section: OWN,
    title: ':commit',
    goal: 'In the editor, :commit with a message saves and commits the open file. Commit with the message “Fix”. Nothing is committed here.',
    keys: [[':commit msg↵', 'save and commit']],
    text: P,
    start: lc(P, 7),
    targets: [{ kind: 'check', label: 'Ran :commit Fix', test: (c) => c.ran.get('commit')?.arg === 'Fix' }],
    ghost: ':commit Fix<CR>',
  },
  {
    id: 'more',
    section: OWN,
    title: 'Snippet: more',
    goal: 'Put the credits page’s Continue reading break after the first paragraph: type more, then Tab, in Insert mode.',
    keys: [
      ['more Tab', 'the <!-- more --> break'],
      ['o', 'open a line below'],
    ],
    text: P,
    start: lc(P, 9),
    targets: [text(swap(P, 'boathouse.\n\n', 'boathouse.\n\n<!-- more -->\n\n'))],
    ghost: 'omore<Tab><Esc>',
  },
  {
    id: 'img',
    section: OWN,
    title: 'Snippet: img',
    goal: 'Add an image with alt text “Dusk” at /dusk.jpg. Tab moves from field to field; type over each placeholder.',
    keys: [
      ['img Tab', 'an image'],
      ['Tab', 'next field'],
    ],
    text: tail,
    start: tail.length,
    targets: [text(`${tail}![Dusk](/dusk.jpg)`)],
    ghost: 'iimg<Tab>Dusk<Tab>/dusk.jpg<Tab><Esc>',
  },
  {
    id: 'fn',
    section: OWN,
    title: 'Snippet: fn',
    goal: 'Footnote “dusk” with “Sunset”. fn works glued to the word; the note goes after the paragraph, and Tab brings you back.',
    keys: [
      ['fn Tab', 'a numbered footnote'],
      ['Tab', 'back to the text'],
    ],
    text: P,
    start: at(P, 'dusk', 1, 3),
    targets: [text(swaps(P, ['dusk.', 'dusk[^1].'], ['boathouse.\n', 'boathouse.\n\n[^1]: Sunset\n']))],
    ghost: 'afn<Tab>Sunset<Tab><Esc>',
  },
  {
    id: 'fields',
    section: OWN,
    title: 'Snippet fields',
    goal: 'Add a figure of /rig.jpg, alt text “Rig”, captioned “Day two”. Shift-Tab goes back a field if you skip one.',
    keys: [
      ['fig Tab', 'figure with caption'],
      ['Tab / Shift-Tab', 'next / previous field'],
    ],
    text: tail,
    start: tail.length,
    targets: [text(`${tail}<figure>\n  <img src="/rig.jpg" alt="Rig" />\n  <figcaption>Day two</figcaption>\n</figure>\n`)],
    ghost: 'ifig<Tab>/rig.jpg<Tab>Rig<Tab>Day two<Tab><Esc>',
  },
];

/** Splits a ghost into keys: a named key such as `<Esc>` is one, any other character is one. */
export const ghostKeys = (ghost: string) => ghost.match(/<[A-Za-z][\w-]*>|./gsu) ?? [];

/** Where the quick-fire drill may put a target: word starts in the body. */
export function drillSpots(text: string) {
  const body = at(text, '\n---\n') + 5;
  return [...text.slice(body).matchAll(/(?<![\w'’-])[\w[(]/gu)].map((m) => body + m.index!);
}
