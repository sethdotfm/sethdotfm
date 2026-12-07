#!/bin/sh
# One-time setup for `npm run align` and the editor's Attach: ffmpeg on the PATH and
# faster-whisper in .venv, which scripts/align.py switches to on its own.
set -eu
cd "$(dirname "$0")/.."

if ! command -v ffmpeg >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    brew install ffmpeg
  else
    echo "ffmpeg is missing: install it with your package manager, then run this again." >&2
    exit 1
  fi
fi

# onnxruntime, which faster-whisper needs, publishes wheels a release or two behind Python, so take
# the newest Python it supports rather than whatever python3 is.
for v in 3.14 3.13 3.12 3.11 3.10; do
  if command -v "python$v" >/dev/null 2>&1; then py="python$v"; break; fi
done
if [ -z "${py:-}" ]; then
  echo "Need Python 3.10 to 3.14 for faster-whisper (brew install python@3.14)." >&2
  exit 1
fi

[ -x .venv/bin/python ] || "$py" -m venv .venv
.venv/bin/python -m pip install --quiet --upgrade pip faster-whisper
echo "Ready: ffmpeg and faster-whisper $(.venv/bin/python -c 'import faster_whisper; print(faster_whisper.__version__)') with $py in .venv."
