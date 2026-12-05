# PadLab

A Melodics-style finger-drumming trainer for pad controllers. Lessons
scroll toward a hit line; you play them on your pads and get judged on
timing.

Built for the **Akai MPK Mini MK4** (8 pads) and **Roland SP-404 MKII**
(16 pads), but any MIDI controller works — and so do your computer keyboard
(`Z X C V / A S D F / Q W E R / 1 2 3 4`, bottom row = pads 1-4) and
mouse/touch on the on-screen pads.

## Run it

Use Node 22.22.2 or a compatible newer runtime (see `engines` and
`.nvmrc`). With nvm, run `nvm install && nvm use` before installing
dependencies.

```
npm install
npm run dev        # http://localhost:8743
```

Use Chrome or Edge — Web MIDI is required for hardware controllers. Allow
MIDI access when prompted.

## Where things live

- **Lessons** — `src/lessons/data/*.json`: 50 original charts across levels
  1-6, grouped into courses in `src/lessons/courses.json`.
- **Guides** — `src/guides/data/*.json`: hardware walkthroughs for the
  SP-404 MKII and MPK Mini MK4.

## Full specification

The complete design — modes, scoring windows, daily loop, streaks, tempo
ladders and device mapping — is in [docs/full-spec.md](docs/full-spec.md).
