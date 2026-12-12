// Push and pull act on the whole branch, not the open file (api.mjs, /git/sync).
import { req } from '../../scripts/blog/dom';
import { api } from './api';

interface Commit {
  hash: string;
  short: string;
  author: string;
  date: string;
  subject: string;
  files: string[];
}
interface Sync {
  branch: string;
  upstream: string | null;
  ahead: Commit[];
  behind: Commit[];
}

interface Options {
  /** A pull waits for a save, so a later save can't overwrite what it brought. */
  isDirty: () => boolean;
  /** Files on disk may have changed under the editor. */
  pulled: () => Promise<void>;
  pushed: () => void;
}

const shortDate = (iso: string) => iso.slice(0, 16).replace('T', ' ');
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function createSync({ isDirty, pulled, pushed }: Options) {
  const button = req<HTMLButtonElement>(document, '#sync');
  const counts = req<HTMLElement>(document, '#sync-counts');
  const dialog = req<HTMLDialogElement>(document, '#sync-dialog');
  const title = req<HTMLElement>(dialog, '#sync-title');
  const aheadList = req<HTMLOListElement>(dialog, '#sync-ahead');
  const behindList = req<HTMLOListElement>(dialog, '#sync-behind');
  const aheadHead = req<HTMLElement>(dialog, '#sync-ahead-head');
  const behindHead = req<HTMLElement>(dialog, '#sync-behind-head');
  const msg = req<HTMLElement>(dialog, '#sync-msg');
  const push = req<HTMLButtonElement>(dialog, '#sync-push');
  const pull = req<HTMLButtonElement>(dialog, '#sync-pull');
  let state: Sync | null = null;
  let busy = false;

  const say = (text: string, error = false) => {
    msg.textContent = text;
    msg.classList.toggle('is-error', error);
  };

  const fill = (list: HTMLOListElement, commits: Commit[], empty: string) => {
    if (!commits.length) {
      list.innerHTML = `<li class="ed-log-empty"></li>`;
      list.firstElementChild!.textContent = empty;
      return;
    }
    list.replaceChildren(
      ...commits.map((c) => {
        const li = document.createElement('li');
        li.innerHTML = '<span class="ed-log-subject"></span><span class="ed-log-meta"></span><ul class="ed-sync-files"></ul>';
        req(li, '.ed-log-subject').textContent = c.subject;
        req(li, '.ed-log-meta').textContent = `${c.short} · ${c.author} · ${shortDate(c.date)} · ${plural(c.files.length, 'file')}`;
        req(li, '.ed-sync-files').replaceChildren(...c.files.map((f) => Object.assign(document.createElement('li'), { textContent: f })));
        return li;
      }),
    );
  };

  /** The button's counts, from what git already knows; the popup fetches first. */
  function showCounts() {
    const ahead = state?.ahead.length ?? 0;
    const behind = state?.behind.length ?? 0;
    const said = !state?.upstream
      ? 'no upstream'
      : [ahead && `${ahead} to push`, behind && `${behind} to pull`].filter(Boolean).join(', ') || 'up to date';
    counts.textContent = !state?.upstream ? '–' : [ahead && `${ahead}↑`, behind && `${behind}↓`].filter(Boolean).join(' ');
    button.title = `Push and pull: ${said}`;
    button.setAttribute('aria-label', `Push and pull, ${said}`);
  }

  function render() {
    if (!state) return;
    title.textContent = state.upstream ? `${state.branch} → ${state.upstream}` : state.branch;
    aheadHead.textContent = `To push (${state.ahead.length})`;
    behindHead.textContent = `To pull (${state.behind.length})`;
    fill(aheadList, state.ahead, 'Nothing to push.');
    fill(behindList, state.behind, 'Nothing to pull.');
    push.disabled = busy || !state.upstream || !state.ahead.length || state.behind.length > 0;
    pull.disabled = busy || !state.upstream || !state.behind.length;
    if (!state.upstream) say('This branch has no upstream. Push it once from a terminal with git push -u.', true);
    else if (state.ahead.length && state.behind.length) say('The remote has commits this branch lacks. Pull them first, then push.');
    else say('');
    showCounts();
  }

  async function refresh(fetch: boolean) {
    state = await api<Sync>(`/git/sync${fetch ? '?fetch=1' : ''}`);
    render();
  }

  async function run(what: 'push' | 'pull') {
    if (what === 'pull' && isDirty()) return say('Save or discard your edits before pulling.', true);
    busy = true;
    push.disabled = pull.disabled = true;
    say(what === 'push' ? 'Pushing…' : 'Pulling…');
    try {
      await api(`/git/${what}`, { method: 'POST', body: {} });
      busy = false;
      await refresh(false);
      say(what === 'push' ? `Pushed to ${state?.upstream}.` : `Pulled from ${state?.upstream}.`);
      if (what === 'pull') await pulled();
      else pushed();
    } catch (e) {
      busy = false;
      render();
      say((e as Error).message, true);
    }
  }

  button.addEventListener('click', async () => {
    say('Fetching…');
    dialog.showModal();
    try {
      await refresh(true);
    } catch (e) {
      say(`Fetch failed: ${(e as Error).message}`, true);
    }
  });
  push.addEventListener('click', () => void run('push'));
  pull.addEventListener('click', () => void run('pull'));
  // Close is a method="dialog" form; this covers backdrop clicks where closedby isn't supported.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  return {
    /** Re-count after a commit, without a fetch. */
    refresh: () => refresh(false).catch(() => {}),
  };
}
