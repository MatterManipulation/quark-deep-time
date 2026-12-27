import type { ThemePalette } from "@matter/sdk/window";
import { quietPixel } from "./quiet.ts";
import type { Scene } from "./SceneStage.tsx";

/** A scene as a small stage shows it, where a window's words lie over all of it: each
 * pixel only as strong as lets them read. */
export function quietScene(scene: Scene, palette: ThemePalette): Scene {
  const { width, height, data } = scene.pixels;
  const pixels = { width, height, data: new Uint8ClampedArray(data.length) };
  const painted = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  const seen = new Uint32Array(painted.length);
  const quiet = quietPixel(palette);
  return {
    ...scene,
    pixels,
    draw(tick, still) {
      const changed = scene.draw(tick, still);
      for (let at = 0; at < painted.length; at++) {
        const ink = painted[at] as number;
        if (ink === seen[at]) continue;
        seen[at] = ink;
        const byte = at * 4;
        const shown = quiet(
          data[byte] as number,
          data[byte + 1] as number,
          data[byte + 2] as number,
        );
        pixels.data.set(shown, byte);
        pixels.data[byte + 3] = data[byte + 3] as number;
      }
      return changed;
    },
  };
}
