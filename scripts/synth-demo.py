#!/usr/bin/env python3
"""Synthesize a demo recording with espeak-ng and write its word timings.

Stands in for a real recording plus `npm run align`, for environments that can't download a
speech model. espeak-ng reports where each word starts in the audio as it speaks, so the timings
are exact; word ends are found by trimming trailing silence before the next word.

    python3 scripts/synth-demo.py scripts/fixtures/read-aloud-demo.txt read-aloud-demo

Writes public/audio/<id>.mp3 and public/audio/<id>.words.json. Needs libespeak-ng and ffmpeg
(`apt-get install espeak-ng ffmpeg`).
"""

import ctypes
import ctypes.util
import json
import subprocess
import sys
import tempfile
import wave
from array import array
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RATE_WPM = 160
SILENCE = 300  # Peak amplitude (of 32767) below which a 10 ms frame counts as silent.


class Event(ctypes.Structure):
    _fields_ = [
        ("type", ctypes.c_int),
        ("unique_identifier", ctypes.c_uint),
        ("text_position", ctypes.c_int),
        ("length", ctypes.c_int),
        ("audio_position", ctypes.c_int),
        ("sample", ctypes.c_int),
        ("user_data", ctypes.c_void_p),
        ("id", ctypes.c_char * 8),
    ]


EVENT_WORD = 1
CALLBACK = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.POINTER(Event))


def synthesize(text: str):
    lib = ctypes.CDLL(ctypes.util.find_library("espeak-ng") or "libespeak-ng.so.1")
    # AUDIO_OUTPUT_SYNCHRONOUS = 2; espeakINITIALIZE_DONT_EXIT = 0x8000.
    rate = lib.espeak_Initialize(2, 0, None, 0x8000)
    if rate <= 0:
        sys.exit("espeak-ng failed to initialize")
    lib.espeak_SetVoiceByName(b"en-us")
    lib.espeak_SetParameter(1, RATE_WPM, 0)  # espeakRATE

    samples = array("h")
    words = []  # (char offset, char length, start sample)

    def on_audio(wav, count, events):
        i = 0
        while events[i].type != 0:
            e = events[i]
            if e.type == EVENT_WORD:
                words.append((e.text_position - 1, e.length, e.sample))
            i += 1
        if count > 0:
            samples.extend(wav[:count])
        return 0

    cb = CALLBACK(on_audio)
    lib.espeak_SetSynthCallback(cb)
    data = text.encode("utf-8")
    # POS_CHARACTER = 1; espeakCHARS_UTF8 = 1.
    lib.espeak_Synth(data, len(data) + 1, 0, 1, 0, 1, None, None)
    lib.espeak_Synchronize()
    return rate, samples, words


def trim_end(samples, start, stop, rate):
    """The last sample before `stop` that isn't silence, scanning back in 10 ms frames."""
    frame = rate // 100
    end = stop
    while end - frame > start and max(map(abs, samples[end - frame : end]), default=0) < SILENCE:
        end -= frame
    return end


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    text = Path(sys.argv[1]).read_text()
    post_id = sys.argv[2]
    rate, samples, raw = synthesize(text)
    raw.sort(key=lambda w: w[2])

    words = []
    for k, (pos, length, start) in enumerate(raw):
        stop = raw[k + 1][2] if k + 1 < len(raw) else len(samples)
        end = trim_end(samples, start, stop, rate)
        token = text[pos : pos + length]
        if token.strip():
            words.append([token, round(start / rate, 3), round(end / rate, 3)])

    out = ROOT / "public" / "audio"
    out.mkdir(parents=True, exist_ok=True)
    wav = Path(tempfile.mkdtemp()) / f"{post_id}.wav"
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(samples.tobytes())
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-b:a", "48k", str(out / f"{post_id}.mp3")],
        check=True,
    )
    wav.unlink()
    duration = round(len(samples) / rate, 3)
    doc = {"version": 1, "source": "espeak-ng", "duration": duration, "words": words}
    (out / f"{post_id}.words.json").write_text(json.dumps(doc, separators=(",", ":")) + "\n")
    print(f"{len(words)} words, {duration}s -> public/audio/{post_id}.mp3, .words.json")


if __name__ == "__main__":
    main()
