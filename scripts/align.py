#!/usr/bin/env python3
"""Word timings for a read-aloud recording of a blog post.

    npm run align -- <post-id> <recording> [--model small.en]

Transcodes the recording to public/audio/<post-id>.mp3 (mono, 64 kbps) and transcribes it with
faster-whisper, writing each word's start and end in seconds to public/audio/<post-id>.words.json.
The post's own text is passed as the prompt so names and spellings come out as written. The
words don't need to match the post: the page lines them up with the rendered text at load
(src/scripts/blog/align.ts), so ad-libs and skipped words are fine.

Setup, once: `npm run setup:align` (ffmpeg, and faster-whisper in .venv). The first run
downloads the model (small.en is about 500 MB) from Hugging Face. Runs on the CPU; a ten-minute recording
takes a few minutes with small.en.

Then add `audio: /audio/<post-id>.mp3` to the post's front matter.
"""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENV = ROOT / ".venv"
SETUP = "run `npm run setup:align` once"
BLOG = ROOT / "src" / "content" / "blog"
OUT = ROOT / "public" / "audio"
PROMPT_CHARS = 800  # Whisper's prompt holds about 224 tokens; the opening of the post is enough.


def post_text(post_id: str) -> str:
    path = BLOG / f"{post_id}.md"
    if not path.exists():
        sys.exit(f"No post at {path.relative_to(ROOT)}")
    body = path.read_text().split("---", 2)[-1]
    body = re.sub(r"```[\s\S]*?```|<[^>]+>|!?\[([^\]]*)\]\([^)]*\)", lambda m: m.group(1) or " ", body)
    return re.sub(r"[#>*_`~|-]+|\s+", " ", body).strip()


def transcode(src: Path | bytes, post_id: str, kbps: int) -> Path:
    """Mono MP3 at public/audio/<post-id>.mp3. `src` is a path, or WAV bytes to pipe in."""
    OUT.mkdir(parents=True, exist_ok=True)
    mp3 = OUT / f"{post_id}.mp3"
    piped = isinstance(src, bytes)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", "pipe:0" if piped else str(src), "-ac", "1", "-b:a", f"{kbps}k", str(mp3)],
        input=src if piped else None,
        check=True,
    )
    return mp3


def write_words(post_id: str, source: str, duration: float, words: list) -> None:
    """public/audio/<post-id>.words.json, the format the page reads (src/lib/blog.ts, timings.ts)."""
    doc = {"version": 1, "source": source, "duration": round(duration, 3), "words": words}
    (OUT / f"{post_id}.words.json").write_text(json.dumps(doc, separators=(",", ":")) + "\n")


def main():
    # Callers just run python3; faster-whisper lives in .venv (scripts/setup-align.sh).
    venv_python = VENV / "bin" / "python"
    if venv_python.exists() and Path(sys.prefix).resolve() != VENV.resolve():
        os.execv(venv_python, [str(venv_python), __file__, *sys.argv[1:]])
    if not shutil.which("ffmpeg"):
        sys.exit(f"ffmpeg is missing: {SETUP}.")

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("post_id")
    parser.add_argument("recording", type=Path)
    parser.add_argument("--model", default="small.en", help="faster-whisper model name (tiny.en, base.en, small.en, medium.en, large-v3)")
    args = parser.parse_args()

    if not args.recording.exists():
        sys.exit(f"No recording at {args.recording}")
    prompt = post_text(args.post_id)[:PROMPT_CHARS]

    mp3 = transcode(args.recording, args.post_id, 64)

    try:
        import numpy
        from faster_whisper import WhisperModel
    except ImportError:
        sys.exit(f"faster-whisper is missing: {SETUP}.")

    # Decoded here rather than by faster-whisper, whose PyAV calls break on current PyAV releases.
    pcm = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", str(mp3), "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
        check=True,
        capture_output=True,
    ).stdout
    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        numpy.frombuffer(pcm, numpy.float32),
        language="en",
        word_timestamps=True,
        initial_prompt=prompt,
        vad_filter=True,
        # Without the previous text as context, one misheard phrase can't derail the rest.
        condition_on_previous_text=False,
    )
    words = []
    for segment in segments:
        for w in segment.words or []:
            token = w.word.strip()
            if token:
                words.append([token, round(w.start, 3), round(w.end, 3)])
        print(f"\r{segment.end:7.1f}s / {info.duration:.1f}s", end="", file=sys.stderr)
    print(file=sys.stderr)

    write_words(args.post_id, f"faster-whisper {args.model}", info.duration, words)
    print(f"{len(words)} words -> public/audio/{args.post_id}.mp3, .words.json")
    print(f"Add to the front matter of src/content/blog/{args.post_id}.md:\n  audio: /audio/{args.post_id}.mp3")


if __name__ == "__main__":
    main()
