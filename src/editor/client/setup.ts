// basicSetup rebuilt, since it can't drop its line-number gutter for the hybrid one, plus the Neovim
// habits Seth uses: hybrid line numbers (`nu rnu`), a scrolloff of about eight lines, `jk` to leave
// insert mode and `Y` yanking to the line's end.
import { EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  GutterMarker,
  crosshairCursor,
  drawSelection,
  dropCursor,
  gutter,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  rectangularSelection,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { bracketMatching, defaultHighlightStyle, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { Vim } from '@replit/codemirror-vim';

class LineNumber extends GutterMarker {
  constructor(readonly text: string) {
    super();
  }
  eq(other: LineNumber) {
    return other.text === this.text;
  }
  toDOM() {
    return document.createTextNode(this.text);
  }
}

/** The cursor's line shows its own number, every other line its distance from it, as `nu rnu` does. */
const hybridLineNumbers = gutter({
  class: 'cm-lineNumbers',
  lineMarker(view, line) {
    const at = view.state.doc.lineAt(view.state.selection.main.head).number;
    const n = view.state.doc.lineAt(line.from).number;
    return new LineNumber(String(n === at ? n : Math.abs(n - at)));
  },
  lineMarkerChange: (u) => u.selectionSet || u.docChanged || u.viewportChanged,
  initialSpacer: (view) => new LineNumber(String(view.state.doc.lines)),
  updateSpacer: (spacer, u) => {
    const text = String(u.view.state.doc.lines);
    return (spacer as LineNumber).text.length === text.length ? spacer : new LineNumber(text);
  },
});

let mapped = false;
/** Vim's global key maps; once per page, since Vim keeps them across editors. */
function mapVimKeys() {
  if (mapped) return;
  mapped = true;
  Vim.map('jk', '<Esc>', 'insert');
  Vim.map('Y', 'y$', 'normal');
}

export function neovimSetup(): Extension {
  mapVimKeys();
  return [
    hybridLineNumbers,
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    foldGutter(),
    drawSelection({ cursorBlinkRate: 1000 }),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    bracketMatching(),
    closeBrackets(),
    autocompletion(),
    rectangularSelection(),
    crosshairCursor(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    // scrolloff: the cursor stops about eight lines (at 1.6 line height) short of either edge.
    EditorView.scrollMargins.of(() => ({ top: 180, bottom: 180 })),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap]),
  ];
}
