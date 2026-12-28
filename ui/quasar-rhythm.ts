import { pixelArt } from "@matter/ui";
import { noise, smooth } from "./scene-noise.ts";

const { hash } = pixelArt;

/** Whether it is the turn of `one` of those that are laid anew by turns, once in `of` paints.
 * It is everyone's when a picture has just been put in another's place. */
export type IsTurn = (one: number, of: number) => boolean;

/** One swell of a light: from which tick, for how long, and how strong, 0 to 1. */
export interface Swell {
  from: number;
  long: number;
  strong: number;
  /** Which it is of all of its light's, for what else is chosen by chance. */
  turn: number;
}
/** How a light keeps time: once in `each` ticks at most, as often as `often`, 0 to 1, for
 * between `least` and `most` ticks. */
export interface Rhythm {
  each: number;
  often: number;
  least: number;
  most: number;
}

/** A light's swell at a tick, or its next in the same turn, if it has one. The tick alone
 * tells, so a light is where it should be after any jump of the clock. Each `one` starts in
 * its own time and swells to its own strength: many a little, and a few much. */
export function swellAt(tick: number, one: number, rhythm: Rhythm): Swell | undefined {
  const { each, often, least, most } = rhythm;
  const shifted = tick + Math.floor(hash(one, 311) * each);
  const turn = Math.floor(shifted / each);
  const chance = (which: number) => hash(turn & 0xfffff, one * 8 + which);
  if (chance(0) > often) return;
  const long = least + (most - least) * chance(1);
  return {
    from: tick - (shifted - turn * each) + chance(2) * (each - long),
    long,
    strong: 0.16 + 0.84 * chance(3) ** 2.4,
    turn: turn & 0xfffff,
  };
}

/** How bright a swell is at a tick, 0 to 1: it comes up softly, and goes more slowly. */
export function glowOf({ from, long, strong }: Swell, tick: number, rises = 0.34): number {
  const at = (tick - from) / long;
  if (at <= 0 || at >= 1) return 0;
  return strong * (at < rises ? smooth(0, rises, at) : 1 - smooth(rises, 1, at));
}

/** A light that never quite rests, -1 to 1: it wanders, and in `ticks` it is elsewhere. */
export const wander = (tick: number, ticks: number, one: number) =>
  2 * noise(tick / ticks + 17 * one, one, 256, 171) - 1;
