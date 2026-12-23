# PadLab

PadLab is a Melodics-style finger-drumming trainer for pad controllers. Lessons scroll toward a hit line; you play them on your pads and get judged on timing.

It's built for the **Akai MPK Mini MK4** (8 pads) and **Roland SP-404 MKII** (16 pads), but any MIDI controller works — and so do your computer keyboard (`Z X C V / A S D F / Q W E R / 1 2 3 4`, bottom row = pads 1–4) and mouse/touch on the on-screen pads. Sound is a fully synthesized 16-voice drum kit (WebAudio, no samples), scheduled on the AudioContext clock with a lookahead scheduler, so timing doesn't wobble with the UI thread.

## Run it

Use Node 22.22.2 or a compatible newer runtime (see `engines` and `.nvmrc`). With nvm, run `nvm install && nvm use` before installing dependencies.

```
npm install
npm run dev        # http://localhost:8743
```

Use Chrome or Edge — Web MIDI is required for hardware controllers. Allow MIDI access when prompted.

## Lessons and courses

Lessons live in `src/lessons/data/*.json` — 50 original charts across levels 1–6, grouped into courses in `src/lessons/courses.json`: Foundations, Technique Workouts, Hip-Hop Lab, Four to the Floor, Breaks & Bass, and Global Grooves. Each chart is a set of `{t, pad, vel}` events plus **steps**: early steps give you one or two pads (the rest of the kit auto-plays as backing) at reduced tempo; the final **Perform** step is the whole kit at full speed, and it's what saves stars.

Three modes per step:

- **Listen** — the app plays it.
- **Practice** — playback waits at each note until you hit the right pad. Practice ends with an explicit completion card; it remembers the last lesson without inventing a timing score or awarding Perform credit.
- **Play** — scored: Perfect ±45 ms, Great ±90 ms, Good ±135 ms; 3 stars at 90%. Extra hits cost accuracy proportionally, capped at 20 points. Repeat hits on the same pad within 30 ms are treated as one hit, since velocity pads bounce and some controllers send duplicate note-ons.

A Perform run only saves stars, grows the streak, or clears the daily at 100% tempo or faster; slowed-down Perform runs show results but count as practice. Rewards require participation: an empty or all-miss run earns no XP, streak, daily credit, badges, or profile session count.

**Quick sessions** start three short rounds from the studio, beginning with First Taps for a new player and following your unfinished lesson steps afterward. Completed rounds persist in `padlab-session-v1`, so if you pause or close the app you can resume at the next unfinished round. A completed Play run with at least one landed note, or a completed Practice run, counts as a round; Listen, stopped runs, retries of an already-counted round, and focus drills never advance the session.

## Guides

Guides live in `src/guides/data/*.json` — hardware walkthroughs rather than playable charts, grouped into two more courses:

- **SP-404 MKII Workshop** — resampling a first beat, chopping and shaping samples, importing and laying out a kit, the pattern sequencer, Bus FX / printing effects, and building a live set.
- **MPK Mini MK4 Workshop** — pads and banks, note repeat and the arpeggiator, saved programs and knob assignments.

They open in a step-by-step viewer with button-combo keycaps, a pad diagram per step, "you'll know it worked when" checkpoints, and a practice metronome. Your position in each guide is remembered.

## Scoring, goals and results

- **Groove goals** — every Play run has three small goals sized to the current part: land 75% of its notes, hit 60% with Perfect or Great timing, and finish half its two-bar phrases without missing a charted note. Phrase checkpoints light separately: **Landed** means every note hit; **Locked** means every note was Perfect or Great. Goals are feedback for the run; they don't award XP or change stars.
- **Beat your best** — Perform at full tempo shows a target one percentage point above your best retained performance at the same lesson, tempo, note count and daily rules (at 100%, the target is to match it). If there's no comparable history, there's no invented target.
- **Results** — a five-bucket timing histogram (early / on / late), your average lean in ms, and one line on what to fix next: how far you are from the next star and how many notes that is, or which way you lean.
- **Focus practice** — after a scored Play run, results can offer the two-bar phrase that lost the most timing points. One click repeats that phrase four times at a slower tempo. Focus drills earn practice XP but never save stars, step checkmarks, tempo rungs, streak credit, daily clears or performance history, even at 100%.
- **Tempo ladder** — three stars at 100% unlocks replaying Perform at 105 / 110 / 115 / 120%. A rung is mastered with 3 stars at that tempo; faster runs pay more XP (120% is 1.4×) plus a rung bonus.

## Daily loop, XP and streaks

The home screen leads with **Continue** (the next unmastered lesson, auto-starts) and a **Daily groove** — one chart a day in your current level band, +60 XP. Once you've cleared a chart, the daily carries a rotating twist worth +90 XP: **Tempo +10%**, **Clean** (no misses), **Fade** (notes vanish before the line, play from memory), **Tight** (three stars or nothing), or a plain Standard day. The twist's rule decides whether the Perform run clears the daily; the bonus is paid once per day.

A scored Perform grows a streak, awards XP toward ranks (Rookie → Legend), and unlocks badges. Every 7 days of streak earns a **streak freeze** (max 2): miss a day and the next Perform spends a freeze to bridge the gap instead of resetting. The home screen shows the streak as *at risk* once yesterday's goal is the last one met, and as *frozen* when a freeze will save it. A **daily XP goal** (150 XP) fills a ring on the home screen and a bar on the results card. Practice steps still pay a little XP; only Perform counts for stars, streak and the daily bonus.

Choose **8 pads · MPK Mini** to limit the daily to eight pads. PadLab also applies this limit for a factory MPK or a learned layout using only pads 1–8. Once you clear the daily, its chart and rules stay on the card until local midnight. A run from an expired daily keeps its ordinary score without clearing the new challenge.

Full-tempo Perform runs record a local history of the last 60 performances. Results compare the latest run with the previous one at the same lesson, tempo, note count and daily rules, and the studio's **Your last groove** card replays the latest ordinary performance directly on Perform at its saved tempo.

## Jam studio

Open Jam from the studio to make your own four-bar beat on the 16-pad kit. Record gives a four-beat count-in, captures one pass, then loops it. Overdub joins at the next loop boundary and adds another four-bar take. You can mute individual recorded pad parts while the loop plays; your live pads stay audible. Stop cancels an unfinished take, keeping the previous loop; Undo restores the previous take or a cleared loop. Set 60–180 BPM while stopped; optional sixteenth-note snap applies only to new hits, and free timing and pad velocity are preserved when snap is off. The latest named sketch, tempo, snap setting and muted parts save locally in `padlab-jam-v1`. This records pad notes, not microphone audio, and Jam never changes lesson progress, XP, streaks, daily clears or quick sessions.

## Devices and input timing

- MPK Mini pads map from factory notes 36–43 (bank A) / 44–51 (bank B); SP-404 MKII pads from notes 36–51. Mapping is channel-aware: the MPK profile ignores everything on the keybed's factory channel (1), because the keybed's lower octaves reuse the Bank B note numbers and would otherwise score phantom pad hits.
- If your unit sends anything else, open the device panel and run **MIDI Learn** — tap your pads in order once and the mapping is saved. A learned mapping is authoritative and remembers the channel along with the note: anything outside it is ignored.
- An input-latency slider shifts both judging *and* miss detection, so raising it never turns a good hit into a miss.
- MIDI, keyboard and pointer hits keep their event timestamps through scoring. A bounded 250 ms callback backlog is allowed before final miss detection; the Perfect/Great/Good windows are unchanged. Scoring runs before synthesis and pad-flash DOM work.
- **Hardware acceptance & MIDI diagnostics** (in Device & settings) offers opt-in raw-message capture, delivery statistics, manual checklists and a JSON report export. Reports never auto-pass just because a controller appears. See `docs/HARDWARE_ACCEPTANCE.md`; physical controller checks are still required before release-candidate approval.

The performance view uses lane-coloured receptors and impact effects, a four-beat count-in and beat markers. **Focus view** hides the step strip, goals and on-screen pads to give the highway more room while input and the current run keep going. Reduced-motion preferences keep stationary hit feedback and remove decorative bursts, rings and popup movement.

During a lesson, **C** and **F** play pads 3 and 8. Press **K** to toggle the metronome, **H** to toggle Focus view, **M** to cycle playback modes and **Space** to start or stop. The bracket keys move between available steps.

PadLab saves progress on this device. It imports existing profile and lesson data from localStorage into IndexedDB so tabs can update rewards together. Settings, performance history and compatible copies of the profile and lessons remain in localStorage. If IndexedDB is blocked, use one tab for practice to avoid conflicting saves.

## Add a lesson

Two options. Write a JSON file into `src/lessons/data/` by hand, following the shape of the existing ones, or — easier for anything rhythmically dense — describe it as a step grid and let `scripts/lib/chart.mjs` generate it. In a grid, one string is one bar, its length sets the resolution (16 chars = sixteenths), and each character is a velocity: `X` accent, `x` normal, `o` medium, `s` soft, `g` ghost, `.` rest.

```js
grid: {
  1: 'x...x...x...x...',   // kick: four on the floor
  3: '....x.......x...',   // clap: backbeat
  6: '..o...o...o...o.',   // open hat: offbeats
}
```

See `scripts/gen-*.mjs` for the courses authored this way. To add a hardware walkthrough instead, drop a JSON file in `src/guides/data/` following `src/guides/types.ts` — steps take `body` lines, optional `keys` combos (`[["SHIFT","TAP TEMPO"]]`), `pads` to highlight, a `checkpoint`, and a `tip`. A guide's `course` must exist in `src/lessons/courses.json`; a course containing only guides is fine.

Either way, validate before committing:

```bash
npm run validate
```

The validator enforces pad mappings, event ranges, grid alignment, step sanity, per-pad spacing, and known course ids. It rejects charts with more than three notes on the same instant (unplayable with two hands) and warns when a chart is denser than its difficulty level claims.

## Desktop app (macOS)

The **Release (macOS)** workflow builds `PadLab.app` for both Mac architectures and publishes the DMGs to a GitHub release. Push a `v*` tag, or run it from the Actions tab and give it a tag name.

To build one locally — macOS only, since it needs `codesign` and `hdiutil`:

```bash
npm install --no-save electron@33.2.1
npm run package:mac            # arm64; pass x64 for Intel
```

The shell is `electron/main.cjs`. Two things there are load-bearing:

- It serves the app over a registered `padlab://` scheme, not `file://`. Chromium refuses to load ES modules from a `file://` origin, and the scheme makes the page a secure context, which Web MIDI requires.
- The packaging script never renames `Contents/MacOS/Electron`. Electron resolves its helper processes from that name; everything the user sees comes from `CFBundleName` and the icon.

Builds are **ad-hoc signed, not notarized** — there's no Apple Developer certificate — so macOS quarantines the download. Clear it with `xattr -dr com.apple.quarantine /Applications/PadLab.app`. `assets/PadLab.icns` is generated by `scripts/make-icns.py`, which draws the app's own pad palette; rerun it if the palette in `src/engine/kits.ts` changes.

## Tests and checks

```bash
npm test            # unit tests (Vitest)
npm run test:watch  # re-run on change
npm run validate    # lesson + guide validators and difficulty analysis
npm run lint
npm run check       # build, validate, test — what CI runs
```

Tests live in `tests/`, mirroring the source layout. They cover the scoring and timing engine, the transport, the player runtime, device profiles and MIDI handling, saved progress, the XP/streak/rank loop, next-lesson and daily-groove picks, the difficulty model, the chart authoring helper, both validators, the computer-keyboard pad map (`usePadKeyboard`), and one React smoke test that boots the studio, opens Device Setup, and enters a lesson. The practice-loop integration tests exercise results → focus drill → full performance → studio replay, including reward isolation and daily Fade restoration, plus three-round session completion, pause/reload/resume, and the studio's midnight refresh. The WebAudio synth and the rest of the presentation layer aren't covered.

Two things worth knowing when adding tests:

- The engine is driven by a **fake AudioContext clock and fake timers** (see `tests/engine/player.test.ts`), so a ten-second run executes in microseconds and is exactly reproducible. Never use real timers for engine tests.
- Both validators run against **negative fixtures** — each test breaks exactly one rule and asserts that rule fires. If you add a validation rule, add the fixture that proves it works.

A handful of tests deliberately pin behaviour that is questionable rather than correct, each with a comment saying so. Grep for `rather than endorsing it` in `tests/` to find them.

## Files

```text
src/App.tsx                  studio shell and navigation
src/lessons/data/*.json      50 lesson charts
src/lessons/courses.json     course groupings
src/guides/data/*.json       SP-404 MKII and MPK Mini MK4 walkthroughs
src/engine/                  player, transport, scoring, kits, jam engine
src/audio/                   drum synth and metronome
src/midi/                    device profiles, MIDI manager, acceptance capture
src/input/                   keyboard pads, input bus, timing
src/components/              highway, pad grid, lesson player, results, jam studio
src/lib/                     daily loop, ranks, ladder, session and curriculum logic
src/store/                   localStorage-backed profile, progress, history, jam
scripts/validate-*.mjs       lesson and guide validators
scripts/lib/chart.mjs        step-grid chart authoring helper
scripts/gen-*.mjs            generated course charts
scripts/qa/                  browser, device-UI and native-macOS QA drivers
electron/main.cjs            macOS desktop shell (padlab:// scheme)
docs/full-spec.md            the complete design specification
docs/HARDWARE_ACCEPTANCE.md  physical controller acceptance procedure
RELEASE_ACCEPTANCE.md        release checklist (hardware steps CI cannot do)
```

## Full specification

The complete design — modes, scoring windows, daily loop, streaks, tempo ladders and device mapping — is in [docs/full-spec.md](docs/full-spec.md).
