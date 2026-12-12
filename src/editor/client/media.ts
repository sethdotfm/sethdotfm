/** Cropping and scaling a photo or video into the open entry's files (api.mjs: GET /media/check,
    POST /media). Only crop and size are chosen here; ffmpeg does the rest. */
import { req } from '../../scripts/blog/dom';
import { api } from './api';

type Type = 'photo' | 'video';
type Box = { x: number; y: number; w: number; h: number };

interface Options {
  id: () => string | null;
  /** Writes into the content folders reload pages; the editor holds them off while this is on. */
  busy: (on: boolean) => void;
  /** Files written; refs are how the entry names them (a video's second is its poster). */
  exported: (type: Type, refs: string[]) => Promise<void>;
}

// Output sizes by aspect; Free gets a long side of 2000.
const SIZES: Record<string, [number, number]> = { '1': [1000, 1000], '2': [2000, 1000], '0.5': [1000, 2000] };
const LONG = 2000;
// Safari's largest canvas; a bigger photo is decoded smaller, still well over any output size.
const MAX_PIXELS = 16_000_000;
const MIN_SIDE = 16;

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** A kebab-case name from a file name, less the entry's id if it already starts with it. */
export function nameFrom(file: string, id: string, fallback: string): string {
  const base = file
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const rest = base === id ? '' : base.startsWith(`${id}-`) ? base.slice(id.length + 1) : base;
  return rest || fallback;
}

/** The source with its front matter `video:` block set to these files, keeping its alt and caption.
    The schema requires alt, so a new block gets an empty one to fill in. */
export function withVideo(source: string, src: string, poster: string): string {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source);
  const fresh = (kept: string[]) => ['video:', `  src: ${src}`, `  poster: ${poster}`, ...(kept.length ? kept : ['  alt: ""'])];
  if (!fm) return `---\n${fresh([]).join('\n')}\n---\n\n${source}`;
  const lines = fm[1].split(/\r?\n/);
  const start = lines.findIndex((l) => /^video:\s*$/.test(l));
  let block: string[];
  if (start < 0) block = [...lines, ...fresh([])];
  else {
    let end = start + 1;
    while (end < lines.length && (/^\s/.test(lines[end]) || lines[end] === '')) end++;
    // alt and caption, with any lines folded under them.
    const kept: string[] = [];
    let keep = false;
    for (const l of lines.slice(start + 1, end)) {
      const key = /^(\s+)([A-Za-z_]+):/.exec(l);
      if (key && key[1].length === 2) keep = key[2] === 'alt' || key[2] === 'caption';
      if (keep) kept.push(l);
    }
    if (!kept.some((l) => /^ {2}alt:/.test(l))) kept.unshift('  alt: ""');
    block = [...lines.slice(0, start), ...fresh(kept), ...lines.slice(end)];
  }
  const body = block.join('\n');
  return source.slice(0, fm.index) + fm[0].replace(fm[1], () => body) + source.slice(fm.index + fm[0].length);
}

export function createMedia({ id, busy, exported }: Options) {
  const section = document.querySelector<HTMLElement>('.ed-media');
  if (!section || section.hidden) return;
  const input = req<HTMLInputElement>(section, '#media-file');
  const note = req<HTMLElement>(section, '#media-msg');
  const dialog = req<HTMLDialogElement>(document, '#media-dialog');
  const $ = <T extends Element>(s: string) => req<T>(dialog, s);
  const sourceLine = $<HTMLElement>('#media-source');
  const stage = $<HTMLElement>('#crop-stage');
  const frame = $<HTMLElement>('#crop-frame');
  const img = $<HTMLImageElement>('#crop-img');
  const video = $<HTMLVideoElement>('#crop-video');
  const box = $<HTMLElement>('#crop-box');
  const shade = $<HTMLElement>('#crop-shade');
  const transport = $<HTMLElement>('#crop-transport');
  const play = $<HTMLButtonElement>('#crop-play');
  const scrub = $<HTMLInputElement>('#crop-scrub');
  const time = $<HTMLElement>('#crop-time');
  const aspects = [...dialog.querySelectorAll<HTMLButtonElement>('[data-aspect]')];
  const scale = $<HTMLInputElement>('#crop-scale');
  const prefix = $<HTMLElement>('#crop-prefix');
  const name = $<HTMLInputElement>('#crop-name');
  const formatRow = $<HTMLElement>('#crop-format-row');
  const format = $<HTMLSelectElement>('#crop-format');
  const out = $<HTMLElement>('#crop-out');
  const msg = $<HTMLElement>('#crop-msg');
  const exportBtn = $<HTMLButtonElement>('#crop-export');
  const closeBtn = $<HTMLButtonElement>('#crop-close');

  let type: Type = 'photo';
  let file: File | null = null;
  let bitmap: ImageBitmap | null = null;
  let url = '';
  let owner = '';
  // Source size in the pixels the crop is given in: the video's, or the photo as decoded here.
  let src = { w: 1, h: 1 };
  let crop: Box = { x: 0, y: 0, w: 1, h: 1 };
  let aspect: number | null = 1;
  let k = 1; // display pixels per source pixel
  let working = false;

  const say = (el: HTMLElement, text: string, error = false) => {
    el.textContent = text;
    el.classList.toggle('is-error', error);
  };

  /** The largest box of ratio r inside the source. */
  const largest = (r: number) => (src.w / src.h > r ? { w: src.h * r, h: src.h } : { w: src.w, h: src.w / r });
  const ratio = () => aspect ?? crop.w / crop.h;

  /** A box of this width at ratio r, about a center, kept inside the source. */
  function sized(w: number, r: number, cx: number, cy: number): Box {
    const max = largest(r);
    w = clamp(w, Math.min(MIN_SIDE * Math.max(1, r), max.w), max.w);
    const h = w / r;
    return { w, h, x: clamp(cx - w / 2, 0, src.w - w), y: clamp(cy - h / 2, 0, src.h - h) };
  }

  function outSize(): [number, number] {
    if (aspect !== null) return SIZES[String(aspect)];
    return crop.w >= crop.h ? [LONG, even((LONG * crop.h) / crop.w)] : [even((LONG * crop.w) / crop.h), LONG];
  }
  const rounded = () => {
    const w = clamp(Math.round(crop.w), 1, src.w);
    const h = clamp(Math.round(crop.h), 1, src.h);
    return { x: clamp(Math.round(crop.x), 0, src.w - w), y: clamp(Math.round(crop.y), 0, src.h - h), w, h };
  };
  const baseName = () => `${owner}-${name.value}`;
  const files = () => (type === 'video' ? [`${baseName()}.mp4`, `${baseName()}-poster.jpg`] : [`${baseName()}.${format.value}`]);
  const nameOk = () => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name.value);

  function draw() {
    Object.assign(box.style, { left: `${crop.x * k}px`, top: `${crop.y * k}px`, width: `${crop.w * k}px`, height: `${crop.h * k}px` });
    // The shade's borders cover what the crop leaves out.
    shade.style.borderWidth = [crop.y, src.w - crop.x - crop.w, src.h - crop.y - crop.h, crop.x].map((v) => `${v * k}px`).join(' ');
    scale.value = String(crop.w / largest(crop.w / crop.h).w);
    const c = rounded();
    const [W, H] = outSize();
    const up = c.w < W || c.h < H ? ` · upscaled from ${c.w}×${c.h}` : '';
    say(out, `${W}×${H}${up} → ${nameOk() ? files().join(' and ') : 'a name in lowercase kebab-case'}`, !nameOk());
    exportBtn.disabled = working || !nameOk();
  }

  /** Fit the media into the stage, keeping the crop where it is in source pixels. */
  function fit() {
    const w = stage.clientWidth;
    const h = Math.max(160, window.innerHeight * 0.55);
    k = Math.min(w / src.w, h / src.h);
    frame.style.width = `${src.w * k}px`;
    frame.style.height = `${src.h * k}px`;
    draw();
  }
  new ResizeObserver(() => dialog.open && fit()).observe(stage);

  function setAspect(next: number | null) {
    const s = crop.w / largest(crop.w / crop.h).w;
    aspect = next;
    for (const b of aspects) b.setAttribute('aria-pressed', String((b.dataset.aspect === 'free' ? null : Number(b.dataset.aspect)) === next));
    if (next !== null) crop = sized(s * largest(next).w, next, crop.x + crop.w / 2, crop.y + crop.h / 2);
    draw();
  }
  for (const b of aspects) b.addEventListener('click', () => setAspect(b.dataset.aspect === 'free' ? null : Number(b.dataset.aspect)));

  /** Scale the box about its center; Free keeps its own ratio. */
  const scaleTo = (w: number) => {
    crop = sized(w, ratio(), crop.x + crop.w / 2, crop.y + crop.h / 2);
    draw();
  };
  scale.addEventListener('input', () => scaleTo(Number(scale.value) * largest(ratio()).w));
  frame.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      scaleTo(crop.w * Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false },
  );

  // Dragging: inside the box moves it; a corner resizes it from the opposite corner.
  const point = (e: PointerEvent) => {
    const r = frame.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / k, 0, src.w), y: clamp((e.clientY - r.top) / k, 0, src.h) };
  };
  box.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    box.focus();
    box.setPointerCapture(e.pointerId);
    const start = point(e);
    const from = { ...crop };
    const corner = (e.target as HTMLElement).dataset.corner;
    // +1 where the corner is on the right or bottom.
    const dx = corner?.includes('e') ? 1 : -1;
    const dy = corner?.includes('s') ? 1 : -1;
    const ax = dx > 0 ? from.x : from.x + from.w;
    const ay = dy > 0 ? from.y : from.y + from.h;
    const move = (ev: PointerEvent) => {
      const p = point(ev);
      if (!corner) {
        crop = { ...from, x: clamp(from.x + p.x - start.x, 0, src.w - from.w), y: clamp(from.y + p.y - start.y, 0, src.h - from.h) };
      } else {
        const roomW = dx > 0 ? src.w - ax : ax;
        const roomH = dy > 0 ? src.h - ay : ay;
        let w = Math.max(MIN_SIDE, (p.x - ax) * dx);
        let h = Math.max(MIN_SIDE, (p.y - ay) * dy);
        if (aspect !== null) {
          w = Math.min(Math.max(w, h * aspect), roomW, roomH * aspect);
          h = w / aspect;
        } else {
          w = Math.min(w, roomW);
          h = Math.min(h, roomH);
        }
        crop = { w, h, x: dx > 0 ? ax : ax - w, y: dy > 0 ? ay : ay - h };
      }
      draw();
    };
    const up = () => {
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', up);
    };
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
  });
  // Arrows move a screen pixel at a time, ten with Shift.
  box.addEventListener('keydown', (e) => {
    const step = (e.shiftKey ? 10 : 1) / k;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    crop = { ...crop, x: clamp(crop.x + d[0], 0, src.w - crop.w), y: clamp(crop.y + d[1], 0, src.h - crop.h) };
    draw();
  });

  // Video: the poster is the frame at the scrubber.
  const showTime = () => {
    scrub.value = String(video.currentTime);
    time.textContent = `${clock(video.currentTime)} / ${clock(video.duration || 0)}`;
  };
  play.addEventListener('click', () => (video.paused ? void video.play() : video.pause()));
  video.addEventListener('play', () => (play.textContent = 'Pause'));
  video.addEventListener('pause', () => (play.textContent = 'Play'));
  video.addEventListener('timeupdate', showTime);
  scrub.addEventListener('input', () => {
    video.pause();
    video.currentTime = Number(scrub.value);
    showTime();
  });

  name.addEventListener('input', draw);
  format.addEventListener('change', draw);

  function reset() {
    video.pause();
    video.removeAttribute('src');
    video.load();
    img.removeAttribute('src');
    if (url) URL.revokeObjectURL(url);
    url = '';
    bitmap?.close();
    bitmap = null;
    file = null;
  }
  dialog.addEventListener('close', reset);
  // An export in flight finishes into this entry; closing mid-way would hide its result.
  dialog.addEventListener('cancel', (e) => working && e.preventDefault());

  async function load(picked: File) {
    const entry = id();
    if (!entry) return say(note, 'Open a credit first.', true);
    reset();
    say(note, '');
    file = picked;
    owner = entry;
    type = picked.type.startsWith('video/') ? 'video' : 'photo';
    url = URL.createObjectURL(picked);
    try {
      if (type === 'photo') {
        bitmap = await createImageBitmap(picked);
        const q = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
        src = { w: Math.round(bitmap.width * q), h: Math.round(bitmap.height * q) };
        img.src = url;
        await img.decode();
      } else {
        video.src = url;
        await new Promise<void>((resolve, reject) => {
          video.addEventListener('loadedmetadata', () => resolve(), { once: true });
          video.addEventListener('error', () => reject(new Error('This browser cannot play that video')), { once: true });
        });
        src = { w: video.videoWidth, h: video.videoHeight };
        scrub.max = String(video.duration || 0);
        showTime();
      }
    } catch (e) {
      reset();
      return say(note, `Could not open ${picked.name}: ${(e as Error).message || 'unsupported file'}`, true);
    }
    img.hidden = type !== 'photo';
    video.hidden = transport.hidden = type !== 'video';
    formatRow.hidden = type !== 'photo';
    sourceLine.textContent = `${picked.name} · ${src.w}×${src.h}`;
    prefix.textContent = `${owner}-`;
    name.value = nameFrom(picked.name, owner, type);
    crop = { x: 0, y: 0, w: src.w, h: src.h };
    aspect = null;
    say(msg, '');
    dialog.showModal();
    setAspect(1);
    fit();
    box.focus();
  }
  input.addEventListener('change', () => {
    const picked = input.files?.[0];
    input.value = '';
    if (picked) void load(picked);
  });

  /** The photo as this page decoded it, upright, so its pixels are the ones the crop counts. */
  async function upload(): Promise<Blob> {
    if (type === 'video' || !bitmap) return file!;
    const canvas = document.createElement('canvas');
    canvas.width = src.w;
    canvas.height = src.h;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, src.w, src.h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('Could not read the photo back');
    return blob;
  }

  exportBtn.addEventListener('click', async () => {
    if (!file || working || !nameOk()) return;
    const c = rounded();
    const [W, H] = outSize();
    const q = new URLSearchParams({ id: owner, type, name: name.value, format: format.value });
    working = true;
    exportBtn.disabled = closeBtn.disabled = true;
    try {
      const check = await api<{ exist: string[]; claimedBy: string | null }>(`/media/check?${q}`);
      if (check.claimedBy) throw new Error(`${files()[0]} would belong to ${check.claimedBy}.md. Pick another name.`);
      if (check.exist.length && !confirm(`Replace ${check.exist.join(' and ')}?`)) return say(msg, '');
      say(msg, type === 'video' ? 'Encoding… a long video takes a while.' : 'Encoding…');
      q.set('crop', `${c.x},${c.y},${c.w},${c.h}`);
      q.set('size', `${W},${H}`);
      q.set('at', video.currentTime.toFixed(3));
      if (check.exist.length) q.set('replace', '1');
      busy(true);
      const body = await upload();
      const done = await api<{ paths: string[]; refs: string[] }>(`/media?${q}`, { method: 'POST', body });
      await exported(type, done.refs);
      say(note, `Wrote ${done.paths.join(' and ')}. Uncommitted: commit the credit to keep ${done.paths.length > 1 ? 'them' : 'it'}.`);
      working = false;
      dialog.close();
    } catch (e) {
      say(msg, (e as Error).message, true);
    } finally {
      busy(false);
      working = false;
      closeBtn.disabled = false;
      draw();
    }
  });
}
