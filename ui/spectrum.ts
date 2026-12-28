import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";

const { mix } = pixelArt;

/** One ramp of hues in a theme's colours, for a whole picture: at 0 violet, then blue,
 * cyan, cream, gold, orange and red at 1. Neighbours are always close, and cool meets
 * warm only through cream, so no dither goes muddy. */
export function spectrum(palette: ThemePalette): (tone: number) => string {
  const { foreground, yellow, red, blue, cyan, magenta } = palette;
  const dark = palette.mode === "dark";
  const cream = dark ? mix(foreground, yellow, 0.52) : mix(yellow, palette.background, 0.42);
  const path = [
    mix(blue, magenta, 0.45),
    blue,
    mix(blue, cyan, 0.4),
    cyan,
    mix(cyan, cream, 0.5),
    cream,
    mix(cream, yellow, 0.5),
    yellow,
    mix(yellow, red, 0.5),
    red,
    mix(red, magenta, 0.7),
  ];
  return (tone) => {
    const at = tone * (path.length - 1);
    const from = Math.min(path.length - 2, Math.floor(at));
    return mix(path[from + 1] as string, path[from] as string, at - from);
  };
}
