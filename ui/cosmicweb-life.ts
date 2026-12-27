import { pixelArt } from "@matter/ui";

const { hash } = pixelArt;

/** A bright galaxy in the picture: where, how old its light is, 0 to 1, and which one. */
export interface Bright {
  x: number;
  y: number;
  old: number;
  which: number;
}
/** How many of them stir at most. */
export const STIRRING = 40;
/** How long a galaxy's heart takes from one flare to the next, in ticks, at least, and how
 * much longer some take. */
const [FLARES, LONGER] = [90, 170] as const;
/** A star explodes somewhere among them every so many ticks, and fades over so many. */
const [EXPLODES, FADES] = [400, 260] as const;
/** The pixels about a heart that a flare lights, and how much of it each gets. */
const REACH = [
  [0, 0, 1],
  [1, 0, 0.42],
  [-1, 0, 0.42],
  [0, 1, 0.42],
  [0, -1, 0.42],
  [2, 0, 0.16],
  [-2, 0, 0.16],
  [0, 2, 0.16],
  [0, -2, 0.16],
] as const;

/** How strongly a galaxy shines beyond its usual, 0 to 1, at a tick. */
function flare(which: number, place: number, tick: number): number {
  const takes = FLARES + Math.floor(hash(which, 5) * LONGER);
  const t = ((tick + Math.floor(hash(which, 9) * takes)) % takes) / takes;
  const heart = 0.5 * Math.max(0, Math.sin(t * Math.PI * 2)) ** 2;
  const age = tick % EXPLODES;
  const turn = Math.floor(tick / EXPLODES) % 65536;
  if (Math.floor(hash(turn, 3) * STIRRING) !== place || age > FADES) return heart;
  const star = Math.min(1, age / 10) * (1 - age / FADES) ** 1.6;
  return Math.max(heart, star);
}

/** What stirs between one picture and the next: the hearts of bright galaxies flare as gas
 * falls into them, sped up, and now and then a star explodes. `paint` gives a pixel its ink
 * with so much light added, and how old that light is. */
export function lifeOf(
  width: number,
  height: number,
  paint: (x: number, y: number, more: number, old: number) => void,
) {
  let bright: readonly Bright[] = [];
  let levels = new Uint8Array(0);
  const light = ({ x, y, old }: Bright, much: number) => {
    for (const [dx, dy, share] of REACH) {
      const [px, py] = [x + dx, y + dy];
      if (px >= 0 && py >= 0 && px < width && py < height) paint(px, py, much * share, old);
    }
  };
  return {
    /** Takes the galaxies of a new picture, and puts out what shone in the last. */
    renew(next: readonly Bright[]) {
      for (const [k, one] of bright.entries()) if ((levels[k] as number) > 0) light(one, 0);
      bright = next;
      levels = new Uint8Array(next.length);
    },
    /** Moves on to a tick, and says whether anything changed. */
    stir(tick: number): boolean {
      let changed = false;
      for (const [k, one] of bright.entries()) {
        const much = flare(one.which, k, tick);
        const level = Math.round(much * 24);
        if (level === levels[k]) continue;
        levels[k] = level;
        light(one, much);
        changed = true;
      }
      return changed;
    },
  };
}
