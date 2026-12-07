---
# Demo of the read-aloud player. Unlisted; open it at /blog/read-aloud-demo. The recording is a
# synthetic voice (espeak-ng), standing in until Seth records a real one.
title: A post you can listen to
date: 2026-12-07
tags: [audio, test]
summary: A demo of the read-aloud player. Press play and the words follow the voice.
unlisted: true
audio: /audio/read-aloud-demo.mp3
---

Some posts will come with a recording of me reading them. When one does, a small player sits under the header. Press play and the text follows along: the word being spoken lifts, the words already read settle back, and the words still to come wait a little lighter.

The voice on this page is a speech synthesizer, not me. It stands in until a real recording exists.

## How it works

A script listens to the recording and writes down when each word starts and ends. The page then lines those times up with the words on screen. The two never match exactly, because people skip words and add a few, so the matching is forgiving.

- Click any word to jump the audio there.
- Change the speed with the button on the right.
- Drag the line to scrub through the post.

If your system asks for reduced motion, the page stops scrolling to follow the voice, and the highlight still keeps its place.
