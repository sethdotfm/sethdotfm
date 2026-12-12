// Client for the dev-only editor (EditorPage.astro: posts, or credits when the page's kind says so), through client/api.ts to api.mjs. The parts:
// client/scroll-sync.ts (source and preview stay level), client/preview-edit.ts (typing in the
// preview), client/snippets.ts, client/review-panel.ts and review.ts (recording vs text),
// client/recording.ts, client/history.ts (diff and history). This file holds the post, the
// render loop, the posts list and the keys.
import { EditorView } from '@codemirror/view';
import { neovimSetup } from './client/setup';
import { EditorState } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { yamlFrontmatter } from '@codemirror/lang-yaml';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { vim, Vim } from '@replit/codemirror-vim';
import { createScrollSync } from './client/scroll-sync';
import { createPreviewEdit } from './client/preview-edit';
import { SNIPPETS, snippetKeys } from './client/snippets';
import { reviewMarks } from './client/review';
import { createReviewPanel } from './client/review-panel';
import { attach as attachRecording, realign, watch, withAudio, withoutAudio, type Job } from './client/recording';
import { decode, req } from '../scripts/blog/dom';
import { api } from './client/api';
import { createHistory } from './client/history';
import { createSync } from './client/sync';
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

export function initEditor() {
  const dir = document.body.dataset.kind === 'credits' ? 'src/content/credits' : 'src/content/blog';
  const pageTitle = document.title;
  const els = {
    list: req<HTMLOListElement>(document, '#post-list'),
    newToggle: req<HTMLButtonElement>(document, '#new-toggle'),
    newForm: req<HTMLFormElement>(document, '#new-form'),
    newId: req<HTMLInputElement>(document, '#new-id'),
    newHint: req<HTMLParagraphElement>(document, '#new-hint'),
    fileName: req<HTMLElement>(document, '#file-name'),
    dirty: req<HTMLElement>(document, '#dirty'),
    save: req<HTMLButtonElement>(document, '#save'),
    frame: req<HTMLIFrameElement>(document, '#preview'),
    diff: req<HTMLPreElement>(document, '#diff'),
    words: req<HTMLElement>(document, '#stat-words'),
    chars: req<HTMLElement>(document, '#stat-chars'),
    minutes: req<HTMLElement>(document, '#stat-minutes'),
    visibility: req<HTMLElement>(document, '#stat-visibility'),
    errors: req<HTMLUListElement>(document, '#errors'),
    gitStatus: req<HTMLElement>(document, '#git-status'),
    commitForm: req<HTMLFormElement>(document, '#commit-form'),
    commitMsg: req<HTMLTextAreaElement>(document, '#commit-msg'),
    commit: req<HTMLButtonElement>(document, '#commit'),
    showDiff: req<HTMLButtonElement>(document, '#show-diff'),
    gitMsg: req<HTMLElement>(document, '#git-msg'),
    recState: req<HTMLElement>(document, '#rec-state'),
    recFile: req<HTMLInputElement>(document, '#rec-file'),
    recRealign: req<HTMLButtonElement>(document, '#rec-realign'),
    recProgress: req<HTMLProgressElement>(document, '#rec-progress'),
    recMsg: req<HTMLElement>(document, '#rec-msg'),
    review: req<HTMLElement>(document, '#review'),
    playerSeek: req<HTMLInputElement>(document, '#player-seek'),
    playerFollow: req<HTMLInputElement>(document, '#player-follow'),
    snippets: req<HTMLElement>(document, '#snippets'),
  };

  let current: { id: string; saved: string; status: string } | null = null;
  let posts: PostRow[] = [];
  let renderSeq = 0;
  let renderTimer: ReturnType<typeof setTimeout> | undefined;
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

  // Editor: always Vim, with its mode line.
  const view = new EditorView({
    parent: req<HTMLElement>(document, '#source'),
    state: EditorState.create({
      doc: '',
      extensions: [
        // Vim must come before other keymaps.
        vim({ status: true }),
        snippetKeys,
        neovimSetup(),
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
    document.title = current ? `${dirty ? '• ' : ''}${current.id} · Editor` : pageTitle;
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
  const reviewPanel = createReviewPanel({ view, frame: els.frame, sync, article });

  /** Put a render in the preview. */
  function show(out: Render) {
    const api = previewApi();
    if (!api) return;
    api.swap(out.html);
    edit.prepare();
    sync.refresh();
    reviewPanel.paint();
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
    els.review.hidden = !audio || !reviewPanel.hasTimings();
  }

  async function loadTimings() {
    await reviewPanel.load(lastRender?.audio?.words);
    showRecording();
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
    els.recMsg.textContent = 'Aligned. It plays in the preview but stays uncommitted: commit to keep it, or discard it from the diff.';
    // The post names its recording in the editor only; saving and committing are up to you.
    if (current?.id === id) {
      const next = withAudio(source(), `/audio/${id}.mp3`);
      if (next !== source()) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
      await recordingLoaded();
    }
  }
  /** The recording files changed on disk: re-render, re-read the timings and reload the player. */
  async function recordingLoaded() {
    await render(true);
    await loadTimings();
    reviewPanel.paint();
    const box = els.frame.contentDocument?.querySelector('.listen audio') as HTMLAudioElement | null;
    box?.load();
    await loadList();
  }
  els.recFile.addEventListener('change', () => {
    const file = els.recFile.files?.[0];
    els.recFile.value = '';
    if (file && current) void runJob(() => attachRecording(current!.id, file));
  });
  els.recRealign.addEventListener('click', () => current && void runJob(() => realign(current!.id)));

  const versions = createHistory({
    id: () => current?.id ?? null,
    isDirty,
    setStatus,
    restore: (old) => {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: old } });
      view.focus();
    },
    recordingChanged: async (present) => {
      quietReloads();
      // A post naming audio it doesn't have fails the build, so the name goes with the files.
      const next = present ? withAudio(source(), `/audio/${current?.id}.mp3`) : withoutAudio(source());
      if (next !== source()) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
      await recordingLoaded();
    },
  });
  els.showDiff.addEventListener('click', () => void versions.showWorking());

  const remote = createSync({
    isDirty,
    pushed: () => setStatus('Pushed.'),
    // A pull can change the open file: take the new text when there are no edits to keep.
    pulled: async () => {
      quietReloads();
      await loadList();
      if (current && !isDirty()) {
        const { source: text } = await api<{ source: string }>(`/post?id=${current.id}`).catch(() => ({ source: current!.saved }));
        if (text !== current.saved) {
          current.saved = text;
          view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
        }
      }
      await versions.load();
    },
  });
  void remote.refresh();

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
      els.fileName.textContent = `${dir}/${id}.md`;
      lastRender = pending = null;
      reviewPanel.reset();
      els.recMsg.textContent = '';
      els.recMsg.classList.remove('is-error');
      showRecording();
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: src } });
      els.frame.contentWindow?.scrollTo({ top: 0, behavior: 'instant' });
      history.replaceState(null, '', `#${id}`);
      versions.showPreview();
      setStatus('');
      renderList();
      refreshChrome();
      await versions.load();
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
      await versions.committed();
      void remote.refresh();
      setStatus(`Committed ${hash}: ${message}`);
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

  // The files column folds away on wide windows, and stays as left across loads.
  const FILES_KEY = 'editor-files';
  const foldBtn = req<HTMLButtonElement>(document, '#fold-files');
  const unfoldBtn = req<HTMLButtonElement>(document, '#unfold-files');
  function setFiles(open: boolean, focus = false) {
    document.body.dataset.files = open ? 'open' : 'closed';
    foldBtn.setAttribute('aria-expanded', String(open));
    unfoldBtn.setAttribute('aria-expanded', String(open));
    localStorage.setItem(FILES_KEY, open ? 'open' : 'closed');
    requestAnimationFrame(() => view.requestMeasure());
    if (focus) (open ? foldBtn : unfoldBtn).focus();
  }
  const filesOpen = () => document.body.dataset.files !== 'closed';
  setFiles(localStorage.getItem(FILES_KEY) !== 'closed');
  foldBtn.addEventListener('click', () => setFiles(false, true));
  unfoldBtn.addEventListener('click', () => setFiles(true, true));

  // Preview width: narrow is the pane itself; wide lays the page out at least WIDE_PX across, scaled
  // down to fit, so its desktop breakpoints apply.
  const WIDE_PX = 1200;
  const WIDTH_KEY = 'editor-preview-width';
  const stage = req<HTMLElement>(document, '#stage');
  const widthBtns = [...document.querySelectorAll<HTMLButtonElement>('.ed-widths button')];
  const fit = () => {
    const w = stage.clientWidth;
    stage.style.setProperty('--scale', String(w / Math.max(WIDE_PX, w)));
  };
  function setWidth(width: string) {
    stage.dataset.width = width;
    for (const b of widthBtns) b.setAttribute('aria-pressed', String(b.dataset.width === width));
    localStorage.setItem(WIDTH_KEY, width);
    fit();
  }
  new ResizeObserver(fit).observe(stage);
  for (const b of widthBtns) b.addEventListener('click', () => setWidth(b.dataset.width!));
  setWidth(localStorage.getItem(WIDTH_KEY) === 'wide' ? 'wide' : 'narrow');

  // ⌘ plus a letter moves around: Vim keeps Ctrl, and the browser doesn't reserve these.
  const jumps: Record<string, () => void> = {
    e: () => (showPane('write'), view.focus()),
    p: () => (versions.showPreview(), showPane('write'), els.frame.contentWindow?.focus()),
    d: () => (showPane('write'), void versions.showWorking().then(() => els.diff.focus())),
    g: () => (showPane('tools'), els.commitMsg.focus()),
    b: () => setFiles(!filesOpen()),
  };
  els.commitMsg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') (e.preventDefault(), view.focus());
  });

  // Page keys, here and in the preview frame. Capture phase, so they win over Vim's own keys.
  function onKeys(e: KeyboardEvent) {
    const stop = () => (e.preventDefault(), e.stopPropagation());
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyJ' || e.code === 'KeyK') && reviewPanel.step(e.code === 'KeyJ' ? 1 : -1)) {
      return stop();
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
      reviewPanel.play();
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
    const id = decode(location.hash.slice(1));
    const start = posts.find((p) => p.id === id) ?? posts[0];
    if (start) void open(start.id);
  });
}
