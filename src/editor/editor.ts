// Client for the dev-only post editor (Editor.astro). Talks to /editor/api (api.mjs). The parts:
// client/scroll-sync.ts (source and preview stay level), client/preview-edit.ts (typing in the
// preview), client/snippets.ts, client/review.ts (recording vs text), client/recording.ts.
import { EditorView, basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { yamlFrontmatter } from '@codemirror/lang-yaml';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { vim, Vim } from '@replit/codemirror-vim';
import type { TimedWord } from '../scripts/blog/align';
import { createScrollSync } from './client/scroll-sync';
import { createPreviewEdit } from './client/preview-edit';
import { SNIPPETS, snippetKeys } from './client/snippets';
import { clearPreview, paintPreview, review, reviewMarks, setReviewMarks, type Item } from './client/review';
import { attach as attachRecording, realign, watch, withAudio, type Job } from './client/recording';
import type { PreviewApi } from './preview';

type PostRow = { id: string; title: string; date: string; draft: boolean; unlisted: boolean; status: string };
type Render = {
  html: string;
  errors: string[];
  minutes: number;
  draft: boolean;
  unlisted: boolean;
  audio: { src: string; words: string; duration: number } | null;
  bodyOffset: number;
};
type Commit = { hash: string; short: string; author: string; date: string; subject: string };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`/editor/api${path}`, {
    method: init?.method ?? 'GET',
    headers: init?.body ? { 'Content-Type': 'application/json', 'X-Blog-Editor': '1' } : { 'X-Blog-Editor': '1' },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as T;
}

// Markdown in the site's colors: structure in ink and weight, links in forest, syntax marks in stone.
const markdownStyle = HighlightStyle.define([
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

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const bodyOf = (source: string) => source.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const shortDate = (iso: string) => iso.slice(0, 16).replace('T', ' ');
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function initEditor() {
  const els = {
    list: $<HTMLOListElement>('post-list'),
    newToggle: $<HTMLButtonElement>('new-toggle'),
    newForm: $<HTMLFormElement>('new-form'),
    newId: $<HTMLInputElement>('new-id'),
    newHint: $<HTMLParagraphElement>('new-hint'),
    fileName: $('file-name'),
    dirty: $('dirty'),
    save: $<HTMLButtonElement>('save'),
    tabPreview: $<HTMLButtonElement>('tab-preview'),
    tabDiff: $<HTMLButtonElement>('tab-diff'),
    viewNote: $('view-note'),
    restore: $<HTMLButtonElement>('restore'),
    frame: $<HTMLIFrameElement>('preview'),
    diff: $<HTMLPreElement>('diff'),
    words: $('stat-words'),
    chars: $('stat-chars'),
    minutes: $('stat-minutes'),
    visibility: $('stat-visibility'),
    errors: $<HTMLUListElement>('errors'),
    gitStatus: $('git-status'),
    commitForm: $<HTMLFormElement>('commit-form'),
    commitMsg: $<HTMLTextAreaElement>('commit-msg'),
    commit: $<HTMLButtonElement>('commit'),
    showDiff: $<HTMLButtonElement>('show-diff'),
    gitMsg: $('git-msg'),
    history: $<HTMLOListElement>('history'),
    recState: $('rec-state'),
    recFile: $<HTMLInputElement>('rec-file'),
    recRealign: $<HTMLButtonElement>('rec-realign'),
    recProgress: $<HTMLProgressElement>('rec-progress'),
    recMsg: $('rec-msg'),
    review: $('review'),
    reviewOn: $<HTMLInputElement>('review-on'),
    playerSeek: $<HTMLInputElement>('player-seek'),
    playerFollow: $<HTMLInputElement>('player-follow'),
    reviewCounts: $('review-counts'),
    reviewList: $<HTMLOListElement>('review-list'),
    reviewPrev: $<HTMLButtonElement>('review-prev'),
    reviewNext: $<HTMLButtonElement>('review-next'),
    snippets: $('snippets'),
  };

  let current: { id: string; saved: string; status: string } | null = null;
  let posts: PostRow[] = [];
  let renderSeq = 0;
  let renderTimer: ReturnType<typeof setTimeout> | undefined;
  let historySource: { source: string; label: string } | null = null;
  // Writing a post makes Astro's content layer ask every open page to reload, which would throw away
  // the cursor and Vim state. Reloads that follow a save are skipped (here and in the preview frame);
  // any other reload, such as an edit to the editor's own code, goes ahead.
  let quietUntil = 0;
  // An alignment writes into public/audio while it runs, which reloads pages too.
  let aligning = false;
  const quiet = () => aligning || Date.now() < quietUntil;
  const quietReloads = () => (quietUntil = Date.now() + 3000);
  (window as unknown as { blogEditorQuiet: () => boolean }).blogEditorQuiet = quiet;
  import.meta.hot?.on('vite:beforeFullReload', (payload: { path?: string }) => {
    // Vite reloads only when an .html path matches this page, so a path that never matches skips it.
    if (quiet()) payload.path = '/blog-editor-skip-reload.html';
  });

  // Render and review state
  let lastRender: Render | null = null;
  // A render that arrived while the preview held the caret; shown when it lets go.
  let pending: Render | null = null;
  let timings: TimedWord[] | null = null;
  let items: Item[] = [];
  let itemAt = -1;

  // Editor: always Vim, with its mode line.
  const view = new EditorView({
    parent: $('source'),
    state: EditorState.create({
      doc: '',
      extensions: [
        // Vim must come before other keymaps.
        vim({ status: true }),
        snippetKeys,
        basicSetup,
        // Front matter as YAML; without this Markdown reads it as a setext heading.
        yamlFrontmatter({ content: markdown({ base: markdownLanguage, codeLanguages: languages }) }),
        syntaxHighlighting(markdownStyle),
        EditorView.lineWrapping,
        reviewMarks,
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChange();
        }),
      ],
    }),
  });
  Vim.defineEx('write', 'w', () => void save());
  Vim.defineEx('commit', 'commit', (_cm: unknown, params: { argString?: string }) => {
    const message = params.argString?.trim();
    if (message) els.commitMsg.value = message;
    void commit();
  });

  const source = () => view.state.doc.toString();
  const isDirty = () => current !== null && source() !== current.saved;

  function setStatus(text: string, error = false) {
    els.gitMsg.textContent = text;
    els.gitMsg.classList.toggle('is-error', error);
  }

  function refreshChrome() {
    const dirty = isDirty();
    els.dirty.hidden = !dirty;
    els.save.disabled = !current || !dirty;
    const changed = dirty || (current !== null && current.status !== 'clean');
    els.commit.disabled = !changed;
    els.showDiff.disabled = !current;
    els.gitStatus.textContent = current ? (dirty ? 'unsaved' : current.status) : '';
    els.gitStatus.dataset.status = dirty ? 'modified' : (current?.status ?? '');
    document.title = current ? `${dirty ? '• ' : ''}${current.id} · Editor` : 'Editor · Frequency Modulation';
  }

  function onChange() {
    refreshChrome();
    const body = bodyOf(source());
    els.words.textContent = String(body.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length);
    els.chars.textContent = String(body.trim().length);
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 150);
  }

  // Preview
  const previewApi = () => (els.frame.contentWindow as (Window & { previewApi?: PreviewApi }) | null)?.previewApi;
  const article = () => previewApi()?.article() ?? null;

  const sync = createScrollSync(view, els.frame, () => lastRender?.bodyOffset ?? 0);
  const edit = createPreviewEdit({
    view,
    frame: els.frame,
    onEditing: (on) => {
      if (on || !pending) return;
      const out = pending;
      pending = null;
      show(out);
    },
    renderNow: () => render(true),
    onLead: () => sync.lead('preview'),
  });

  /** Put a render in the preview. */
  function show(out: Render) {
    const api = previewApi();
    if (!api) return;
    api.swap(out.html);
    edit.prepare();
    sync.refresh();
    paintReview();
  }

  async function render(force = false) {
    if (!current) return;
    clearTimeout(renderTimer);
    const seq = ++renderSeq;
    try {
      const out = await api<Render>('/render', { method: 'POST', body: { id: current.id, source: source() } });
      if (seq !== renderSeq) return;
      const hadAudio = lastRender?.audio?.words;
      lastRender = out;
      els.minutes.textContent = `${out.minutes} min`;
      els.visibility.textContent = out.draft ? 'Draft' : out.unlisted ? 'Unlisted' : 'Listed';
      els.errors.replaceChildren(...out.errors.map((e) => Object.assign(document.createElement('li'), { textContent: e })));
      showRecording();
      if (out.audio?.words !== hadAudio) await loadTimings();
      // While the preview holds the caret, swapping its DOM would lose it: wait for it to let go.
      if (edit.editing() && !force) pending = out;
      else {
        pending = null;
        show(out);
      }
    } catch (e) {
      els.errors.replaceChildren(Object.assign(document.createElement('li'), { textContent: (e as Error).message }));
    }
  }

  // The frame's document is new on each load: hook it up, then fill it. It can finish loading
  // before this script runs, so hook up now if it already has.
  const hookFrame = () => {
    const win = els.frame.contentWindow!;
    setPlayer();
    sync.attachFrame();
    edit.attach();
    win.addEventListener('keydown', onKeys, true);
    void render(true);
  };
  // The preview player's click-to-play and teleprompter scroll start off: they fight editing.
  function setPlayer() {
    const api = previewApi();
    if (api) Object.assign(api.player, { wordSeek: els.playerSeek.checked, follow: els.playerFollow.checked });
  }
  els.playerSeek.addEventListener('change', setPlayer);
  els.playerFollow.addEventListener('change', setPlayer);
  els.frame.addEventListener('load', hookFrame);
  if (previewApi()) hookFrame();

  // Recording and transcript review
  function showRecording() {
    const audio = lastRender?.audio;
    els.recState.textContent = aligning ? 'aligning' : audio ? 'attached' : '';
    els.recRealign.disabled = !audio || aligning;
    els.recFile.disabled = aligning || !current;
    els.review.hidden = !audio || !timings;
  }

  async function loadTimings() {
    timings = null;
    const audio = lastRender?.audio;
    if (audio) {
      try {
        const res = await fetch(audio.words, { cache: 'no-store' });
        if (res.ok) timings = ((await res.json()) as { words?: TimedWord[] }).words ?? null;
      } catch {} // shown as no review
    }
    showRecording();
  }

  function paintReview() {
    const win = els.frame.contentWindow;
    const post = article();
    if (!win || !post || !timings || !els.reviewOn.checked) {
      items = [];
      if (win) clearPreview(win);
      view.dispatch({ effects: setReviewMarks.of([]) });
      listReview();
      return;
    }
    items = review(post, timings, source());
    itemAt = Math.min(itemAt, items.length - 1);
    paintPreview(win, items, items[itemAt]);
    view.dispatch({ effects: setReviewMarks.of(items) });
    listReview();
  }

  const KIND_LABEL = { missed: 'Missed', added: 'Added', changed: 'Read as' };
  function listReview() {
    const count = (k: string) => items.filter((i) => i.kind === k).length;
    els.reviewCounts.textContent = items.length
      ? `${count('missed')} missed · ${count('added')} added · ${count('changed')} changed`
      : timings
        ? 'The reading matches the text.'
        : '';
    els.reviewList.replaceChildren(
      ...items.map((item, k) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.kind = item.kind;
        b.setAttribute('aria-current', String(k === itemAt));
        const what = item.kind === 'changed' ? `${item.text} → ${item.heard}` : item.text;
        b.innerHTML = `<span class="ed-review-kind"></span><span class="ed-review-text"></span><span class="ed-review-time"></span>`;
        b.querySelector('.ed-review-kind')!.textContent = KIND_LABEL[item.kind];
        b.querySelector('.ed-review-text')!.textContent = what;
        b.querySelector('.ed-review-time')!.textContent = clock(item.time);
        b.addEventListener('click', () => goTo(k));
        li.append(b);
        return li;
      }),
    );
    els.reviewPrev.disabled = els.reviewNext.disabled = !items.length;
  }

  /** Show a difference in both panes and play the recording from just before it. */
  function goTo(k: number) {
    const item = items[k];
    if (!item) return;
    itemAt = k;
    const win = els.frame.contentWindow!;
    paintPreview(win, items, item);
    for (const [n, b] of [...els.reviewList.querySelectorAll('button')].entries()) b.setAttribute('aria-current', String(n === k));
    els.reviewList.querySelectorAll('button')[k]?.scrollIntoView({ block: 'nearest' });
    if (item.from !== undefined) {
      sync.lead('source');
      view.dispatch({
        // A cursor, not a selection, which would put Vim in visual mode.
        selection: { anchor: item.from },
        effects: EditorView.scrollIntoView(item.from, { y: 'center' }),
      });
    } else {
      const rect = item.range.getBoundingClientRect();
      win.scrollBy({ top: rect.top - win.innerHeight / 3, behavior: 'instant' });
    }
    play(Math.max(0, item.time - 0.6));
  }
  const step = (by: number) => items.length && goTo((itemAt + by + items.length) % items.length);
  els.reviewNext.addEventListener('click', () => step(1));
  els.reviewPrev.addEventListener('click', () => step(-1));
  els.reviewOn.addEventListener('change', paintReview);

  /** The preview's own player: seek, then play if it's paused. */
  function play(time?: number) {
    const box = els.frame.contentDocument?.querySelector<HTMLElement>('.listen');
    const audio = box?.querySelector('audio');
    if (!box || !audio) return;
    if (time !== undefined) audio.currentTime = time;
    if (time === undefined || audio.paused) box.querySelector<HTMLButtonElement>('.listen-play')!.click();
  }

  async function runJob(start: () => Promise<void>) {
    if (!current) return;
    const id = current.id;
    aligning = true;
    els.recProgress.hidden = false;
    els.recProgress.value = 0;
    els.recMsg.classList.remove('is-error');
    els.recMsg.textContent = 'Uploading…';
    showRecording();
    let job: Job | null = null;
    try {
      await start();
      job = await watch(id, (j) => {
        els.recProgress.value = j.progress;
        els.recMsg.textContent = j.progress > 0 ? `Transcribing… ${Math.round(j.progress * 100)}%` : 'Transcoding and loading the model…';
      });
    } catch (e) {
      job = { state: 'error', progress: 0, error: (e as Error).message };
    }
    aligning = false;
    els.recProgress.hidden = true;
    quietReloads();
    if (job.state !== 'done') {
      els.recMsg.textContent = job.error || 'Alignment failed.';
      els.recMsg.classList.add('is-error');
      return showRecording();
    }
    els.recMsg.textContent = 'Aligned. Differences are marked below and in both panes.';
    // The post names its recording; save so the preview (and the build) can find it.
    if (current?.id === id) {
      const next = withAudio(source(), `/audio/${id}.mp3`);
      if (next !== source()) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
      await save();
      await render(true);
      await loadTimings();
      paintReview();
      const box = els.frame.contentDocument?.querySelector('.listen audio') as HTMLAudioElement | null;
      box?.load();
    }
  }
  els.recFile.addEventListener('change', () => {
    const file = els.recFile.files?.[0];
    els.recFile.value = '';
    if (file && current) void runJob(() => attachRecording(current!.id, file));
  });
  els.recRealign.addEventListener('click', () => current && void runJob(() => realign(current!.id)));

  function showTab(tab: 'preview' | 'diff') {
    els.tabPreview.setAttribute('aria-selected', String(tab === 'preview'));
    els.tabDiff.setAttribute('aria-selected', String(tab === 'diff'));
    els.frame.hidden = tab !== 'preview';
    els.diff.hidden = tab !== 'diff';
    if (tab === 'preview') {
      els.viewNote.textContent = '';
      els.restore.hidden = true;
      historySource = null;
      markHistory(null);
    }
  }
  function showDiff(text: string, note: string) {
    els.diff.innerHTML = text.trim()
      ? text
          .split('\n')
          .map((line) => {
            const cls = /^(\+\+\+|---|diff |index |new file|deleted file|similarity|rename)/.test(line)
              ? 'meta'
              : line.startsWith('@@')
                ? 'hunk'
                : line.startsWith('+')
                  ? 'add'
                  : line.startsWith('-')
                    ? 'del'
                    : '';
            return `<span class="${cls}">${escapeHtml(line) || ' '}</span>`;
          })
          .join('')
      : '<span class="meta">No changes since the last commit.</span>';
    els.viewNote.textContent = note;
    showTab('diff');
    els.viewNote.textContent = note;
  }
  async function diffWorking() {
    if (!current) return;
    try {
      const { diff } = await api<{ diff: string }>(`/git/diff?id=${current.id}`);
      showDiff(diff, isDirty() ? 'Saved file vs last commit. Unsaved edits are not included.' : 'Saved file vs last commit');
    } catch (e) {
      setStatus((e as Error).message, true);
    }
  }
  els.tabPreview.addEventListener('click', () => showTab('preview'));
  els.tabDiff.addEventListener('click', () => void diffWorking());
  els.showDiff.addEventListener('click', () => void diffWorking());

  // History
  function markHistory(hash: string | null) {
    for (const b of els.history.querySelectorAll('button')) b.setAttribute('aria-current', String(b.dataset.hash === hash));
  }
  async function loadHistory() {
    if (!current) return els.history.replaceChildren();
    const { log } = await api<{ log: Commit[] }>(`/git/log?id=${current.id}`);
    if (!log.length) {
      els.history.innerHTML = '<li class="ed-log-empty">Not committed yet.</li>';
      return;
    }
    els.history.replaceChildren(
      ...log.map((c) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.hash = c.hash;
        b.innerHTML = `<span class="ed-log-subject"></span><span class="ed-log-meta">${c.short} · ${shortDate(c.date)}</span>`;
        b.querySelector('.ed-log-subject')!.textContent = c.subject;
        b.addEventListener('click', () => void openVersion(c));
        li.append(b);
        return li;
      }),
    );
  }
  async function openVersion(c: Commit) {
    if (!current) return;
    try {
      const { source: old, diff } = await api<{ source: string; diff: string }>(`/git/show?id=${current.id}&hash=${c.hash}`);
      showDiff(diff, `${c.short} · ${c.subject}`);
      historySource = { source: old, label: c.short };
      els.restore.hidden = false;
      markHistory(c.hash);
    } catch (e) {
      setStatus((e as Error).message, true);
    }
  }
  // Restoring loads the old text into the editor only; saving and committing it is up to you.
  els.restore.addEventListener('click', () => {
    if (!historySource) return;
    const { source: old, label } = historySource;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: old } });
    showTab('preview');
    setStatus(`Loaded ${label} into the editor. Save or commit to keep it.`);
    view.focus();
  });

  // Posts
  function renderList() {
    els.list.replaceChildren(
      ...posts.map((p) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-current', String(p.id === current?.id));
        const flags = [p.draft && 'draft', p.unlisted && 'unlisted'].filter(Boolean).join(' · ');
        b.innerHTML = `<span class="ed-list-title"></span><span class="ed-status" data-status="${p.status}">${p.status === 'clean' ? '' : p.status}</span><span class="ed-list-meta"></span>`;
        b.querySelector('.ed-list-title')!.textContent = p.title;
        b.querySelector('.ed-list-meta')!.textContent = [`${p.id}.md`, p.date, flags].filter(Boolean).join(' · ');
        b.addEventListener('click', () => void open(p.id));
        li.append(b);
        return li;
      }),
    );
  }
  async function loadList() {
    posts = await api<PostRow[]>('/posts');
    posts.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    if (current) current.status = posts.find((p) => p.id === current!.id)?.status ?? current.status;
    renderList();
    refreshChrome();
  }

  async function open(id: string, text?: string, cursor = 0) {
    if (current?.id === id && text === undefined) return;
    if (isDirty() && !confirm(`Discard unsaved changes to ${current!.id}.md?`)) return;
    try {
      const src = text ?? (await api<{ source: string }>(`/post?id=${id}`)).source;
      current = { id, saved: src, status: posts.find((p) => p.id === id)?.status ?? 'clean' };
      els.commitMsg.value = '';
      els.fileName.textContent = `src/content/blog/${id}.md`;
      lastRender = pending = null;
      timings = null;
      items = [];
      itemAt = -1;
      els.recMsg.textContent = '';
      els.recMsg.classList.remove('is-error');
      showRecording();
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: src } });
      els.frame.contentWindow?.scrollTo({ top: 0, behavior: 'instant' });
      history.replaceState(null, '', `#${id}`);
      showTab('preview');
      setStatus('');
      renderList();
      refreshChrome();
      await loadHistory();
      // Focus first: focusing reads the page selection back into the editor.
      view.focus();
      view.dispatch({ selection: { anchor: Math.min(cursor, src.length) }, scrollIntoView: true });
    } catch (e) {
      setStatus((e as Error).message, true);
    }
  }

  async function save() {
    if (!current) return false;
    const text = source();
    quietReloads();
    try {
      await api(`/post?id=${current.id}`, { method: 'PUT', body: { source: text } });
      current.saved = text;
      setStatus(`Saved ${current.id}.md`);
      await loadList();
      return true;
    } catch (e) {
      setStatus(`Save failed: ${(e as Error).message}`, true);
      return false;
    }
  }

  async function commit() {
    if (!current) return;
    if (isDirty() && !(await save())) return;
    if (current.status === 'clean') return setStatus('Nothing to commit.');
    const message = els.commitMsg.value.trim();
    if (!message) return setStatus('Write a commit message first.', true);
    try {
      const { commit: hash } = await api<{ commit: string }>('/git/commit', { method: 'POST', body: { id: current.id, message } });
      els.commitMsg.value = '';
      await loadList();
      await loadHistory();
      setStatus(`Committed ${hash}: ${message}`);
      if (!els.diff.hidden && !historySource) void diffWorking();
    } catch (e) {
      setStatus(`Commit failed: ${(e as Error).message}`, true);
    }
  }
  els.save.addEventListener('click', () => void save());
  els.commitForm.addEventListener('submit', (e) => {
    e.preventDefault();
    void commit();
  });

  // New post
  els.newToggle.addEventListener('click', () => {
    els.newForm.hidden = !els.newForm.hidden;
    els.newToggle.setAttribute('aria-expanded', String(!els.newForm.hidden));
    if (!els.newForm.hidden) els.newId.focus();
  });
  const checkId = () => {
    const id = els.newId.value;
    const bad = id !== '' && !ID.test(id);
    const taken = posts.some((p) => p.id === id);
    els.newHint.textContent = taken
      ? `${id}.md already exists.`
      : bad
        ? 'Only lowercase letters, digits and single hyphens, not at either end.'
        : 'Lowercase letters, digits and single hyphens. It becomes the URL.';
    els.newHint.classList.toggle('is-error', bad || taken);
    return id !== '' && !bad && !taken;
  };
  els.newId.addEventListener('input', checkId);
  els.newForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!checkId()) return;
    if (isDirty() && !confirm(`Discard unsaved changes to ${current!.id}.md?`)) return;
    quietReloads();
    try {
      const created = await api<{ id: string; source: string }>('/post', { method: 'POST', body: { id: els.newId.value } });
      els.newId.value = '';
      els.newForm.hidden = true;
      els.newToggle.setAttribute('aria-expanded', 'false');
      await loadList();
      current = null;
      // The cursor starts on the first body line.
      await open(created.id, created.source, created.source.length);
    } catch (err) {
      els.newHint.textContent = (err as Error).message;
      els.newHint.classList.add('is-error');
    }
  });

  // ⌘ plus a letter moves around: Vim keeps Ctrl, and the browser doesn't reserve these.
  const jumps: Record<string, () => void> = {
    e: () => (showPane('write'), view.focus()),
    p: () => (showTab('preview'), showPane('write'), els.frame.contentWindow?.focus()),
    d: () => (showPane('write'), void diffWorking().then(() => els.diff.focus())),
    g: () => (showPane('tools'), els.commitMsg.focus()),
  };
  els.commitMsg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') (e.preventDefault(), view.focus());
  });

  // Page keys, here and in the preview frame. Capture phase, so they win over Vim's own keys.
  function onKeys(e: KeyboardEvent) {
    const stop = () => (e.preventDefault(), e.stopPropagation());
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyJ' || e.code === 'KeyK') && items.length) {
      stop();
      return step(e.code === 'KeyJ' ? 1 : -1);
    }
    const jump = e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && jumps[e.key.toLowerCase()];
    if (jump) {
      stop();
      return jump();
    }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.key === 's') {
      stop();
      void save();
    } else if (e.key === 'Enter') {
      stop();
      void commit();
    } else if (e.key === ' ' && e.ctrlKey) {
      stop();
      play();
    }
  }
  window.addEventListener('keydown', onKeys, true);
  window.addEventListener('beforeunload', (e) => {
    if (isDirty()) e.preventDefault();
  });

  // Narrow windows show one pane at a time; wide ones ignore the choice.
  function showPane(pane: string) {
    document.body.dataset.pane = pane;
    for (const o of document.querySelectorAll<HTMLElement>('.ed-nav button')) o.setAttribute('aria-current', String(o.dataset.pane === pane));
    if (pane === 'write') requestAnimationFrame(() => view.requestMeasure());
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('.ed-nav button')) {
    b.addEventListener('click', () => showPane(b.dataset.pane ?? 'write'));
  }

  // The snippet cheat sheet.
  els.snippets.replaceChildren(
    ...SNIPPETS.map((s) => {
      const row = document.createElement('div');
      row.innerHTML = '<dt></dt><dd></dd>';
      row.querySelector('dt')!.textContent = s.trigger;
      row.querySelector('dd')!.textContent = s.label;
      return row;
    }),
  );

  void loadList().then(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    const start = posts.find((p) => p.id === id) ?? posts[0];
    if (start) void open(start.id);
  });
}
