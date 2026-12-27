# Deep time

A quark for Matter with no backend: nine animated backgrounds, drawn by `ui/`, and three themes in `themes/`. `quark.json` names them and holds their guides; the README says what each picture is based on.

## Working here

- With npm 12 or later (Matter's own is in `<Matter home>/kit/<sha>/bin`) and the installed Matter's `bin` on PATH (`~/.matter/bin` by default): `npm install`, then `npm run validate` (type check, tests, Biome). `npm test` alone while iterating. `matter-quark link` after an npm install or a Matter update.
- The kit is under `node_modules/@matter/<package>/.kit/`: a path the contract names in `src/sdk/` or `src/testing/` is there (the test API is `@matter/testing/.kit/api.ts`).
- Run it in a throwaway Matter, never the person's: `home=$(matter-quark home)`, start Matter on it (macOS: `MATTER_HOME="$home" /Applications/Matter.app/Contents/MacOS/Matter`; Linux: `MATTER_HOME="$home" /usr/bin/matter`; the `matter` in a home's `bin` opens that home's Matter whatever `MATTER_HOME` says, so on this PATH it is the person's), then `MATTER_HOME="$home" "$home/bin/matter-quark" dev` installs each change. `"$home/bin/matter" mcp` connects you to that Matter: choose a background in Settings → Appearance, and `matter_screenshot` shows you it. Quit that Matter and remove the home when done.
- Tests are plain Vitest over the models and painters in `ui/`; `test/fixtures/palettes.ts` holds two of Matter's themes as the backgrounds receive them.
- Where Matter's page is compact (`compact`, `BackgroundProps`), its one row holds the window's head: each art leaves its caption out (`test/compact.test.ts`).
- Andromeda, in `ui/andromeda-*.ts`: `model` is the story by the computer's clock (`PACE` says which hour shows which year, with the pass at five in the afternoon); `tide` works out where the stars go, `shells` where Triangulum's go once it has come apart, and `stream` the last dwarf's; `view` is the camera; `disc` and `sky` paint what lies still, once; `frame` puts a moment together with the painters in `paint` (the disc whole, our own band, ink), `torn` (the dust and clumps of the torn discs), `glow` (loose stars as light) and `late` (the new galaxy's dust); `light` turns light into a theme's inks; `art` works the next picture out over 16 s and brings it up a scatter of pixels at a time, so that is never seen; all that is seen to move is `life`, laid over it each tick: glints, embers, stars on their way and novae, placed by the light the finished picture has.
- `ui/stage.ts` says how a picture lies on a small stage (a side under 600 CSS pixels), by the stage's shape alone: its middle, its scale and, upright, Andromeda's quarter turn. `test/phone.test.ts` holds it, and `test/readable.test.ts` the words over both pictures there. `test/handover.test.ts` holds that Triangulum and the last stream are as bright on every stage, and that Triangulum turns into its shells with no gap.
- Matter may open at any hour, and in the evening Andromeda's stars have hours of the story to be followed through first. They go in shares (`SHARES` in `ui/andromeda-frame.ts`): the first sky is made with one, a few milliseconds at a time without a wait between them (`ui/soon.ts`), the next with all. `test/opens.test.ts` holds that it is up within seconds.
- `ui/galaxy-life.ts` is Galactic year's glimmer, its starfield's too. What it shows follows from the tick alone, so a picture that has run for hours is the one painted fresh. `test/life.test.ts` holds that both pictures have something alive all over them at every hour, that nothing switches or pulses, and that a jump of the clock leaves nothing of the old sky.
- The other seven are scenes. Each is a `MakeScene` (`ui/SceneStage.tsx`): given a theme, a size and the hour, it paints one picture into `pixels` and says when it changed. `prepare` does a little of a slow first picture at a time (`ui/steps.ts`). `SceneStage` shows it, and on a small stage through `ui/quiet-scene.ts`, which holds each pixel to what words read over.
- After any jump of the clock the next picture is whole and right for its hour. Everything that evolves follows the hour; the tick only fills in the small life between. Ticks are 8 a second and beyond 32 bits: no `tick | 0`.
- The great moments fall around 17:00, when most people are at their desks. Each scene's hours are told unevenly for that, in `cosmicweb-day.ts`, `quasar-story.ts`, `nursery-form.ts`, `supernova-day.ts`, `moonbirth-story.ts` and `island-story.ts`. They are for whoever looks up, so nothing announces them; the README's Worth looking up for and the guide in `quark.json` give their times. The clock tells whole minutes: where a story runs faster than the clock, a minute must stay well under the scene's `LEAP`, or it repaints all of itself every minute.
- Something always stirs, unevenly and softly: a glint, a slow drift, now and then a small event. A background that holds still looks like a photograph; one that beats in step pulls people from their work.
- Each scene is `ui/<name>-art.ts` with the files that share its name: `cosmicweb`, `quasar`, `nursery`, `newworlds`, `supernova`, `moonbirth`, `island`. They share `scene-noise.ts`, `spectrum.ts` (a ramp of hues that never goes muddy), `fire-hues.ts` and `quiet.ts` (how much light a part keeps on a small stage). `test/scenes.test.ts` holds that each fills a phone all day and that words read over it.

## How we work

The standards are `node_modules/@matter/sdk/.kit/docs/building-quarks.md`; the contract is `quark-contract.md` beside it, and `matter_quark_guide` is the guide Matter's agent reads. Read the standards before changing code, tests, UI or text, and their Reviewing section before reviewing.

- People install the commit Matter's marketplace pins, never `main` itself. Work on a branch.
- A change in behaviour gets another agent's review before it merges. Fix what a person or an agent would plausibly hit, or what crosses a security boundary; the rest is one line in your report.
- Before "done", look at every surface you touched in a dev Matter, in every state, dark and light, narrow and wide. What a tool call leaves in a conversation is a surface: have an agent use the tools and read its whole reply.
- Agents and people do the same things. Every act on the work has its tool, one act per tool, and a tool's answer names what acts on it next. No tool for what only arranges the person's view. Only approvals stay the person's.
- Less machinery: the smallest change that makes the product true, also against a reviewer's fuller proposal. A rare edge gets a sentence, not code.
- A rebuild keeps what it had. Set the old tools and behaviours beside the new before calling it done, and say which would go.
- Versioned stored shapes. A shape that changes raises its version and brings each older one to it after a copy; a file from a newer version, or without one, is refused unchanged with a coded failure (the contract's A stored shape that changes, and A database of its own).
- No slop. Plain words, one idea per sentence, nothing said twice. An action is a plain verb and its object ("Generate name").
- The README is for someone choosing and using the quark; `AGENTS.md`, `DESIGN.md` and `docs/` are for building it. Tool descriptions, guidance and the skill change in the same commit as the behaviour.
- Never touch the person's own Matter, its home or any quark's data there. Stop only processes you started, by PID. Never print a secret.
- Say "done" or "confirmed" only for what you ran or traced, and say what you didn't run.

### Publishing

Matter's own marketplace (`MatterManipulation/quarks`) pins this repository to one commit. `README.md` and `screenshots/` (at most 8) make its page. To publish: raise the version, merge to `main`, then move the pin there (its README, Moving a pin). Matter offers people the update once the pin moves.
