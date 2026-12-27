import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { quietShare } from "./quiet.ts";
import type { Scene } from "./SceneStage.tsx";

/** A scene as a small stage shows it, where a window's words lie over all of it: each
 * pixel only as strong as lets them read. */
export function quietScene(scene: Scene, palette: ThemePalette): Scene {
  const { width, height, data } = scene.pixels;
  const pixels = { width, height, data: new Uint8ClampedArray(data.length) };
  const painted = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  const shown = new Uint32Array(pixels.data.buffer);
  const seen = new Uint32Array(painted.length);
  const shareOf = quietShare(palette);
  const [paneR, paneG, paneB] = pixelArt.rgb(palette.background);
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
        const [r, g, b] = [
          data[byte] as number,
          data[byte + 1] as number,
          data[byte + 2] as number,
        ];
        const share = shareOf(r, g, b);
        shown[at] = ink;
        if (share === 1) continue;
        pixels.data[byte] = paneR + (r - paneR) * share;
        pixels.data[byte + 1] = paneG + (g - paneG) * share;
        pixels.data[byte + 2] = paneB + (b - paneB) * share;
      }
      return changed;
    },
  };
}
