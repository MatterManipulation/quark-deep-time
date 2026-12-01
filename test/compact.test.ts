// Where Matter's page is compact (a phone), its one row holds the window's
// head, which the corner's caption would meet: each art leaves its caption
// out there and draws everything else as it would.
import { expect, test } from "vitest";
import { createAndromeda } from "../ui/andromeda-art.ts";
import { collisionLabel } from "../ui/andromeda-model.ts";
import { createGalaxy } from "../ui/galaxy-art.ts";
import { galacticLabel } from "../ui/galaxy-model.ts";
import { captionLines } from "../ui/glyphs.ts";
import { tokyoNight } from "./fixtures/palettes.ts";

/** A 360 by 780 phone, in art pixels, its head the whole row. */
const PHONE = { width: 90, height: 195, titleRowEnd: 360, tickMs: 125 };
const STARTED = new Date(2026, 10, 21, 9).getTime();

type Art = { pixels: { data: Uint8ClampedArray }; draw(tick: number): unknown };

/** The pixels that differ between an art drawn compact and not, at its
 * first step, and whether each lies within the caption's lines (with the
 * few pixels round them its back takes). */
function compared(make: (compact: boolean) => Art, label: string) {
  const [plain, compact] = [make(false), make(true)];
  const tick = STARTED / PHONE.tickMs;
  plain.draw(tick);
  compact.draw(tick);
  const lines = captionLines(label, PHONE.width, PHONE.width);
  const near = (x: number, y: number) =>
    lines.some(
      (line) =>
        x >= line.x - 5 &&
        x <= line.x + line.text.length * 6 + 5 &&
        y >= line.y - 5 &&
        y <= line.y + 10,
    );
  const differ: { x: number; y: number }[] = [];
  for (let at = 0; at < plain.pixels.data.length; at += 4)
    if ([0, 1, 2, 3].some((k) => plain.pixels.data[at + k] !== compact.pixels.data[at + k]))
      differ.push({ x: (at / 4) % PHONE.width, y: Math.floor(at / 4 / PHONE.width) });
  return { differ: differ.length, outside: differ.filter(({ x, y }) => !near(x, y)) };
}

const scene = (compact: boolean) => ({
  palette: tokyoNight,
  ...PHONE,
  started: STARTED,
  compact,
});

test("Galactic year leaves its caption out where the page is compact", () => {
  const { differ, outside } = compared((compact) => createGalaxy(scene(compact)), galacticLabel(0));
  expect(differ).toBeGreaterThan(0);
  expect(outside).toEqual([]);
});

test("Andromeda leaves its caption out where the page is compact", () => {
  const { differ, outside } = compared(
    (compact) => createAndromeda(scene(compact)),
    collisionLabel(0),
  );
  expect(differ).toBeGreaterThan(0);
  expect(outside).toEqual([]);
});
