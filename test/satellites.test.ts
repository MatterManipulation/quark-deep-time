import { expect, test } from "vitest";
import { project, viewOf } from "../ui/galaxy-art.ts";
import { SUN_RADIUS } from "../ui/galaxy-model.ts";
import { compressed, fromCentre, SATELLITES } from "../ui/satellites.ts";

const named = (name: string) => {
  const satellite = SATELLITES.find((candidate) => candidate.name === name);
  if (!satellite) throw new Error(name);
  return fromCentre(satellite, SUN_RADIUS);
};

test("each satellite lies where it really is from the Galaxy's centre", () => {
  // The Large Magellanic Cloud, about 50 kpc out, off to the side of the
  // Sun's line through the centre; Sagittarius just past the far side.
  const lmc = named("Large Magellanic Cloud");
  expect(lmc.distance).toBeGreaterThan(45);
  expect(lmc.distance).toBeLessThan(55);
  expect(Math.abs(Math.abs(lmc.beta) - Math.PI / 2)).toBeLessThan(0.2);
  const sagittarius = named("Sagittarius");
  expect(sagittarius.distance).toBeLessThan(22);
  expect(Math.abs(sagittarius.beta)).toBeGreaterThan(2.8);
});

test("distances are compressed by their logarithm, nearer always inside further", () => {
  const distances = SATELLITES.map((satellite) => fromCentre(satellite, SUN_RADIUS).distance);
  const placed = distances.map((distance) => compressed(distance, 12.5, 18));
  for (const value of placed) {
    expect(value).toBeGreaterThanOrEqual(12.5);
    expect(value).toBeLessThanOrEqual(18);
  }
  const order = (values: number[]) =>
    values.map((_, i) => i).sort((a, b) => (values[a] as number) - (values[b] as number));
  expect(order(placed)).toEqual(order(distances));
});

test("on a wide stage the Large Magellanic Cloud shows to the right, past the disc", () => {
  const view = viewOf(360, 225);
  const { distance, beta } = named("Large Magellanic Cloud");
  const [x, y] = project(view, compressed(distance, 12.5, 15.5), beta);
  expect(x).toBeGreaterThan(view.cx + 12.5 * view.scale);
  expect(x).toBeLessThan(360);
  expect(Math.abs(y - view.cy)).toBeLessThan(20);
});

test("the satellites sit on both sides of the stage, about evenly", () => {
  // With the Sun below the centre, a satellite's sideways place on the stage
  // goes as −sin β: positive β to the left, negative to the right.
  const sides = SATELLITES.map((satellite) => -Math.sin(fromCentre(satellite, SUN_RADIUS).beta));
  const one = sides.filter((side) => side < -0.5).length;
  const other = sides.filter((side) => side > 0.5).length;
  expect(Math.min(one, other) / Math.max(one, other)).toBeGreaterThan(0.75);
});
