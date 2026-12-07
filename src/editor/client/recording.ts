/** Attaching a recording to a post and aligning it (api.mjs: POST /audio, /audio/realign, GET
    /audio/job), with progress. */
import { api } from './api';

export interface Job {
  state: 'none' | 'running' | 'done' | 'error';
  progress: number;
  error: string;
}

/** Poll a post's job until it ends, reporting progress. */
export async function watch(id: string, onProgress: (job: Job) => void): Promise<Job> {
  for (;;) {
    const job = await api<Job>(`/audio/job?id=${id}`);
    onProgress(job);
    if (job.state !== 'running') return job;
    await new Promise((r) => setTimeout(r, 400));
  }
}

export async function attach(id: string, file: File) {
  await api(`/audio?id=${id}&name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
}

export async function realign(id: string) {
  await api('/audio/realign', { method: 'POST', body: { id } });
}

/** The source with `audio:` set in its front matter. */
export function withAudio(source: string, src: string): string {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source);
  if (!fm) return `---\naudio: ${src}\n---\n\n${source}`;
  const body = fm[1];
  const next = /^audio:.*$/m.test(body) ? body.replace(/^audio:.*$/m, `audio: ${src}`) : `${body}\naudio: ${src}`;
  return source.slice(0, fm.index) + fm[0].replace(body, () => next) + source.slice(fm.index + fm[0].length);
}

/** The source without `audio:` in its front matter, for when its recording goes. */
export function withoutAudio(source: string): string {
  return source.replace(/^(---\r?\n[\s\S]*?)^audio:.*\r?\n/m, '$1');
}
