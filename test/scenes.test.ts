// Each scene is a whole stage painted as one picture that follows the clock.
import { expect, test } from "vitest";
import { createCosmicWeb } from "../ui/cosmicweb-art.ts";
import { createIsland } from "../ui/island-art.ts";
import { createMoonbirth } from "../ui/moonbirth-art.ts";
import { createNewWorlds } from "../ui/newworlds-art.ts";
import { createStarNursery } from "../ui/nursery-art.ts";
import { createQuasar } from "../ui/quasar-art.ts";
import { quietScene } from "../ui/quiet-scene.ts";
import { SMALL_PIXEL } from "../ui/small-stage.ts";
import { createSupernova } from "../ui/supernova-art.ts";
import { leastContrast } from "./fixtures/glass.ts";
import { catppuccinLatte, tokyoNight } from "./fixtures/palettes.ts";

const SCENES = [
  ["Cosmic web", createCosmicWeb],
  ["Quasar", createQuasar],
  ["Star nursery", createStarNursery],
  ["New worlds", createNewWorlds],
  ["Supernova", createSupernova],
  ["Birth of the Moon", createMoonbirth],
  ["Island", createIsland],
] as const;
/** Phones upright and on their side, in CSS pixels. */
const PHONES = [
  [360, 780],
  [780, 360],
] as const;
const TICKS = 8 * 3600;
const hourAt = (tick: number) => (tick / TICKS) % 24;

test.each(
  SCENES.flatMap(([title, make]) =>
    ([tokyoNight, catppuccinLatte] as const).map(
      (palette) => [title, palette.mode, make, palette] as const,
    ),
  ),
)(
  "%s fills a phone all day, and words read over it through Matter's glass (%s)",
  (_, __, make, palette) => {
    for (const [wide, high] of PHONES) {
      const [width, height] = [Math.ceil(wide / SMALL_PIXEL), Math.ceil(high / SMALL_PIXEL)];
      const scene = quietScene(make(palette, width, height, true, hourAt), palette);
      while (scene.prepare?.(0));
      for (let hour = 0; hour < 24; hour += 2) {
        scene.draw(hour * TICKS, true);
        const { data } = scene.pixels;
        expect(data).toHaveLength(width * height * 4);
        expect(data.every((value, at) => at % 4 !== 3 || value === 255)).toBe(true);
        const least = leastContrast(palette, data, width, SMALL_PIXEL);
        expect(least, `${wide} × ${high} at ${hour} h`).toBeGreaterThanOrEqual(4.5);
      }
    }
  },
);
