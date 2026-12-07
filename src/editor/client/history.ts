/** The middle column's second view and the History list, over a post's text and its recording:
 * the working copy against the last commit, or an old commit's own change, with buttons to load
 * that version's text into the editor or put its recording back. */
import { clock } from '../../scripts/blog/clock';
import { req } from '../../scripts/blog/dom';
import { api } from './api';

interface Commit {
  hash: string;
  short: string;
  author: string;
  date: string;
  subject: string;
  parts: { text: boolean; recording: boolean; timings: boolean };
}

/** A recording as api.mjs describes it at one revision. */
interface Recording {
  bytes: number | null;
  timings: { words: number; source: string; duration: number } | null;
}
type RecordingChange = { before: Recording | null; after: Recording | null } | null;

/** An old commit on show: its text for Load into editor, and whether it changed the recording. */
interface Version {
  hash: string;
  label: string;
  source: string | null;
  recording: boolean;
}

interface Options {
  /** The open post, if any. */
  id: () => string | null;
  isDirty: () => boolean;
  setStatus: (text: string, error?: boolean) => void;
  /** Put old text in the editor, unsaved. */
  restore: (source: string) => void;
  /** The recording files changed under the editor; `present` says whether the post still has one. */
  recordingChanged: (present: boolean) => Promise<void>;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const shortDate = (iso: string) => iso.slice(0, 16).replace('T', ' ');

const kb = (bytes: number | null) => (bytes === null ? 'no audio' : `${Math.round(bytes / 1024)} KB`);
const describe = (r: Recording) =>
  [kb(r.bytes), r.timings && `${clock(r.timings.duration)} · ${r.timings.words} words · ${r.timings.source}`].filter(Boolean).join(' · ');

/** The recording's lines above the text diff. */
function recordingLines(change: RecordingChange): string[] {
  if (!change) return [];
  const { before, after } = change;
  if (!before && after) return [`+ Recording, new: ${describe(after)}`, ''];
  if (before && !after) return [`- Recording, removed: was ${describe(before)}`, ''];
  if (before && after) return [`- Recording, was: ${describe(before)}`, `+ Recording, now: ${describe(after)}`, ''];
  return [];
}

function lineClass(line: string) {
  if (/^(\+\+\+|---|diff |index |new file|deleted file|similarity|rename)/.test(line)) return 'meta';
  if (line.startsWith('@@')) return 'hunk';
  if (line.startsWith('+')) return 'add';
  if (line.startsWith('-')) return 'del';
  return '';
}

export function createHistory({ id, isDirty, setStatus, restore, recordingChanged }: Options) {
  const tabPreview = req<HTMLButtonElement>(document, '#tab-preview');
  const tabDiff = req<HTMLButtonElement>(document, '#tab-diff');
  const note = req<HTMLElement>(document, '#view-note');
  const restoreButton = req<HTMLButtonElement>(document, '#restore');
  const recordingButton = req<HTMLButtonElement>(document, '#restore-recording');
  const frame = req<HTMLIFrameElement>(document, '#preview');
  const diffView = req<HTMLPreElement>(document, '#diff');
  const list = req<HTMLOListElement>(document, '#history');

  let version: Version | null = null;

  /** Which version the diff shows, if an old one: the list marks it, and its buttons act on it. On
      the working diff, the recording button discards uncommitted recording changes instead. */
  function setVersion(v: Version | null, recordingChanged = false) {
    version = v;
    restoreButton.hidden = !v?.source;
    recordingButton.hidden = !(v ? v.recording : recordingChanged);
    recordingButton.textContent = v ? 'Restore this recording' : 'Discard recording changes';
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

  function showDiff(text: string, recording: RecordingChange, label: string, v: Version | null) {
    const lines = [...recordingLines(recording), ...(text.trim() ? text.split('\n') : recording ? ['  Text unchanged.'] : [])];
    diffView.innerHTML = lines.length
      ? lines.map((line) => `<span class="${lineClass(line)}">${escapeHtml(line) || ' '}</span>`).join('')
      : '<span class="meta">No changes since the last commit.</span>';
    tabPreview.setAttribute('aria-selected', 'false');
    tabDiff.setAttribute('aria-selected', 'true');
    frame.hidden = true;
    diffView.hidden = false;
    note.textContent = label;
    setVersion(v, !!recording);
  }

  /** The saved file against the last commit. */
  async function showWorking() {
    const post = id();
    if (!post) return;
    try {
      const { diff, recording } = await api<{ diff: string; recording: RecordingChange }>(`/git/diff?id=${post}`);
      showDiff(diff, recording, isDirty() ? 'Saved files vs last commit. Unsaved edits are not included.' : 'Saved files vs last commit', null);
    } catch (e) {
      setStatus((e as Error).message, true);
    }
  }

  async function showVersion(c: Commit) {
    const post = id();
    if (!post) return;
    try {
      const { source, diff, recording } = await api<{ source: string | null; diff: string; recording: RecordingChange }>(
        `/git/show?id=${post}&hash=${c.hash}`,
      );
      showDiff(diff, recording, `${c.short} · ${c.subject}`, { hash: c.hash, label: c.short, source, recording: !!recording });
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
        const what = [c.parts.text && 'text', c.parts.recording && 'recording', c.parts.timings && !c.parts.recording && 'timings'].filter(Boolean);
        b.innerHTML = `<span class="ed-log-subject"></span><span class="ed-log-meta">${c.short} · ${shortDate(c.date)} · ${what.join(', ')}</span>`;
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
    if (!version?.source) return;
    const { source, label } = version;
    restore(source);
    showPreview();
    setStatus(`Loaded ${label} into the editor. Save or commit to keep it.`);
  });
  // Both write the post's recording files, so both ask first. Neither commits.
  recordingButton.addEventListener('click', async () => {
    const post = id();
    if (!post) return;
    const v = version;
    const ask = v
      ? `Put back the recording from ${v.label}? It replaces the post's current recording files, including any uncommitted ones. Commit afterwards to keep it.`
      : 'Discard the recording changes since the last commit? The new recording files are lost; this cannot be undone.';
    if (!confirm(ask)) return;
    try {
      const { restored } = await api<{ restored: boolean }>('/audio/restore', { method: 'POST', body: { id: post, hash: v?.hash ?? 'HEAD' } });
      await recordingChanged(restored);
      showPreview();
      setStatus(v ? `Recording from ${v.label} is back, uncommitted. Commit to keep it.` : 'Recording changes discarded.');
    } catch (e) {
      setStatus((e as Error).message, true);
    }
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
