/** The middle column's second view and the History list: the saved file's diff against the last
 * commit, or an old version's own diff with a button that loads that version into the editor. */
import { req } from '../../scripts/blog/dom';
import { api } from './api';

interface Commit {
  hash: string;
  short: string;
  author: string;
  date: string;
  subject: string;
}

/** An old version on show, which Restore loads. */
interface Version {
  hash: string;
  label: string;
  source: string;
}

interface Options {
  /** The open post, if any. */
  id: () => string | null;
  isDirty: () => boolean;
  setStatus: (text: string, error?: boolean) => void;
  /** Put old text in the editor, unsaved. */
  restore: (source: string) => void;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const shortDate = (iso: string) => iso.slice(0, 16).replace('T', ' ');

function lineClass(line: string) {
  if (/^(\+\+\+|---|diff |index |new file|deleted file|similarity|rename)/.test(line)) return 'meta';
  if (line.startsWith('@@')) return 'hunk';
  if (line.startsWith('+')) return 'add';
  if (line.startsWith('-')) return 'del';
  return '';
}

export function createHistory({ id, isDirty, setStatus, restore }: Options) {
  const tabPreview = req<HTMLButtonElement>(document, '#tab-preview');
  const tabDiff = req<HTMLButtonElement>(document, '#tab-diff');
  const note = req<HTMLElement>(document, '#view-note');
  const restoreButton = req<HTMLButtonElement>(document, '#restore');
  const frame = req<HTMLIFrameElement>(document, '#preview');
  const diffView = req<HTMLPreElement>(document, '#diff');
  const list = req<HTMLOListElement>(document, '#history');

  let version: Version | null = null;

  /** Which version the diff shows, if an old one: the list marks it and Restore loads it. */
  function setVersion(v: Version | null) {
    version = v;
    restoreButton.hidden = !v;
    for (const b of list.querySelectorAll('button')) b.setAttribute('aria-current', String(b.dataset.hash === v?.hash));
  }

  function showPreview() {
    tabPreview.setAttribute('aria-selected', 'true');
    tabDiff.setAttribute('aria-selected', 'false');
    frame.hidden = false;
    diffView.hidden = true;
    note.textContent = '';
    setVersion(null);
  }

  function showDiff(text: string, label: string, v: Version | null) {
    diffView.innerHTML = text.trim()
      ? text
          .split('\n')
          .map((line) => `<span class="${lineClass(line)}">${escapeHtml(line) || ' '}</span>`)
          .join('')
      : '<span class="meta">No changes since the last commit.</span>';
    tabPreview.setAttribute('aria-selected', 'false');
    tabDiff.setAttribute('aria-selected', 'true');
    frame.hidden = true;
    diffView.hidden = false;
    note.textContent = label;
    setVersion(v);
  }

  /** The saved file against the last commit. */
  async function showWorking() {
    const post = id();
    if (!post) return;
    try {
      const { diff } = await api<{ diff: string }>(`/git/diff?id=${post}`);
      showDiff(diff, isDirty() ? 'Saved file vs last commit. Unsaved edits are not included.' : 'Saved file vs last commit', null);
    } catch (e) {
      setStatus((e as Error).message, true);
    }
  }

  async function showVersion(c: Commit) {
    const post = id();
    if (!post) return;
    try {
      const { source, diff } = await api<{ source: string; diff: string }>(`/git/show?id=${post}&hash=${c.hash}`);
      showDiff(diff, `${c.short} · ${c.subject}`, { hash: c.hash, label: c.short, source });
    } catch (e) {
      setStatus((e as Error).message, true);
    }
  }

  async function load() {
    const post = id();
    if (!post) return list.replaceChildren();
    const { log } = await api<{ log: Commit[] }>(`/git/log?id=${post}`);
    if (!log.length) {
      list.innerHTML = '<li class="ed-log-empty">Not committed yet.</li>';
      return;
    }
    list.replaceChildren(
      ...log.map((c) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.hash = c.hash;
        b.innerHTML = `<span class="ed-log-subject"></span><span class="ed-log-meta">${c.short} · ${shortDate(c.date)}</span>`;
        req(b, '.ed-log-subject').textContent = c.subject;
        b.addEventListener('click', () => void showVersion(c));
        li.append(b);
        return li;
      }),
    );
  }

  tabPreview.addEventListener('click', showPreview);
  tabDiff.addEventListener('click', () => void showWorking());
  // Restoring loads the old text into the editor only; saving and committing it is up to you.
  restoreButton.addEventListener('click', () => {
    if (!version) return;
    const { source, label } = version;
    restore(source);
    showPreview();
    setStatus(`Loaded ${label} into the editor. Save or commit to keep it.`);
  });

  return {
    showPreview,
    showWorking,
    load,
    /** After a commit: the history grew, and a working diff on show is out of date. */
    async committed() {
      await load();
      if (!diffView.hidden && !version) void showWorking();
    },
  };
}
