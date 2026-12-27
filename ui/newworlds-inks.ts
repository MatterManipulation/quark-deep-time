import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { quietLight } from "./quiet.ts";
import { smooth } from "./scene-noise.ts";

const { mix, rgb, threshold } = pixelArt;

/** How much of the light there is the picture takes in. */
const EXPOSED = 1.2;
/** How finely light and warmth are told apart. */
const [LEVELS, HUES] = [40, 48] as const;

function hueOf(color: string): [hue: number, chroma: number] {
  const [r, g, b] = rgb(color);
  const most = Math.max(r, g, b);
  const chroma = most - Math.min(r, g, b);
  if (chroma === 0) return [0, 0];
  const sixth =
    most === r ? (g - b) / chroma : most === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
  return [(sixth * 60 + 360) % 360, chroma];
}
/** The theme's colour nearest a hue, whatever it is named: the gold of some is their green. */
function nearest(palette: ThemePalette, hue: number, within: number): string | undefined {
  const { red, yellow, green, cyan, blue, magenta, accent } = palette;
  const off = (color: string) => {
    const [own, chroma] = hueOf(color);
    const apart = Math.abs(((own - hue + 540) % 360) - 180);
    return chroma < 30 || apart > within ? Number.POSITIVE_INFINITY : apart - chroma * 0.1;
  };
  const best = [red, yellow, green, cyan, blue, magenta, accent].reduce((a, b) =>
    off(b) < off(a) ? b : a,
  );
  return off(best) < Number.POSITIVE_INFINITY ? best : undefined;
}

/** How much light open space gives on a light theme's paper, where the darkest ink is for the
 * night sides of worlds. */
export const PAPER = 0.22;

/** How light becomes a theme's ink: by how much there is, and by how warm it is, from 0, the
 * deep cold, through ice and cream to gold, fire and, at 1, embers. */
export function inksOf(palette: ThemePalette, small: boolean) {
  const dark = palette.mode === "dark";
  const { background, darker_background: ground, blue, foreground } = palette;
  const pale = dark ? palette.bright_foreground : background;
  const red = nearest(palette, 10, 32) ?? palette.red;
  const orange = nearest(palette, 28, 16) ?? mix(red, palette.yellow, 0.5);
  const gold = nearest(palette, 42, 18) ?? mix(orange, pale, 0.6);
  const teal = nearest(palette, 188, 40) ?? palette.cyan;
  const deep = nearest(palette, 222, 34) ?? mix(teal, blue, 0.5);
  // A pale that is itself blue needs more gold to be a starlit cream.
  const isBlue = rgb(pale)[2] > rgb(pale)[0];
  const cream = mix(pale, gold, dark ? (isBlue ? 0.36 : 0.62) : 0.5);
  const path: [number, string][] = [
    [0, deep],
    [0.16, mix(deep, teal, 0.6)],
    [0.32, teal],
    [0.42, mix(teal, cream, 0.5)],
    [0.5, cream],
    [0.6, mix(cream, gold, 0.35)],
    [0.7, mix(gold, orange, 0.5)],
    [0.82, mix(orange, red, 0.45)],
    [0.93, red],
    [1, red],
  ];
  // A light theme without hues tells its parts apart by light alone.
  const plain = !dark && hueOf(teal)[1] < 30 && hueOf(orange)[1] < 30;
  const colorAt = (warmth: number) => {
    if (plain) return rgb(mix(foreground, background, 0.25));
    const next = Math.max(
      1,
      path.findIndex(([at]) => at >= warmth),
    );
    const [[from, a], [to, b]] = [path[next - 1], path[next]] as [
      [number, string],
      [number, string],
    ];
    return rgb(mix(b, a, (warmth - from) / (to - from)));
  };
  const low = dark
    ? rgb(ground)
    : rgb(mix(mix(foreground, deep, 0.4), background, small ? 0.3 : 0.44));
  const top = rgb(pale);
  const quiet = dark ? quietLight(palette, [[cream, 0.95]]) : 1;
  const table = new Uint32Array((LEVELS + 1) * (HUES + 1));
  for (let level = 0; level <= LEVELS; level++)
    for (let hue = 0; hue <= HUES; hue++) {
      const much = level / LEVELS;
      // Dim cream would be grey: what is dim leans on the cold, or on the fire.
      const at = hue / HUES;
      const off = at - 0.5;
      const lean = (1 - much) * 0.75 * off * Math.exp(-((off / 0.2) ** 2));
      // The brightest fire is nearly white.
      const pales = smooth(0.62, 1, much) * Math.max(0, at - 0.55) * 0.75;
      const color = colorAt(Math.min(1, Math.max(0, at + lean - pales)));
      const most = Math.max(...color);
      const calm = small ? 1 - 0.9 * (1 - quiet) : 1 - (1 - quiet) * (0.05 + 0.42 * much ** 2.4);
      const white = 0.55 * smooth(0.8, 1, much);
      const channel = (c: number) => {
        const own = color[c] as number;
        const under = low[c] as number;
        if (dark) {
          // A fire dies down red, and the cold goes deep.
          const purer =
            most * (own / most) ** (1 + (0.5 + 0.9 * smooth(0.55, 0.8, at)) * (1 - much));
          const shown = purer + ((top[c] as number) - purer) * white;
          return Math.round(under + (shown - under) * much ** 0.92 * calm);
        }
        const inked = own + ((top[c] as number) - own) * (0.3 + 0.62 * much ** 1.2);
        return Math.round(under + (inked - under) * Math.min(1, 1.15 * much ** 0.8));
      };
      table[level * (HUES + 1) + hue] =
        ((255 << 24) | (channel(2) << 16) | (channel(1) << 8) | channel(0)) >>> 0;
    }
  return (light: number, warm: number, x: number, y: number): number => {
    const much = 1 - Math.exp(-EXPOSED * light);
    const level = Math.min(LEVELS, (much * LEVELS + threshold(x, y)) | 0);
    const warmth = light > 1e-5 ? warm / light : 0;
    const hue = Math.min(HUES, Math.max(0, (warmth * HUES + threshold(y + 1, x + 2)) | 0));
    return table[level * (HUES + 1) + hue] as number;
  };
}
export type Ink = ReturnType<typeof inksOf>;
