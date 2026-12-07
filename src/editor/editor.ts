// Client for the dev-only post editor (Editor.astro). Talks to /editor/api (api.mjs).
import { EditorView, basicSetup } from 'codemirror';
import { Compartment, EditorState } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { yamlFrontmatter } from '@codemirror/lang-yaml';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { vim, Vim } from '@replit/codemirror-vim';

type PostRow = { id: string; title: string; date: string; draft: boolean; unlisted: boolean; status: string };
type Render = { html: string; errors: string[]; minutes: number; draft: boolean; unlisted: boolean };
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
const VIM_KEY = 'blog-editor:vim';
const bodyOf = (source: string) => source.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
const titleOf = (source: string) =>
  /^title:\s*(.+)$/m.exec(/^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? '')?.[1].trim().replace(/^(["'])(.*)\1$/, '$2');
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const shortDate = (iso: string) => iso.slice(0, 16).replace('T', ' ');

export function initEditor() {
  const els = {
    list: $<HTMLOListElement>('post-list'),
    newToggle: $<HTMLButtonElement>('new-toggle'),
    newForm: $<HTMLFormElement>('new-form'),
    newId: $<HTMLInputElement>('new-id'),
    newHint: $<HTMLParagraphElement>('new-hint'),
    fileName: $('file-name'),
    dirty: $('dirty'),
    vimToggle: $<HTMLInputElement>('vim-toggle'),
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
  };

  let current: { id: string; saved: string; status: string } | null = null;
  let posts: PostRow[] = [];
  let msgEdited = false;
  let renderSeq = 0;
  let renderTimer: ReturnType<typeof setTimeout> | undefined;
  let historySource: { source: string; label: string } | null = null;
  // Writing a post makes Astro's content layer ask every open page to reload, which would throw away
  // the cursor and Vim state. Reloads that follow a save are skipped (here and in the preview frame);
  // any other reload, such as an edit to the editor's own code, goes ahead.
  let quietUntil = 0;
  const quiet = () => Date.now() < quietUntil;
  const quietReloads = () => (quietUntil = Date.now() + 3000);
  (window as unknown as { blogEditorQuiet: () => boolean }).blogEditorQuiet = quiet;
  import.meta.hot?.on('vite:beforeFullReload', (payload: { path?: string }) => {
    // Vite reloads only when an .html path matches this page, so a path that never matches skips it.
    if (quiet()) payload.path = '/blog-editor-skip-reload.html';
  });

  // Editor
  const vimMode = new Compartment();
  const vimOn = localStorage.getItem(VIM_KEY) !== 'off';
  els.vimToggle.checked = vimOn;
  const view = new EditorView({
    parent: $('source'),
    state: EditorState.create({
      doc: '',
      extensions: [
        // Vim must come before other keymaps.
        vimMode.of(vimOn ? vim() : []),
        basicSetup,
        // Front matter as YAML; without this Markdown reads it as a setext heading.
        yamlFrontmatter({ content: markdown({ base: markdownLanguage, codeLanguages: languages }) }),
        syntaxHighlighting(markdownStyle),
        EditorView.lineWrapping,
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChange();
        }),
        EditorView.domEventHandlers({ scroll: syncScroll }),
      ],
    }),
  });
  els.vimToggle.addEventListener('change', () => {
    view.dispatch({ effects: vimMode.reconfigure(els.vimToggle.checked ? vim() : []) });
    localStorage.setItem(VIM_KEY, els.vimToggle.checked ? 'on' : 'off');
    view.focus();
  });
  Vim.defineEx('write', 'w', () => void save());
  Vim.defineEx('commit', 'commit', (_cm: unknown, params: { argString?: string }) => {
    const message = params.argString?.trim();
    if (message) {
      els.commitMsg.value = message;
      msgEdited = true;
    }
    void commit();
  });

  const source = () => view.state.doc.toString();
  const isDirty = () => current !== null && source() !== current.saved;

  function setStatus(text: string, error = false) {
    els.gitMsg.textContent = text;
    els.gitMsg.classList.toggle('is-error', error);
  }

  function suggestMessage() {
    if (!current || msgEdited) return;
    const title = titleOf(source()) || current.id;
    els.commitMsg.value = `${current.status === 'new' ? 'Add' : 'Edit'} “${title}”`;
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
    suggestMessage();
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
  const frameDoc = () => els.frame.contentDocument;
  async function render() {
    if (!current) return;
    const seq = ++renderSeq;
    try {
      const out = await api<Render>('/render', { method: 'POST', body: { id: current.id, source: source() } });
      if (seq !== renderSeq) return;
      const feed = frameDoc()?.querySelector('.feed');
      if (feed) feed.innerHTML = out.html;
      els.minutes.textContent = `${out.minutes} min`;
      els.visibility.textContent = out.draft ? 'Draft' : out.unlisted ? 'Unlisted' : 'Listed';
      els.errors.replaceChildren(...out.errors.map((e) => Object.assign(document.createElement('li'), { textContent: e })));
    } catch (e) {
      els.errors.replaceChildren(Object.assign(document.createElement('li'), { textContent: (e as Error).message }));
    }
  }
  // The iframe may load after the first render.
  els.frame.addEventListener('load', () => void render());

  // Scroll sync, source to preview, by position through the document.
  function syncScroll() {
    const s = view.scrollDOM;
    const doc = frameDoc()?.scrollingElement;
    if (!doc || els.frame.hidden) return;
    const max = s.scrollHeight - s.clientHeight;
    const frac = max > 0 ? s.scrollTop / max : 0;
    doc.scrollTop = frac * (doc.scrollHeight - doc.clientHeight);
  }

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
      msgEdited = false;
      els.commitMsg.value = '';
      els.fileName.textContent = `src/content/blog/${id}.md`;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: src } });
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
    suggestMessage();
    const message = els.commitMsg.value.trim();
    if (!message) return setStatus('Write a commit message first.', true);
    try {
      const { commit: hash } = await api<{ commit: string }>('/git/commit', { method: 'POST', body: { id: current.id, message } });
      msgEdited = false;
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
  els.commitMsg.addEventListener('input', () => (msgEdited = els.commitMsg.value.trim() !== ''));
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

  // Ctrl/Cmd-S saves, Ctrl/Cmd-Enter commits, from anywhere on the page. Capture phase so they win
  // over the editor's and Vim's own keys.
  window.addEventListener(
    'keydown',
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key === 's') {
        e.preventDefault();
        e.stopPropagation();
        void save();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        void commit();
      }
    },
    true,
  );
  window.addEventListener('beforeunload', (e) => {
    if (isDirty()) e.preventDefault();
  });

  void loadList().then(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    const start = posts.find((p) => p.id === id) ?? posts[0];
    if (start) void open(start.id);
  });
}
