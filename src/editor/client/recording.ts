/** Attaching a recording to a post and aligning it (api.mjs: POST /audio, /audio/realign, GET
    /audio/job), with progress. */
export interface Job {
  state: 'none' | 'running' | 'done' | 'error';
  progress: number;
  error: string;
}

const HEADERS = { 'X-Blog-Editor': '1' };

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`/editor/api${path}`, { ...init, headers: { ...HEADERS, ...init.headers } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

/** Poll a post's job until it ends, reporting progress. */
export async function watch(id: string, onProgress: (job: Job) => void): Promise<Job> {
  for (;;) {
    const job: Job = await call(`/audio/job?id=${id}`);
    onProgress(job);
    if (job.state !== 'running') return job;
    await new Promise((r) => setTimeout(r, 400));
  }
}

export async function attach(id: string, file: File) {
  await call(`/audio?id=${id}&name=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  });
}

export async function realign(id: string) {
  await call('/audio/realign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
}

/** The source with `audio:` set in its front matter. */
export function withAudio(source: string, src: string): string {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source);
  if (!fm) return `---\naudio: ${src}\n---\n\n${source}`;
  const body = fm[1];
  const next = /^audio:.*$/m.test(body) ? body.replace(/^audio:.*$/m, `audio: ${src}`) : `${body}\naudio: ${src}`;
  return source.slice(0, fm.index) + fm[0].replace(body, () => next) + source.slice(fm.index + fm[0].length);
}
