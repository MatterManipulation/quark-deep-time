import { pixelArt } from "@matter/ui";
import { type Disc, type Knot, makeDisc, radiusAt } from "./andromeda-disc.ts";
import { makeGlow } from "./andromeda-glow.ts";
import { drawDust, type Lying } from "./andromeda-late.ts";
import type { Course, Lights } from "./andromeda-life.ts";
import type { Light } from "./andromeda-light.ts";
import { expansion, sceneAt } from "./andromeda-model.ts";
import {
  develop,
  drawBand,
  drawDisc,
  drawKnots,
  drawNebulae,
  makePlate,
  type Swarm,
} from "./andromeda-paint.ts";
import { fallenAt, freshAt, shellsShow } from "./andromeda-shells.ts";
import { CROSS, farAway, farGalaxies, makeSky } from "./andromeda-sky.ts";
import { DWARF, dwarfAt, streamShows } from "./andromeda-stream.ts";
import {
  cross,
  GALAXIES,
  type Galaxy,
  middleOf,
  onward,
  restingAt,
  type Sheet,
  type Stars,
  shareOf,
  starsOf,
  TIDE,
  TRIANGULUM,
  triangulum,
  type Vector,
} from "./andromeda-tide.ts";
import { tornAt } from "./andromeda-torn.ts";
import { type Place, RADIUS, viewAt } from "./andromeda-view.ts";
import { smooth } from "./noise.ts";
import { onStage, type Stage } from "./stage.ts";

const { hash, seeded } = pixelArt;
type Work<T> = Generator<void, T>;
/** What a galaxy's disc turns once in, in billions of years: ten times slower
 * than it would, so nothing on the stage hurries. */
const TURNS = 2.2;
/** From when to when the two old hearts are lost in the new galaxy's own. */
const LOST = [9, 12] as const;

// Made when first needed, in small parts, and kept: they are the same in every
// theme and at every size.
let andromeda: Disc | undefined;

/** The time between two sheets worked out; between them a star moves straight. */
const KEY = 0.024;
const timeOf = (key: number) => TIDE + key * KEY;
const sheets = new Map<string, Sheet>();
/** The `key`th sheet of a kind: `start` makes one from nothing where it can,
 * and the rest are each worked out from the one before. */
function* sheetAt(
  which: string,
  key: number,
  start: (key: number) => Work<Sheet> | Sheet | undefined,
): Work<Sheet> {
  let from = key;
  let sheet = sheets.get(`${which} ${from}`);
  if (sheet) return sheet;
  while (!sheet) {
    const work = start(from);
    if (work) sheet = "at" in work ? work : yield* work;
    else sheet = sheets.get(`${which} ${--from}`);
  }
  if (from < key) sheet = yield* onward(sheet, timeOf(from), timeOf(key));
  sheets.set(`${which} ${key}`, sheet);
  // Only the two on either side of now are needed, and time only goes on.
  for (const name of sheets.keys())
    if (
      name.startsWith(`${which} `) &&
      name !== `${which} ${key}` &&
      name !== `${which} ${key - 1}`
    )
      sheets.delete(name);
  return sheet;
}

/** The two galaxies' stars are followed in this many shares. Matter may open in the
 * evening, hours of the story after the tide began to pull at them: then the first sky
 * is made with one share, and the others are in the next. */
const SHARES = 4;
/** How many sheets behind the rest may be and still be waited for. */
const NEARLY = 4;
/** Whether every share of a galaxy's stars has been followed nearly as far as `key`. */
const allNear = (which: string, key: number) =>
  Array.from({ length: SHARES }, (_, share) => share).every((share) =>
    Array.from({ length: NEARLY }, (_, back) => key - back).some(
      (at) => at <= 0 || sheets.has(`${which}/${share} ${at}`),
    ),
  );

const bornStars = new Map<string, Stars>();
function* born(galaxy: Galaxy): Work<Stars> {
  const stars = bornStars.get(galaxy.which) ?? (yield* starsOf(galaxy));
  bornStars.set(galaxy.which, stars);
  return stars;
}
/** Of how many of the dwarf's stars one is seen by itself. */
const GRAIN = 40;
/** Of how many of the cold stars one is a whole cluster. */
const CLUSTERS = 37;
/** Of how many of the two galaxies' loose stars one may be followed on its way. */
const FOLLOWED = 101;
/** How many of our own near stars may be followed, and how many of the new galaxy's. */
const [NEAR, OLD] = [160, 600] as const;
const EVEN = { lane: 0, clump: 1, alight: 0 } as const;
const see = (v: Vector, w: Vector) => v[0] * w[0] + v[1] * w[1] + v[2] * w[2];

/** A painter of the whole sky at one time, on a stage in a theme. */
export function framer(width: number, height: number, stage: Stage, light: Light) {
  const sky = makeSky(width, height, stage, light);
  const far = farGalaxies(width, height);
  const plate = makePlate(width * height);
  /** How far apart space has drawn the far galaxies, as they were last laid. */
  let grown = 0;
  /** Newborn stars' places in this frame. */
  let nurseries: [number, number][] = [];
  /** Stars on their way in this frame, and how much of our own sky and the halo's
   * clusters it has. */
  let courses: Course[] = [];
  let [left, halo] = [0, 0];
  const halos = Array.from(sky.born.keys()).filter((at) => (sky.born[at] as number) < 9);
  /** Notes a star at (`x`, `y`) that goes the way `v` does, at `speed` of the fastest. */
  const goes = (view: ReturnType<typeof viewAt>, x: number, y: number, v: Vector, speed = 1) => {
    const size = Math.hypot(...v);
    if (size === 0) return;
    const [across, down] = seenBy(view, v);
    courses.push({ x, y, goes: [(speed * across) / size, (speed * down) / size] });
  };

  /** A round swarm of old stars at `place`, about a disc whose axes are `a` and `n`. */
  const swarmAt = (
    place: Place,
    a: Vector,
    n: Vector,
    flat: number,
    view: ReturnType<typeof viewAt>,
    lit: Swarm["light"],
  ): Swarm => {
    const [x, y] = onStage(stage, place.x, place.y);
    const [ax, ay] = onStage({ ...stage, cx: 0, cy: 0 }, see(a, view.right), see(a, view.up));
    const [nx, ny] = onStage(
      { ...stage, cx: 0, cy: 0, unit: 1 },
      see(n, view.right),
      see(n, view.up),
    );
    const nz = see(n, view.toward);
    const steep = Math.abs(nz) < 0.06 ? 0.06 * Math.sign(nz || 1) : nz;
    return {
      x,
      y,
      size: place.scale * stage.unit,
      flat,
      angle: Math.atan2(ay, ax),
      light: lit,
      slopeX: -nx / steep,
      slopeY: -ny / steep,
    };
  };

  /** A direction as the stage sees it: across, down and toward us. */
  const seenBy = (view: ReturnType<typeof viewAt>, v: Vector): Vector => {
    const [across, down] = onStage(
      { ...stage, cx: 0, cy: 0, unit: 1 },
      see(v, view.right),
      see(v, view.up),
    );
    return [across, down, see(v, view.toward)];
  };

  /** A galaxy's disc as it lies on the stage. */
  const lyingOf = (
    { which, plane: { a, b, n } }: Galaxy,
    view: ReturnType<typeof viewAt>,
  ): Lying => {
    const { x, y, scale } = view[which];
    const [cx, cy] = onStage(stage, x, y);
    return {
      x: cx,
      y: cy,
      scale: scale * stage.unit,
      a: seenBy(view, a),
      b: seenBy(view, b),
      n: seenBy(view, n),
    };
  };

  const stars = makeGlow(width, height);
  /** Both galaxies' loose stars, once the pass has begun to draw them out: in a `hurry`
   * only a share of them stands for all, if the rest would keep the sky waiting. */
  function* drawStars(time: number, view: ReturnType<typeof viewAt>, hurry: boolean): Work<void> {
    const shown = smooth(3.9, 4.06, time) * (1 - smooth(7.5, 9, time));
    if (shown === 0) return;
    stars.clear();
    const { unit } = stage;
    const { right, up } = view;
    const key = (time - TIDE) / KEY;
    const [from, by] = [Math.floor(key), key % 1];
    const { chaos, starburst: burst } = sceneAt(time);
    const discs: Lying[] = [];
    const clusters: [number, number, number][] = [];
    for (const galaxy of GALAXIES) {
      const { which } = galaxy;
      const own = yield* born(galaxy);
      const place = view[which];
      const [ma, mb] = [middleOf(which, timeOf(from)), middleOf(which, timeOf(from + 1))];
      const m = [0, 1, 2].map(
        (k) => (ma[k] as number) * (1 - by) + (mb[k] as number) * by,
      ) as unknown as Vector;
      const [ox, oy] = onStage(stage, place.x, place.y);
      const size = place.scale * unit;
      discs.push(lyingOf(galaxy, view));
      const shares = hurry && !allNear(which, from) ? 1 : SHARES;
      for (let share = 0; share < shares; share++) {
        const start = (n: number) => (n === 0 ? shareOf(own, share, SHARES) : undefined);
        const [a, b] = [
          (yield* sheetAt(`${which}/${share}`, from, start)).at,
          (yield* sheetAt(`${which}/${share}`, from + 1, start)).at,
        ];
        for (let star = share, i = 0; i < a.length; star += SHARES, i += 3) {
          const x = (a[i] as number) * (1 - by) + (b[i] as number) * by - m[0];
          const y = (a[i + 1] as number) * (1 - by) + (b[i + 1] as number) * by - m[1];
          const z = (a[i + 2] as number) * (1 - by) + (b[i + 2] as number) * by - m[2];
          const across = (x * right[0] + y * right[1] + z * right[2]) * size;
          const over = (x * up[0] + y * up[1] + z * up[2]) * size;
          const px = Math.floor(stage.turned ? ox - over : ox + across);
          const py = Math.floor(stage.turned ? oy - across : oy - over);
          if (px < 0 || py < 0 || px >= width || py >= height) continue;
          const weight = ((own.weight[star] as number) * SHARES) / shares;
          stars.add(py * width + px, weight, star >= own.cold);
          if (star >= own.cold && star % CLUSTERS === 0) clusters.push([px, py, star]);
          if (star % FOLLOWED === 0) {
            const on = (k: number) => (b[i + k] as number) - (a[i + k] as number);
            goes(view, px, py, [on(0), on(1), on(2)]);
          }
        }
        yield;
      }
    }
    const { old, cold } = yield* stars.spread(14 + 90 * smooth(5.8, 6.8, time));
    const area = (view.half / unit) ** -2;
    // The gas settles into the new heart, and no more blue stars are born in the rest.
    const torn = 1 - smooth(5.7, 6.7, time);
    const fresh = 1 - 0.75 * smooth(5.6, 7, time);
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) {
        const o = (old[i] as number) * area;
        if (o === 0) continue;
        const c = ((cold[i] as number) * area) / 0.0022;
        const { lane, clump, alight } =
          c > 0.03 && torn > 0 ? tornAt(discs, x + 0.5, y + 0.5) : EVEN;
        const young = (0.72 + 0.45 * burst) * fresh * c ** 0.68;
        plate.old[i] = (plate.old[i] as number) + shown * 0.5 * (o / 0.0057) ** 0.8;
        plate.young[i] = (plate.young[i] as number) + shown * young * (1 + (clump - 1) * torn);
        // Where they are being born their gas is alight.
        plate.gas[i] =
          (plate.gas[i] as number) +
          shown * torn * (0.9 + burst + 1.4 * chaos) * Math.min(1, 2 * c ** 1.6) * alight;
        plate.dust[i] =
          (plate.dust[i] as number) +
          shown * Math.min(1.5, c) * torn * (0.08 + (0.8 + 0.6 * chaos) * lane);
      }
      if (y % 6 === 5) yield;
    }
    // Clusters of newborn stars, and here and there the gas they light.
    for (const [x, y, star] of clusters) {
      const i = y * width + x;
      const c = ((cold[i] as number) * area) / 0.0022;
      const bright =
        shown *
        fresh *
        Math.min(1.6, 0.12 * (1 - 0.995 * hash(star, 3)) ** -0.6) *
        smooth(0.05, 0.5, c);
      const alight = hash(star, 5) < 0.55 * burst;
      if (bright * burst > 0.3) nurseries.push([x, y]);
      const into = alight ? plate.gas : plate.young;
      const strong = alight ? 1.8 * bright : bright;
      const put = (at: number, by: number) => {
        if (at >= 0 && at < into.length) into[at] = (into[at] as number) + by;
      };
      put(i, strong);
      if (bright < 0.4) continue;
      for (const [dx, dy] of CROSS)
        if (x + dx >= 0 && x + dx < width) put(i + dx + dy * width, 0.22 * strong);
    }
    yield;
  }

  /** One of the two galaxies: its disc, as far as the tide has let it be, and its heart. */
  function* drawGalaxy(
    galaxy: Galaxy,
    time: number,
    view: ReturnType<typeof viewAt>,
    swarms: Swarm[],
  ): Work<void> {
    const { which, reach } = galaxy;
    const ours = which === "milkyWay";
    const place = view[which];
    const { a, n } = galaxy.plane;
    if (!ours && time < 4.06) {
      andromeda ??= yield* makeDisc();
      const lying = lyingOf(galaxy, view);
      const turned = time / TURNS;
      const show = 1 - smooth(3.9, 4.06, time);
      const burst = sceneAt(time).starburst;
      yield* drawDisc(plate, width, height, andromeda, lying, reach, turned, {
        old: show,
        young: show * 1.2 * (1 + 0.8 * burst),
        gas: show * (1.1 + 1.3 * burst),
        dust: show,
      });
      nurseries.push(
        ...drawKnots(
          plate,
          width,
          height,
          andromeda,
          lying,
          reach,
          turned,
          0.55 + 0.5 * burst,
          show,
          Math.min(1.5, (place.scale * stage.unit) / 11),
        ),
      );
      // Some of its stars are seen to go round with it, a little ahead of its arms.
      const { a: along, b: over } = lying;
      for (let k = 0; k < andromeda.knots.length; k += 3) {
        const { ring, turn } = andromeda.knots[k] as Knot;
        const out = radiusAt(ring, reach) * lying.scale;
        const angle = (turn + turned) * Math.PI * 2;
        const [p, q] = [Math.cos(angle), Math.sin(angle)];
        courses.push({
          x: lying.x + out * (p * along[0] + q * over[0]),
          y: lying.y + out * (p * along[1] + q * over[1]),
          goes: [p * over[0] - q * along[0], p * over[1] - q * along[1]],
        });
      }
      yield;
    }
    const shown =
      (ours ? smooth(3.92, 4.12, time) : 1) *
      (1 - 0.8 * smooth(5.7, 6.4, time)) *
      (1 - smooth(...LOST, time));
    if (shown === 0) return;
    const heart = (ours ? 0.7 : 1) * shown;
    swarms.push(
      swarmAt(
        place,
        a,
        n,
        0.78,
        view,
        (r) =>
          heart *
          (1.5 * Math.exp(-r / 0.7) +
            0.95 * Math.exp(-r / 2.2) +
            0.4 * Math.exp(-r / 4.6) +
            0.009 * Math.exp(-r / 14)),
      ),
    );
    const beside = ours ? 0 : 1 - smooth(3.7, 4, time);
    if (beside === 0) return;
    const near = (x: number, y: number): Place => ({
      x: place.x + (x * RADIUS * place.scale) / 1.56,
      y: place.y + (y * RADIUS * place.scale) / 1.56,
      scale: place.scale,
    });
    swarms.push(
      swarmAt(
        near(-0.36, 0.2),
        a,
        n,
        0.9,
        view,
        (r) => beside * (1.1 * Math.exp(-r / 0.35) + 0.3 * Math.exp(-r / 0.9)),
      ),
      swarmAt(
        near(0.42, -0.46),
        a,
        n,
        0.55,
        view,
        (r) => beside * (0.3 * Math.exp(-r / 0.6) + 0.17 * Math.exp(-r / 1.6)),
      ),
    );
  }

  /** The one galaxy the two become, the gas about its heart, and Triangulum's fall. */
  function* drawOne(time: number, view: ReturnType<typeof viewAt>, swarms: Swarm[]): Work<void> {
    const { glow, lane, settled, dusty, age, gathered } = sceneAt(time);
    const [x, y] = onStage(stage, 0, 0);
    const { unit } = stage;
    const scale = 1 / view.half;
    const seen = (v: Vector) => seenBy(view, v);
    const dust = dustPlane(settled);
    if (glow > 0)
      swarms.push(
        swarmAt(
          { x: 0, y: 0, scale },
          TRIANGULUM.toward,
          dust.n,
          0.8 - 0.08 * Math.min(1, gathered),
          view,
          (r) => glow * elliptical(r) + gathered * outskirts(r),
        ),
      );
    if (lane > 0)
      yield* drawDust(
        plate,
        width,
        height,
        { x, y, scale: scale * unit, a: seen(dust.a), b: seen(dust.b), n: seen(dust.n) },
        {
          reach: dusty,
          settled,
          dust: 0.95 * lane ** 0.6 * (1 + 0.4 * settled),
          born: lane * (1 - age),
        },
      );
  }

  /** Triangulum's stars once they swing through the new heart, each on its own. */
  function* drawShells(time: number, view: ReturnType<typeof viewAt>): Work<void> {
    const since = time - TRIANGULUM.released;
    const shows = shellsShow(since);
    if (shows === 0) return;
    const { at, weight, young } = yield* fallenAt(since);
    stars.clear();
    const { right, up, half } = view;
    for (let i = 0; i < at.length; i += 3) {
      const p: Vector = [at[i] as number, at[i + 1] as number, at[i + 2] as number];
      const [px, py] = onStage(stage, see(p, right) / half, see(p, up) / half);
      if (px >= 0 && py >= 0 && px < width && py < height)
        stars.add(
          Math.floor(py) * width + Math.floor(px),
          weight[i / 3] as number,
          young[i / 3] === 1,
        );
    }
    yield;
    const { old, cold } = yield* stars.spread(9);
    // The same stars lie closer together on a smaller stage.
    const each = (stage.unit / 288) ** 2;
    const fresh = freshAt(since);
    const { blues } = light;
    for (let i = 0; i < cold.length; i++) {
      const all = shows * each * ((old[i] as number) + (cold[i] as number));
      if (all < 0.001) continue;
      // Where few of them are, the sky stays dark.
      const lit = blues * (1 - Math.exp((-1.3 * all * all) / (all + 0.35)));
      // Blue and gold in equal parts would be grey: each keeps to where it is the most.
      const blue = fresh * smooth(0.12, 0.8, (shows * each * (cold[i] as number)) / all);
      plate.fresh[i] = 0.15 * blue * lit;
      // Without a blue to tell the young ones by, they are all one pale light.
      plate.old[i] =
        (plate.old[i] as number) +
        0.13 * (1 - blue) * lit +
        0.068 * (1 - blues) * (1 - Math.exp(-1.6 * all));
      plate.stream[i] = (plate.stream[i] as number) + 0.05 * lit + 0.28 * (1 - blues) * all;
    }
    yield;
  }

  /** Triangulum itself, falling in and drawn out, until each of its stars is on its own. */
  function* drawTriangulum(time: number, view: ReturnType<typeof viewAt>): Work<void> {
    const [[slows], [fades, gone]] = [TRIANGULUM.rests, TRIANGULUM.fades];
    if (time < TRIANGULUM.from || time > gone) return;
    const start = Math.ceil((TRIANGULUM.released - TIDE) / KEY - 1e-6);
    const key = (restingAt(time) - TIDE) / KEY;
    const [from, by] = [Math.floor(key), key % 1];
    const free = (n: number) => (n <= start ? triangulum(TRIANGULUM.released) : undefined);
    const alone = key < start ? triangulum(time).at : undefined;
    const [a, b] = alone
      ? [alone, alone]
      : [(yield* sheetAt("m33", from, free)).at, (yield* sheetAt("m33", from + 1, free)).at];
    stars.clear();
    const { right, up, half } = view;
    for (let i = 0; i < a.length; i += 3) {
      const at = (k: number) => (a[i + k] as number) * (1 - by) + (b[i + k] as number) * by;
      const p: Vector = [at(0), at(1), at(2)];
      const [px, py] = onStage(stage, see(p, right) / half, see(p, up) / half);
      if (px >= 0 && py >= 0 && px < width && py < height)
        stars.add(Math.floor(py) * width + Math.floor(px), 1, true);
    }
    yield;
    // As they come to rest they blur, for they no longer keep to a line.
    const { cold } = yield* stars.spread(14 + 160 * smooth(slows, fades + 0.2, time));
    // The same stars lie closer together on a smaller stage.
    const each =
      ((2.2 * 400) / TRIANGULUM.stars) * (stage.unit / 288) ** 2 * (1 - smooth(fades, gone, time));
    for (let i = 0; i < cold.length; i++)
      plate.stream[i] = (plate.stream[i] as number) + 0.9 * ((cold[i] as number) * each) ** 0.75;
    yield;
  }

  /** The dwarf that falls in last, and the stream it is drawn out into. */
  function* drawDwarf(time: number, view: ReturnType<typeof viewAt>, swarms: Swarm[]): Work<void> {
    const shows = streamShows(time);
    if (shows === 0) return;
    const { at, held, whole, middle, going } = yield* dwarfAt(time);
    stars.clear();
    const { right, up, half } = view;
    const place = (i: number) => {
      const p: Vector = [at[i] as number, at[i + 1] as number, at[i + 2] as number];
      const [px, py] = onStage(stage, see(p, right) / half, see(p, up) / half);
      const isSeen = px >= 0 && py >= 0 && px < width && py < height;
      return isSeen ? Math.floor(py) * width + Math.floor(px) : -1;
    };
    for (let star = 0; star < DWARF.stars; star++) {
      const pixel = held(star) ? -1 : place(star * 3);
      if (pixel >= 0) stars.add(pixel, 1, true);
    }
    yield;
    const { cold } = yield* stars.spread(30, stage.small ? 3 : 5);
    // The same stars lie closer together on a smaller stage; a phone's shows more of them.
    const each = ((stage.small ? 13150 : 2600) / DWARF.stars) * (stage.unit / 288) ** 2;
    for (let i = 0; i < cold.length; i++)
      plate.dwarf[i] = shows * 0.36 * (1 - Math.exp(-2.6 * ((cold[i] as number) * each) ** 0.85));
    // Here and there one of its stars is bright enough to tell apart.
    for (let star = 0; star < DWARF.stars; star += GRAIN) {
      const pixel = place(star * 3);
      if (pixel < 0) continue;
      const bright = 0.05 + 0.3 * hash(star, 41) ** 4;
      plate.dwarf[pixel] = (plate.dwarf[pixel] as number) + shows * bright;
      goes(view, pixel % width, Math.floor(pixel / width), going(star));
    }
    // What still holds together: a small round galaxy with a heart.
    if (whole > 0)
      swarms.push(
        swarmAt(
          { x: see(middle, right) / half, y: see(middle, up) / half, scale: 1 / half },
          right,
          up,
          0.8,
          view,
          (r) =>
            shows *
            whole ** 0.5 *
            (0.75 * Math.exp(-r / 0.2) + 0.32 * Math.exp(-r / 0.55) + 0.1 * Math.exp(-r / 1.5)),
        ),
      );
    yield;
  }

  /** Our own disc's nearest stars slip past the far ones, all one way; and in the new
   * galaxy old stars go every way there is, as in any elliptical. */
  const drift = (time: number, view: ReturnType<typeof viewAt>) => {
    const spread = seeded(0xd21f7);
    const ways = { ...stage, cx: 0, cy: 0, unit: 1 };
    for (let n = 0; n < NEAR; n++) {
      const [x, y, aside] = [spread() * width, spread() * height, spread() - 0.5];
      courses.push({ x, y, goes: onStage(ways, 0.75, -0.3 - 0.5 * aside) });
    }
    const old = Math.round(OLD * smooth(5.8, 7.5, time));
    for (let n = 0; n < old; n++) {
      const [out, turn] = [(3 + 62 * spread() ** 1.7) / view.half, spread() * Math.PI * 2];
      const [x, y] = onStage(stage, out * Math.cos(turn), 0.85 * out * Math.sin(turn));
      const way = turn + Math.PI * (0.5 + Math.round(spread())) + 1.6 * (spread() - 0.5);
      const speed = 0.4 + 0.6 * spread();
      courses.push({ x, y, goes: [speed * Math.cos(way), -speed * Math.sin(way)] });
    }
  };

  /** How much of a star at `pixel` shows through what is before it. */
  const clear = (pixel: number) =>
    1 / (1 + 2 * ((plate.old[pixel] as number) + (plate.young[pixel] as number)));

  return {
    sky,
    clear,
    /** What there is in the sky last painted that can stir. */
    lights(): Lights {
      const own = sky.glints.filter(({ when }) => when > left);
      const gathered = halos.filter((at) => (sky.born[at] as number) < halo);
      return {
        points: own
          .map(({ x, y, shine }) => ({
            x,
            y,
            strong: clear(y * width + x) * Math.min(1, 0.45 + 0.5 * shine),
          }))
          .concat(
            gathered.map((at) => ({ x: at % width, y: Math.floor(at / width), strong: 0.8 })),
          ),
        courses,
        births: nurseries,
        cloudy: (at) => {
          const young =
            (plate.young[at] as number) + (plate.gas[at] as number) + (plate.dust[at] as number);
          return young / (young + 0.3 + 0.5 * (plate.old[at] as number));
        },
      };
    },
    /** Paints the sky at `time` into `words`, handing back often. In a `hurry` it may
     * be softer than it will be. */
    *paint(time: number, words: Uint32Array, hurry = false): Work<void> {
      const view = viewAt(time);
      const farther = Math.round(expansion(time) * 40) / 40;
      if (farther !== grown) {
        grown = farther;
        sky.far = farAway(far, farther, width, height, light);
        yield;
      }
      for (const list of Object.values(plate) as Float32Array[]) list.fill(0);
      [nurseries, courses] = [[], []];
      const swarms: Swarm[] = [];
      for (const galaxy of GALAXIES) yield* drawGalaxy(galaxy, time, view, swarms);
      yield* drawStars(time, view, hurry);
      yield* drawOne(time, view, swarms);
      yield* drawShells(time, view);
      yield* drawTriangulum(time, view);
      yield* drawDwarf(time, view, swarms);
      const within = smooth(3.45, 3.8, time) * (1 - smooth(3.95, 4.15, time));
      if (within > 0) {
        const [x, y] = onStage(stage, view.milkyWay.x, view.milkyWay.y);
        const band = {
          x,
          y,
          angle: BAND - (stage.turned ? Math.PI / 2 : 0),
          wide: stage.unit * (0.2 - 0.07 * smooth(3.9, 4.15, time)),
          strength: within,
          unit: stage.unit,
        };
        yield* drawBand(plate, width, height, band);
        const lit = within * (0.55 + 0.45 * sceneAt(time).starburst);
        yield* drawNebulae(plate, width, height, band, lit);
      }
      const early = 1 - smooth(3.5, 4.2, time);
      const veil = {
        early,
        late: 0.75 * (1 - early) * (1 - 0.7 * smooth(8, 12, time)),
        arc: 1 - smooth(3.4, 3.9, time),
      };
      halo = smooth(5.6, 8, time) + smooth(9, 21, time);
      left = 0.75 * smooth(3.95, 4.5, time);
      drift(time, view);
      yield* develop(plate, sky, light, swarms, veil, width, height, words, {
        aged: smooth(8, 18, time),
        halo,
        paled: smooth(5.8, 7.5, time),
        left,
      });
    },
  };
}
/** How our own band lies on a wide stage, radians down from its level. */
const BAND = -1.43;
/** An old galaxy's light `r` kiloparsecs from its middle: fading and fading,
 * with no edge. */
const elliptical = (r: number) =>
  1.5 * Math.exp(-r / 0.9) +
  0.85 * Math.exp(-r / 2.8) +
  0.42 * Math.exp(-r / 7.5) +
  0.13 * Math.exp(-r / 19) +
  0.02 * Math.exp(-r / 45);
/** The light of the outskirts it gathers. */
const outskirts = (r: number) =>
  0.7 * Math.exp(-r / 0.4) +
  0.3 * Math.exp(-r / 3) +
  0.52 * Math.exp(-r / 7.5) +
  0.12 * Math.exp(-r / 16) +
  0.01 * Math.exp(-r / 40);
/** The axes of the new galaxy's dust: nearly edge on to us when it falls in, and
 * open to us once it has settled. */
const dustPlane = (settled: number) => {
  const read = (k: number) =>
    (FALLEN[k] as number) * (1 - settled) + (SETTLED[k] as number) * settled;
  const size = Math.hypot(read(0), read(1), read(2));
  const n: Vector = [read(0) / size, read(1) / size, read(2) / size];
  const long = Math.hypot(n[1], n[0]);
  const a: Vector = [-n[1] / long, n[0] / long, 0];
  return { a, b: cross(n, a), n };
};
const FALLEN: Vector = [0.228, 0.439, 0.869];
const SETTLED: Vector = [0.415, 0.818, 0.399];
