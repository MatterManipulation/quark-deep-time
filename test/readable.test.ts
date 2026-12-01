import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ThemePalette } from "@matter/sdk/window";
import { expect, test } from "vitest";
import { createAndromeda } from "../ui/andromeda-art.ts";
import { createGalaxy } from "../ui/galaxy-art.ts";
import { catppuccinLatte } from "./fixtures/palettes.ts";

const folder = join(import.meta.dirname, "..", "themes");
/** The colours Matter paints with; each theme defines them all. */
const KEYS = [
  "accent",
  "background",
  "dark_background",
  "darker_background",
  "lighter_background",
  "foreground",
  "bright_foreground",
  "red",
  "yellow",
  "green",
  "blue",
  "cyan",
  "magenta",
] as const;

/** A theme's `colors.toml`, as Matter reads it: its mode and its `#rrggbb` colours. */
function palette(name: string) {
  const text = readFileSync(join(folder, name, "colors.toml"), "utf8");
  const value = (key: string) => new RegExp(`^${key} = "([^"]*)"$`, "m").exec(text)?.[1];
  return { mode: value("mode"), colors: Object.fromEntries(KEYS.map((key) => [key, value(key)])) };
}

/** WCAG 2's contrast ratio between two `#rrggbb` colours, 1 to 21. */
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((at) => {
      const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const names = readdirSync(folder);

test.each(names)("%s defines every colour Matter paints with", (name) => {
  const { mode, colors } = palette(name);
  expect(["dark", "light"]).toContain(mode);
  for (const key of KEYS) expect(colors[key], key).toMatch(/^#[0-9a-f]{6}$/i);
});

test.each(names)("%s's text and accent read on its windows", (name) => {
  const { colors } = palette(name);
  const on = (key: (typeof KEYS)[number]) =>
    contrast(colors[key] as string, colors.background as string);
  // WCAG 2's body text, and its non-text and large-text level for the accent.
  expect(on("foreground")).toBeGreaterThanOrEqual(4.5);
  expect(on("accent")).toBeGreaterThanOrEqual(3);
});

/** A `#rrggbb` colour's channels, and back. */
const channels = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
const hexOf = (rgb: readonly number[]) =>
  `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;

/** The glass Matter starts with: half the window's colour over the art,
 * blurred over about a letter's box. */
const GLASS = { density: 0.5, saturation: 1.2 };
/** A letter's box, in art pixels: 16 CSS pixels. */
const LETTER = 4;

/** The least a theme's text contrasts with the glass over the art, over
 * every letter's box of the stage. */
function leastContrast(palette: ThemePalette, data: Uint8ClampedArray, width: number) {
  const height = data.length / 4 / width;
  const ground = channels(palette.darker_background);
  const pane = channels(palette.background);
  let least = 21;
  for (let top = 0; top + LETTER <= height; top += LETTER)
    for (let left = 0; left + LETTER <= width; left += LETTER) {
      const behind = [0, 0, 0];
      for (let y = top; y < top + LETTER; y++)
        for (let x = left; x < left + LETTER; x++) {
          const at = (y * width + x) * 4;
          // Where the art is clear, the stage's ground shows.
          for (let k = 0; k < 3; k++)
            behind[k] =
              (behind[k] as number) +
              ((data[at + 3] ? data[at + k] : ground[k]) as number) / LETTER ** 2;
        }
      const grey =
        0.213 * (behind[0] as number) +
        0.715 * (behind[1] as number) +
        0.072 * (behind[2] as number);
      const glass = behind.map((value, k) => {
        const strong = Math.min(255, Math.max(0, grey + GLASS.saturation * (value - grey)));
        return (pane[k] as number) * GLASS.density + strong * (1 - GLASS.density);
      });
      least = Math.min(least, contrast(palette.foreground, hexOf(glass)));
    }
  return least;
}

const themed = (name: string) => {
  const { mode, colors } = palette(name);
  return { mode, ...colors } as unknown as ThemePalette;
};
const PHONES = [
  [90, 195],
  [103, 229],
  [195, 90],
] as const;
/** The hours of the day looked at: the start, the approach, the pass, the
 * merger and what it leaves. */
const HOURS = [0, 2, 3.7, 4.5, 5.5, 7, 8.5, 9.8, 14, 23.9];

test.each([
  ["dust-lane", themed("dust-lane")],
  ["old-light", themed("old-light")],
  ["a light theme", catppuccinLatte],
] as const)(
  "words read over both pictures on a phone, through Matter's glass, in %s",
  (_, colors) => {
    const started = new Date(2026, 10, 24).getTime();
    for (const create of [createGalaxy, createAndromeda])
      for (const [width, height] of PHONES) {
        const art = create({
          palette: colors,
          width,
          height,
          started,
          titleRowEnd: width * 4,
          compact: true,
          tickMs: 125,
        });
        for (const hour of HOURS) {
          art.draw(Math.floor((started + hour * 3_600_000) / 125));
          const least = leastContrast(colors, art.pixels.data, width);
          expect(least, `${create.name} ${width} × ${height} at ${hour} h`).toBeGreaterThanOrEqual(
            4.5,
          );
        }
      }
  },
);
