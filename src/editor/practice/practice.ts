// The practice runner: builds a fresh editor per attempt from the editor's own setup, counts keys
// from Vim's key handler, checks the targets after each one and keeps the scores in localStorage.
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { EditorState, StateEffect, StateField } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { yamlFrontmatter } from '@codemirror/lang-yaml';
import { syntaxHighlighting } from '@codemirror/language';
import { vim, Vim, getCM } from '@replit/codemirror-vim';
import { neovimSetup } from '../client/setup';
import { snippetKeys } from '../client/snippets';
import { labelKeys } from '../client/keys';
import { markdownStyle } from '../client/markdown-style';
import { req } from '../../scripts/blog/dom';
import { diffHtml } from './diff';
import { LEVELS, PASSAGE, drillSpots, ghostKeys, type Ctx, type Level, type Target } from './levels';

type CM = NonNullable<ReturnType<typeof getCM>>;
interface VimState {
  insertMode?: boolean;
  visualMode?: boolean;
  marks?: Record<string, { find(): { line: number; ch: number } | null } | undefined>;
}
type Best = { stars: number; keys: number; ms: number };
type Saved = { levels: Record<string, Best>; drill: number };

const STORE = 'editor-practice';
const DRILL_ID = 'drill';
const DRILL_MS = 60_000;
const MODIFIER = /^<(?:[CAMS]-)*(?:Meta|OS|Super|Hyper|Fn|Control|Shift|Alt)>$/;
const LABELS: Record<string, string> = { '<Esc>': 'Esc', '<CR>': '↵', '<Tab>': 'Tab', '<S-Tab>': 'Shift-Tab', '<C-r>': 'Ctrl-r', '<C-v>': 'Ctrl-v', ' ': '␣' };

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? '') as Partial<Saved>;
    return { levels: s.levels ?? {}, drill: s.drill ?? 0 };
  } catch {
    return { levels: {}, drill: 0 };
  }
}

/** Three stars at or under par, two a little over, one for finishing; the ghost caps it at two. */
export function starsFor(keys: number, par: number, ghost: boolean) {
  const s = keys <= par ? 3 : keys <= Math.max(par + 2, Math.ceil(par * 1.5)) ? 2 : 1;
  return ghost ? Math.min(s, 2) : s;
}
/** Past this many keys the attempt counts as failed and the ghost shows itself. */
export const failAt = (par: number) => Math.max(par * 2, par + 8);

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
/** Vim names keys as `<Space>`; ghosts write a plain space. */
const norm = (key: string) => (key === '<Space>' ? ' ' : key);

// The target spot: a tint on its character, or a sliver where the line is empty.
const setSpot = StateEffect.define<number | null>();
class Gap extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    return Object.assign(document.createElement('span'), { className: 'pr-spot pr-gap' });
  }
}
function spotDeco(state: EditorState, pos: number | null): DecorationSet {
  if (pos === null || pos > state.doc.length) return Decoration.none;
  const ch = state.doc.sliceString(pos, pos + 1);
  if (!ch || ch === '\n') return Decoration.set([Decoration.widget({ widget: new Gap(), side: 1 }).range(pos)]);
  return Decoration.set([Decoration.mark({ class: 'pr-spot' }).range(pos, pos + 1)]);
}
const spotField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(setSpot)) deco = spotDeco(tr.state, e.value);
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export function initPractice() {
  const els = {
    levels: req<HTMLOListElement>(document, '#levels'),
    source: req<HTMLElement>(document, '#source'),
    fileName: req<HTMLElement>(document, '#file-name'),
    note: req<HTMLElement>(document, '#level-note'),
    retry: req<HTMLButtonElement>(document, '#retry'),
    title: req<HTMLElement>(document, '#level-title'),
    goal: req<HTMLElement>(document, '#goal'),
    targets: req<HTMLOListElement>(document, '#targets'),
    diff: req<HTMLPreElement>(document, '#diff'),
    runState: req<HTMLElement>(document, '#run-state'),
    keysLabel: req<HTMLElement>(document, '#keys-label'),
    timeLabel: req<HTMLElement>(document, '#time-label'),
    starsLabel: req<HTMLElement>(document, '#stars-label'),
    statKeys: req<HTMLElement>(document, '#stat-keys'),
    statTime: req<HTMLElement>(document, '#stat-time'),
    statStars: req<HTMLElement>(document, '#stat-stars'),
    statBest: req<HTMLElement>(document, '#stat-best'),
    msg: req<HTMLElement>(document, '#msg'),
    next: req<HTMLButtonElement>(document, '#next'),
    hintPanel: req<HTMLElement>(document, '#hint-panel'),
    ghost: req<HTMLElement>(document, '#ghost'),
    ghostBtn: req<HTMLButtonElement>(document, '#ghost-btn'),
    keys: req<HTMLElement>(document, '#keys'),
    reset: req<HTMLButtonElement>(document, '#reset'),
  };

  const saved = load();
  const persist = () => localStorage.setItem(STORE, JSON.stringify(saved));

  const DRILL: Level = {
    id: DRILL_ID,
    section: 'Drill',
    title: 'Quick-fire',
    goal: 'Reach as many highlighted spots as you can in a minute, in Normal mode, with any motion. The clock starts on your first key.',
    keys: [
      ['w b e', 'words'],
      ['f t ; ,', 'find in the line'],
      ['{ } / n', 'paragraphs and search'],
      ['5j 3w', 'counts'],
    ],
    text: PASSAGE,
    start: PASSAGE.indexOf('The festival'),
    targets: [],
    ghost: '',
  };
  const isDrill = (l: Level) => l.id === DRILL_ID;

  /** Levels unlock in order; the drill is always open. */
  const unlocked = (i: number) => i === 0 || Boolean(saved.levels[LEVELS[i - 1].id]);
  const frontier = () => LEVELS.findIndex((l, i) => unlocked(i) && !saved.levels[l.id]);

  let view: EditorView | null = null;
  let cm: CM | null = null;
  let level: Level = LEVELS[0];
  let run = fresh();
  let timer: ReturnType<typeof setInterval> | undefined;

  function fresh() {
    return {
      keys: [] as string[],
      step: 0,
      started: 0,
      ended: 0,
      done: false,
      failed: false,
      ghost: false,
      ran: new Map<string, { doc: string; arg: string }>(),
      leftWith: null as string | null,
      hits: 0,
      spot: null as number | null,
    };
  }

  const par = () => ghostKeys(level.ghost).length;
  const vimState = () => (cm?.state as { vim?: VimState } | undefined)?.vim;

  // Practice versions of the editor's own ex commands: they record that they ran and write nothing.
  Vim.defineEx('write', 'w', () => {
    ran('write', '');
    say('Practice only: nothing was written. In the editor, :w saves the file.');
  });
  Vim.defineEx('commit', 'commit', (_cm: unknown, params: { argString?: string }) => {
    ran('commit', params.argString?.trim() ?? '');
    say('Practice only: nothing was committed. In the editor, :commit saves and commits the open file.');
  });
  function ran(name: string, arg: string) {
    if (!view) return;
    run.ran.set(name, { doc: view.state.doc.toString(), arg });
    schedule();
  }

  function ctx(): Ctx {
    const v = view!;
    const pos = cm!.getCursor();
    const line = v.state.doc.line(Math.min(pos.line + 1, v.state.doc.lines));
    return {
      doc: v.state.doc.toString(),
      cursor: line.from + Math.min(pos.ch, line.length),
      register: (name) => String(Vim.getRegisterController().getRegister(name)?.toString() ?? ''),
      mark: (name) => {
        const p = vimState()?.marks?.[name]?.find();
        return p ? cm!.indexFromPos(p) : null;
      },
      ran: run.ran,
      leftWith: run.leftWith,
    };
  }

  function met(t: Target, c: Ctx) {
    if (t.kind === 'cursor') return c.cursor === t.at;
    if (t.kind === 'text') return c.doc === t.goal && (!t.also || t.also(c));
    return t.test(c);
  }

  let pending = false;
  /** Checks once the key's whole dispatch, snippets included, has landed, and before the next key:
      a later check could miss a spot the cursor only passed through. */
  function schedule() {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      check();
    });
  }

  function check() {
    if (!view || !cm || run.done) return;
    const s = vimState();
    const prompting = document.activeElement?.closest('.cm-panels');
    if (s?.insertMode || s?.visualMode || prompting) return paintGoal();
    const c = ctx();
    if (isDrill(level)) {
      if (run.spot !== null && c.cursor === run.spot && run.started) {
        run.hits++;
        nextSpot(c.cursor);
        paintScore();
      }
      return;
    }
    while (run.step < level.targets.length && met(level.targets[run.step], c)) run.step++;
    paintGoal();
    if (run.step === level.targets.length) finish();
  }

  function countKey(key: string) {
    if (run.done || MODIFIER.test(key)) return;
    run.keys.push(norm(key));
    if (!run.started) {
      run.started = Date.now();
      timer = setInterval(tick, 200);
    }
    if (!isDrill(level) && !run.failed && run.keys.length > failAt(par())) {
      run.failed = true;
      run.ghost = true;
      say(`Over ${failAt(par())} keys: the ghost shows the way. Finish for one star, or Retry.`, 'caution');
    }
    paintScore();
    paintGhost();
    schedule();
  }

  function tick() {
    if (isDrill(level) && run.started && Date.now() - run.started >= DRILL_MS) return endDrill();
    paintTime();
  }

  // Building an attempt
  function start(l: Level) {
    level = l;
    clearInterval(timer);
    run = fresh();
    view?.destroy();
    // Registers, macros and searches from the last attempt would give this one a head start.
    Vim.resetVimGlobalState_();
    view = new EditorView({
      parent: els.source,
      state: EditorState.create({
        doc: l.text,
        selection: { anchor: l.start },
        extensions: [
          vim({ status: true }),
          snippetKeys,
          neovimSetup(),
          yamlFrontmatter({ content: markdown({ base: markdownLanguage }) }),
          syntaxHighlighting(markdownStyle),
          EditorView.lineWrapping,
          spotField,
          // The keyboard is the game: a click would skip the motions.
          EditorView.domEventHandlers({
            mousedown: (e, v) => {
              e.preventDefault();
              v.focus();
              return true;
            },
          }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged || u.selectionSet) schedule();
          }),
        ],
      }),
    });
    const v = view;
    for (const [find, replace] of l.history ?? []) {
      const from = v.state.doc.toString().indexOf(find);
      v.dispatch({ changes: { from, to: from + find.length, insert: replace }, annotations: isolateHistory.of('full') });
    }
    if (l.history) v.dispatch({ selection: { anchor: Math.min(l.start, v.state.doc.length) } });
    cm = getCM(v)!;
    cm.on('inputEvent', (e: { type?: string; key?: string }) => {
      if (e.type === 'handleKey' && e.key) countKey(e.key);
    });
    let mode = 'normal';
    cm.on('vim-mode-change', (e: { mode: string }) => {
      if (mode === 'insert' && e.mode !== 'insert') {
        const k = run.keys;
        run.leftWith = k.at(-2) === 'j' && k.at(-1) === 'k' ? 'jk' : 'esc';
      }
      mode = e.mode;
      schedule();
    });
    // Keys typed into Vim's prompt (/, :) skip its key handler, so they're counted here.
    v.dom.addEventListener(
      'keydown',
      (e) => {
        if (!(e.target instanceof Element) || !e.target.closest('.cm-panels')) return;
        if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key) || (e.altKey && !e.ctrlKey)) return;
        const named: Record<string, string> = { Enter: '<CR>', Escape: '<Esc>', Backspace: '<BS>', Tab: '<Tab>', ' ': ' ' };
        countKey(named[e.key] ?? (e.key.length === 1 ? e.key : `<${e.key}>`));
      },
      true,
    );

    els.fileName.textContent = `practice/${isDrill(l) ? 'drill' : l.id.toLowerCase()}.md`;
    els.note.textContent = l.section;
    els.title.textContent = l.title;
    els.goal.textContent = l.goal;
    els.keys.replaceChildren(
      ...l.keys.map(([k, meaning]) => {
        const row = document.createElement('div');
        row.innerHTML = '<dt></dt><dd></dd>';
        row.querySelector('dt')!.textContent = k;
        row.querySelector('dd')!.textContent = meaning;
        return row;
      }),
    );
    els.hintPanel.hidden = isDrill(l);
    els.keysLabel.textContent = isDrill(l) ? 'Spots' : 'Keys';
    els.timeLabel.textContent = isDrill(l) ? 'Left' : 'Time';
    els.starsLabel.textContent = isDrill(l) ? 'Keys a spot' : 'Stars';
    els.next.disabled = true;
    say('');
    history.replaceState(null, '', `#${l.id}`);
    if (isDrill(l)) nextSpot(l.start);
    paintList();
    paintGoal();
    paintScore();
    paintGhost();
    v.focus();
  }

  function finish() {
    run.done = true;
    run.ended = Date.now();
    clearInterval(timer);
    const keys = run.keys.length;
    const ms = run.ended - (run.started || run.ended);
    const s = starsFor(keys, par(), run.ghost);
    const old = saved.levels[level.id];
    saved.levels[level.id] = old
      ? { stars: Math.max(old.stars, s), keys: Math.min(old.keys, keys), ms: Math.min(old.ms, ms) }
      : { stars: s, keys, ms };
    persist();
    const best = old && keys < old.keys ? ' A new best.' : '';
    const i = LEVELS.indexOf(level);
    const more = i < LEVELS.length - 1 ? ' Next (⌥N) or Retry (⌥R).' : ' That was the last level: try the quick-fire drill.';
    say(`Done in ${keys} keys, par ${par()}: ${stars(s)}.${best}${more}`, 'done');
    els.next.disabled = i === LEVELS.length - 1;
    view?.dispatch({ effects: setSpot.of(null) });
    paintList();
    paintScore();
  }

  function nextSpot(from: number) {
    const spots = drillSpots(level.text).filter((p) => Math.abs(p - from) > 2);
    run.spot = spots[Math.floor(Math.random() * spots.length)];
    view?.dispatch({ effects: [setSpot.of(run.spot), EditorView.scrollIntoView(run.spot, { y: 'nearest' })] });
  }

  function endDrill() {
    run.done = true;
    clearInterval(timer);
    view?.dispatch({ effects: setSpot.of(null) });
    const best = run.hits > saved.drill;
    if (best) {
      saved.drill = run.hits;
      persist();
    }
    const each = run.hits ? ` (${(run.keys.length / run.hits).toFixed(1)} keys a spot)` : '';
    say(`Time. ${run.hits} spots in ${run.keys.length} keys${each}.${best ? ' A new best.' : ''} Retry (⌥R) for another minute.`, 'done');
    paintScore();
  }

  // Painting
  function say(text: string, tone: '' | 'done' | 'caution' = '') {
    els.msg.textContent = text;
    els.msg.dataset.tone = tone;
  }

  function paintList() {
    const items: HTMLElement[] = [];
    let section = '';
    const all = [...LEVELS, DRILL];
    const front = frontier();
    all.forEach((l, i) => {
      if (l.section !== section) {
        section = l.section;
        items.push(Object.assign(document.createElement('li'), { className: 'pr-section', textContent: section }));
      }
      const drill = isDrill(l);
      const open = drill || unlocked(i);
      const best = saved.levels[l.id];
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.disabled = !open;
      b.setAttribute('aria-current', String(l.id === level.id));
      b.dataset.state = drill ? 'open' : best ? 'done' : i === front ? 'next' : open ? 'open' : 'locked';
      b.innerHTML = '<span class="ed-list-title"></span><span class="ed-status"></span><span class="ed-list-meta"></span>';
      b.querySelector('.ed-list-title')!.textContent = l.title;
      const status = b.querySelector<HTMLElement>('.ed-status')!;
      status.textContent = drill ? (saved.drill ? `best ${saved.drill}` : '') : best ? stars(best.stars) : open ? '' : 'locked';
      status.classList.toggle('pr-stars', Boolean(best));
      const n = drill ? 'One minute' : `${i + 1} · ${l.keys.map(([k]) => k).join('  ')}`;
      b.querySelector('.ed-list-meta')!.textContent = best ? `${n} · ${best.keys} keys` : n;
      b.addEventListener('click', () => start(l));
      li.append(b);
      items.push(li);
    });
    els.levels.replaceChildren(...items);
    els.levels.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  function paintGoal() {
    if (!view) return;
    if (isDrill(level)) {
      els.targets.replaceChildren();
      els.diff.hidden = true;
      return;
    }
    els.targets.replaceChildren(
      ...level.targets.map((t, i) => {
        const li = document.createElement('li');
        li.textContent = t.label;
        li.dataset.state = i < run.step ? 'done' : i === run.step && !run.done ? 'current' : 'pending';
        return li;
      }),
    );
    const t = run.done ? null : level.targets[run.step];
    const spot = t && t.kind !== 'text' ? (t.kind === 'cursor' ? t.at : (t.at ?? null)) : null;
    view.dispatch({ effects: setSpot.of(spot) });
    if (t?.kind === 'text') {
      els.diff.hidden = false;
      const doc = view.state.doc.toString();
      els.diff.innerHTML = doc === t.goal ? '<span class="meta">The buffer matches. Back to Normal mode to finish.</span>' : diffHtml(doc, t.goal);
    } else els.diff.hidden = true;
  }

  function paintTime() {
    if (isDrill(level)) {
      const left = run.started ? Math.max(0, DRILL_MS - (Date.now() - run.started)) : DRILL_MS;
      els.statTime.textContent = run.done ? '0:00' : clock(left + 999);
    } else {
      const end = run.done ? run.ended : Date.now();
      els.statTime.textContent = clock(run.started ? end - run.started : 0);
    }
  }

  function paintScore() {
    const keys = run.keys.length;
    if (isDrill(level)) {
      els.statKeys.textContent = String(run.hits);
      els.statStars.textContent = run.hits ? (keys / run.hits).toFixed(1) : '–';
      els.statBest.textContent = saved.drill ? `${saved.drill} spots` : '–';
      els.runState.textContent = run.done ? 'time' : run.started ? 'running' : '';
      els.runState.dataset.status = '';
    } else {
      const p = par();
      els.statKeys.innerHTML = `${keys} <span class="pr-par">/ par ${p}</span>`;
      els.statKeys.dataset.over = String(keys > p);
      // While running, the stars this attempt can still earn.
      els.statStars.textContent = stars(starsFor(keys, p, run.ghost));
      const best = saved.levels[level.id];
      els.statBest.textContent = best ? `${stars(best.stars)} ${best.keys}` : '–';
      els.runState.textContent = run.done ? 'done' : run.failed ? 'over' : '';
      els.runState.dataset.status = run.done ? 'new' : '';
    }
    paintTime();
  }

  function paintGhost() {
    if (isDrill(level)) return;
    els.ghost.hidden = !run.ghost;
    els.ghostBtn.disabled = run.ghost;
    if (!run.ghost) return;
    const tokens = ghostKeys(level.ghost);
    // Keys typed so far that follow the ghost darken, so it reads as a path.
    let typed = 0;
    while (typed < tokens.length && run.keys[typed] === tokens[typed]) typed++;
    els.ghost.replaceChildren(
      ...tokens.map((k, i) => Object.assign(document.createElement('span'), { textContent: LABELS[k] ?? k, className: i < typed ? 'is-typed' : '' })),
    );
  }

  function showGhost() {
    if (isDrill(level) || run.ghost) return;
    run.ghost = true;
    paintGhost();
    paintScore();
    view?.focus();
  }

  function goNext() {
    const i = LEVELS.indexOf(level);
    if (i >= 0 && i < LEVELS.length - 1 && unlocked(i + 1)) start(LEVELS[i + 1]);
  }

  els.retry.addEventListener('click', () => start(level));
  els.next.addEventListener('click', goNext);
  els.ghostBtn.addEventListener('click', showGhost);
  els.reset.addEventListener('click', () => {
    if (!confirm('Clear all practice stars and bests?')) return;
    saved.levels = {};
    saved.drill = 0;
    persist();
    start(LEVELS[0]);
  });

  // Alt (Option) plus a key, matched by physical key, as in the editor.
  const jumps: Record<string, () => void> = { KeyR: () => start(level), KeyN: goNext, KeyG: showGhost };
  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const jump = jumps[e.code];
      if (!jump) return;
      e.preventDefault();
      e.stopPropagation();
      jump();
    },
    true,
  );

  // Narrow windows show one pane at a time.
  for (const b of document.querySelectorAll<HTMLButtonElement>('.ed-nav button')) {
    b.addEventListener('click', () => {
      document.body.dataset.pane = b.dataset.pane ?? 'write';
      for (const o of document.querySelectorAll<HTMLElement>('.ed-nav button')) o.setAttribute('aria-current', String(o === b));
      if (b.dataset.pane === 'write') requestAnimationFrame(() => (view?.requestMeasure(), view?.focus()));
    });
  }

  /** The level the hash names, if it's open; otherwise the first one not yet done. */
  function fromHash() {
    const wanted = location.hash.slice(1);
    const i = LEVELS.findIndex((l) => l.id === wanted);
    return wanted === DRILL_ID ? DRILL : i >= 0 && unlocked(i) ? LEVELS[i] : LEVELS[Math.max(0, frontier())];
  }
  window.addEventListener('hashchange', () => {
    const l = fromHash();
    if (l !== level) start(l);
  });

  labelKeys();
  start(fromHash());
}
