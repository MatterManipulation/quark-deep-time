# Deep time

Nine animated backgrounds (`ui/`) and three themes (`themes/`), with no backend. Code, types, Biome, and tests are the reference.

- **No agent-facing prose docs:** do not create or expand `AGENTS.md`, `DESIGN.md`, or internal `docs/` maps or checklists without checking with Alex first.

## Working here

- With npm 12+ and `~/.matter/bin` on `PATH`: `npm install`, `npm run validate` (`npm test` while iterating; `matter-quark link` after installs or Matter updates). Kit docs live under `node_modules/@matter/sdk/.kit/docs/` (`quark-contract.md`, `building-quarks.md`).
- **Throwaway Matter only:** `home=$(matter-quark home)`, start Matter on it (macOS: `MATTER_HOME="$home" /Applications/Matter.app/Contents/MacOS/Matter`; Linux: `MATTER_HOME="$home" /usr/bin/matter` — a home's `bin/matter` ignores `MATTER_HOME`), then `MATTER_HOME="$home" "$home/bin/matter-quark" dev` and `"$home/bin/matter" mcp`. Never touch `~/.matter` or the person's Matter; stop only processes you started, by PID; never print secrets.
- **Tests:** plain Vitest over `ui/` (`test/fixtures/palettes.ts`, `test/compact.test.ts`, `test/phone.test.ts`, `test/readable.test.ts`, `test/scenes.test.ts`).

## Non-obvious traps

- Ticks run at 8/s and exceed 32 bits: never use `tick | 0`.
- Everything that evolves follows the clock hour so clock jumps paint fresh; ticks only drive ambient motion.
- Great moments fall around 17:00; where a story runs faster than real time, one minute must stay well below the scene's `LEAP` or it repaints whole every minute.
- Compact pages omit captions (`test/compact.test.ts`).

## Git and publishing

- Work on a branch; commit locally, push only when asked.
- `MatterManipulation/quarks` pins a commit: raise `version`, merge to `main`, then move the pin.
