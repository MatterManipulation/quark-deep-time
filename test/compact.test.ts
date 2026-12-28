// Where Matter's page is compact (a phone), its one row holds the window's
// head, which the corner's caption would meet: each art leaves its caption
// out there and draws everything else as it would.
import { expect, test } from "vitest";
import { PIXEL as ANDROMEDA_PIXEL, createAndromeda, SHADE } from "../ui/andromeda-art.ts";
import { collisionLabel } from "../ui/andromeda-model.ts";
import { createGalaxy, PIXEL as GALAXY_PIXEL } from "../ui/galaxy-art.ts";
import { galacticLabel } from "../ui/galaxy-model.ts";
import { captionLines } from "../ui/glyphs.ts";
import { tokyoNight } from "./fixtures/palettes.ts";

/** A 360 by 780 phone, in art pixels of `pixel` CSS pixels, its head the whole row. */
const phone = (pixel: number) => ({
  width: 360 / pixel,
  height: 780 / pixel,
  titleRowEnd: 360,
  tickMs: 125,
});
/** Four in the morning, when both stand at today. */
const STARTED = new Date(2026, 10, 21, 4).getTime();

type Art = { pixels: { data: Uint8ClampedArray }; draw(tick: number, whole?: boolean): unknown };

/** The pixels that differ between an art drawn compact and not, at its
 * first step, and whether each lies within the caption's lines (with the
 * few pixels round them its back takes). */
function compared(make: (compact: boolean) => Art, label: string, pixel: number, round = 5) {
  const { width, tickMs } = phone(pixel);
  const [plain, compact] = [make(false), make(true)];
  const tick = STARTED / tickMs;
  plain.draw(tick, true);
  compact.draw(tick, true);
  const lines = captionLines(label, width, width, pixel);
  const near = (x: number, y: number) =>
    lines.some(
      (line) =>
        x >= line.x - round &&
        x <= line.x + line.text.length * 6 + round &&
        y >= line.y - round &&
        y <= line.y + 5 + round,
    );
  const differ: { x: number; y: number }[] = [];
  for (let at = 0; at < plain.pixels.data.length; at += 4)
    if ([0, 1, 2, 3].some((k) => plain.pixels.data[at + k] !== compact.pixels.data[at + k]))
      differ.push({ x: (at / 4) % width, y: Math.floor(at / 4 / width) });
  return { differ: differ.length, outside: differ.filter(({ x, y }) => !near(x, y)) };
}

const scene = (compact: boolean, pixel: number) => ({
  palette: tokyoNight,
  ...phone(pixel),
  started: STARTED,
  compact,
});

test("Galactic year leaves its caption out where the page is compact", () => {
  const { differ, outside } = compared(
    (compact) => createGalaxy(scene(compact, GALAXY_PIXEL)),
    galacticLabel(0),
    GALAXY_PIXEL,
  );
  expect(differ).toBeGreaterThan(0);
  expect(outside).toEqual([]);
});

test("Andromeda leaves its caption out where the page is compact", () => {
  const { differ, outside } = compared(
    (compact) => createAndromeda(scene(compact, ANDROMEDA_PIXEL)),
    collisionLabel(0),
    ANDROMEDA_PIXEL,
    SHADE,
  );
  expect(differ).toBeGreaterThan(0);
  expect(outside).toEqual([]);
});
