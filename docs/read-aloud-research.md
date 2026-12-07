# Read-aloud player: research notes

December 2026. What the MVP on `claude/blog-audio-player-mvp` is built on, and why.

## 1. Word timings from a recording

The job is forced alignment: given audio and (roughly) its text, find when each word starts and ends. The options:

| Tool | How | Runs | Notes |
|---|---|---|---|
| **faster-whisper** (`word_timestamps=True`) | Whisper transcribes the audio; word times come from cross-attention plus DTW | Local CPU, `pip install faster-whisper` | Simplest install (CTranslate2, no PyTorch). Word boundaries are usually within about 0.1 s ([CrisperWhisper](https://arxiv.org/pdf/2408.16589) and [arXiv 2610.17782](https://arxiv.org/pdf/2610.17782) report around 100 ms on TIMIT). That's plenty for highlighting a word. |
| **stable-ts** | Whisper with timestamp stabilising, plus an `align()` mode that aligns *given* text to audio | Local, PyTorch | Good upgrade path if Whisper's own boundaries drift: `align()` takes the post text directly. |
| **whisper.cpp** (`-ml 1 -owts` / `--output-json-full`) | Same Whisper timing approach in C++ | Local, no Python; fast on Apple Silicon | Good fit if Seth would rather not have Python. Output needs a small converter to our JSON. |
| **WhisperX** | Whisper transcript, then wav2vec2 phoneme forced alignment | Local, PyTorch, a GPU helps | Tighter boundaries than Whisper alone ([WhisperX paper](https://arxiv.org/abs/2303.00747)), but a heavier install. |
| **Montreal Forced Aligner** | Kaldi GMM-HMM aligning a given transcript | Local, conda | Most accurate boundaries in the literature (about 19 ms in the same benchmark), but it needs an exact transcript, a pronunciation dictionary and a conda setup. Overkill for highlighting. |
| **aeneas** | TTS the text, then DTW against the recording | Local, Python 2-era C extensions | Sentence or fragment level by design, unmaintained. Not a fit for word-level work. |
| **Hosted APIs** (OpenAI `whisper-1` with `timestamp_granularities=["word"]`, Deepgram, AssemblyAI, ElevenLabs Scribe) | Upload audio, get JSON with word times | Cloud, paid per minute (cents) | No setup, but each recording goes to a third party and costs a little each run. Not needed at this volume. |

**Pick: faster-whisper, local, at authoring time** (`npm run align -- <post-id> <recording>`). It is the lightest install that gives word-level times. The post text goes in as the prompt so names come out spelled right. If boundaries ever look sloppy, switch the script to stable-ts `align()` or WhisperX without touching the page, because the JSON format stays the same.

### Recording ≠ text

Seth will ad-lib, skip words and restart sentences, and the transcriber will mishear some words. So the timings are **not** assumed to match the post. At load time the page lines the transcribed words up with the words actually rendered, using a global sequence alignment (Needleman-Wunsch: match +2, near match +1, mismatch −1, gap −1). It runs in a band around the diagonal, so it stays O(n·band). A mismatched pair still carries its time. A page word with no partner is never highlighted, and a recording word with no partner is dropped. It runs in 62 ms for a 3,000-word post with a skipped 300-word block (Node, no JIT warm-up).

Aligning in the browser against the rendered DOM, rather than at build time against the Markdown, means there is no second tokeniser that could drift from what is on screen. That covers footnotes, raw HTML, smart quotes and the per-post id scoping.

## 2. Highlighting without breaking the post DOM

- **CSS Custom Highlight API** (`CSS.highlights`, `new Highlight(range)`, `::highlight(name)`): style arbitrary Ranges over text nodes with no DOM changes. Supported in Chrome/Edge 105+, Safari 17.2+ and Firefox 140+ (June 2025), so [MDN lists it as Baseline 2025](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API). `::highlight()` accepts only `color`, `background-color`, `text-decoration`, `text-shadow` and similar. No transforms, no weight, no transitions.
- **Wrapping words in `<span>`s at build time** (a hast plugin): every style is possible, including a real lift or a weight change. But it multiplies the DOM by the word count, interacts with the id-scoping plugin, search quotes and raw HTML, and costs every post, not just the ones with audio.

**Pick: the Highlight API.** Two ranges cover the whole effect: one from the first word to the word before the spoken one (*read*), and one for the spoken word (*now*). Everything else takes the dimmed base colour (*ahead*). Each word change swaps two ranges, which is constant work at any post length. Browsers without the API still get a working player, just no highlight. The cost is that the lift is a change of tone, not movement. That suits the flat, quiet design anyway.

## 3. Where files live and how a post opts in

- **Front matter:** `audio: /audio/<id>.mp3`, a path under `public/` or a full URL.
- **Timings:** always `public/audio/<id>.words.json`, fetched on first play, so `/blog` doesn't inline every post's timings. The build fails if a post names audio but the JSON (or a local audio file) is missing.
- **Audio:** `public/audio/` by default, transcoded to mono 64 kbps MP3, about 0.5 MB a minute. A 10-minute reading is about 5 MB in git, which GitHub Pages handles fine (repo soft limit 1 GB, file limit 100 MB). If recordings pile up, move them to object storage (R2, S3, Bunny) and put the full URL in `audio:`. Nothing else changes.

## Format

```json
{ "version": 1, "source": "faster-whisper small.en", "duration": 59.09,
  "words": [["Some", 1.98, 2.257], ["posts", 2.257, 2.72]] }
```
