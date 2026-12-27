import { shapeToward } from "./moonbirth-impact.ts";
import { type Inks, TONES } from "./moonbirth-inks.ts";
import {
  bandMap,
  between,
  chipMap,
  cloudMap,
  grained,
  landMap,
  noise3,
  plateMap,
  read,
  spot,
  unfold,
  WIDE,
} from "./moonbirth-maps.ts";
import type { Lamp } from "./moonbirth-melt.ts";
import { type Marks, stirring } from "./moonbirth-stir.ts";
import { type Moment, SHOWN } from "./moonbirth-story.ts";
import { angle, clamp, type Turn, type Vector, type View } from "./moonbirth-view.ts";
import { smooth } from "./scene-noise.ts";

/** The Earth while it is being struck: its shape and heat by direction, how to turn what the eye
 * sees to them, how far out it reaches at most, where it was struck and how far round it from
 * there the wave has come, in radians. */
export interface Struck {
  shape: Float32Array;
  heat: Float32Array;
  turn: Turn;
  most: number;
  hit: Vector;
  wave: number;
  /** The light that what was thrown up casts on it. */
  lamps: readonly Lamp[];
  /** How thick what was thrown up stands about a place of the picture. */
  plume(x: number, y: number): number;
}

/** How the Earth is turned at a moment: its ground, its winds, and whether it is being struck. */
export interface Facing {
  skin: Turn;
  winds: Turn;
  struck?: Struck;
}

/** The most looks at the ground a line of sight takes to find where it meets it. */
const LOOKS = 22;
const MEETS = 0.004;

/** Paints the Earth, a row at a time, into light, and how far off it is into `deep`. */
export function createEarth(inks: Inks, width: number) {
  const { lights, heat } = inks;
  const { sun, dusk, rock: stone, sea: water, shoal, air, moss } = lights;
  const ember = heat.subarray(
    3 * Math.round(0.7 * TONES),
    3 * Math.round(0.7 * TONES) + 3,
  ) as unknown as Vector;
  // How high the ground and the clouds stood in the row above, for the light on their slopes.
  const [rock, cloud] = [new Float32Array(width), new Float32Array(width)];

  return {
    /** Forgets the row above. */
    begin() {
      rock.fill(Number.NaN);
    },
    row(
      light: Float32Array,
      y: number,
      view: View,
      now: Moment,
      facing: Facing,
      deep: Float32Array,
      marks: Marks,
    ) {
      const { lens, earth, height } = view;
      const { struck } = facing;
      const [sx, sy, sz] = now.sun;
      const [ex, ey, ez] = earth;
      const [[k00, k01, k02], [k10, k11, k12], [k20, k21, k22]] = facing.skin;
      const [[w00, w01, w02], [w10, w11, w12], [w20, w21, w22]] = facing.winds;
      const [[q00, q01, q02], [q10, q11, q12], [q20, q21, q22]] = struck
        ? struck.turn
        : facing.skin;
      const reach = (x: number, y: number, z: number) =>
        struck
          ? shapeToward(
              struck.shape,
              q00 * x + q01 * y + q02 * z,
              q10 * x + q11 * y + q12 * z,
              q20 * x + q21 * y + q22 * z,
            )
          : 1;
      const dy = (height / 2 - y - 0.5) / lens;
      const most = struck ? struck.most : 1;
      const own = ex * ex + ey * ey + ez * ez - most * most;
      const pixel = ez / lens;
      const steep = 0.007 / pixel;
      const [vapour, steam, seas, blue] = [now.vapour, now.steam, now.sea, now.blue];
      const shore = 0.24 + 0.54 * seas;
      const tears = struck ? 0 : smooth(0.96, 0.75, vapour);
      const melts = struck ? 0 : smooth(0.3, 0.6, now.molten);
      const plates = SHOWN.crust(now) ? plateMap.get() : undefined;
      const chips = SHOWN.crust(now) ? chipMap.get() : undefined;
      const lands = SHOWN.crust(now) ? landMap.get() : undefined;
      const bands = vapour > 0 || struck ? bandMap.get() : undefined;
      const clouds = steam > 0 ? cloudMap.get() : undefined;
      const airy = (1 - vapour) * (0.25 + 0.85 * Math.max(blue, steam));
      const hazy = (1 - vapour) * (0.35 + 0.65 * Math.max(blue, steam));
      const thins = 0.0065 + 0.02 * vapour + 0.005 * steam;
      let last = Number.NaN;
      let lastCloud = 0;

      for (let x = 0; x < width; x++) {
        const dx = (x + 0.5 - width / 2) / lens;
        const size = dx * dx + dy * dy + 1;
        const along = (dx * ex + dy * ey + ez) / size;
        const over = along * along - own / size;
        const at = x * 3;
        const above = rock[x] as number;
        rock[x] = Number.NaN;
        let past = over <= 0;
        let t = past ? 0 : along - Math.sqrt(over);
        let nx = dx * t - ex;
        let ny = dy * t - ey;
        let nz = t - ez;
        let swell = 1;
        if (struck && !past) {
          // It is no ball now: the eye goes on until it meets the ground.
          past = true;
          for (let k = 0; k < LOOKS; k++) {
            swell = reach(nx, ny, nz);
            const off = Math.sqrt(nx * nx + ny * ny + nz * nz) - swell;
            if (off < MEETS) {
              past = false;
              break;
            }
            t += Math.max(0.006, off * 0.62);
            if (t > along + most) break;
            nx = dx * t - ex;
            ny = dy * t - ey;
            nz = t - ez;
          }
          nx /= swell;
          ny /= swell;
          nz /= swell;
        }
        if (past) {
          last = Number.NaN;
          // The air past the limb, by how high over the ground the eye looks through it.
          const [mx, my, mz] = [dx * along - ex, dy * along - ey, along - ez];
          const high = Math.sqrt(mx * mx + my * my + mz * mz);
          const up = Math.max(0, high - reach(mx, my, mz));
          if (up > 1.6) continue;
          const thin = Math.exp(-up / thins);
          const day = thin * airy * smooth(-0.32, 0.5, (mx * sx + my * sy + mz * sz) / high);
          const pale = (0.6 - 0.35 * blue) * thin;
          for (let c = 0; c < 3; c++)
            light[at + c] =
              (light[at + c] as number) +
              day * ((air[c] as number) * (0.25 + 0.6 * blue) + (sun[c] as number) * pale);
          if (struck && up < 0.5) {
            // The air itself burns where the shock has come over the horizon.
            const [hx, hy, hz] = struck.hit;
            const since =
              struck.wave -
              Math.acos(Math.max(-1, Math.min(1, (mx * hx + my * hy + mz * hz) / high)));
            if (since > 0) {
              const burns = 0.64 + 0.36 * Math.exp(-since / 0.3);
              const h =
                ((TONES *
                  clamp(burns * smooth(0, 0.12, since) * Math.exp(-up / (0.026 + 0.03 * since)))) |
                  0) *
                3;
              for (let c = 0; c < 3; c++)
                light[at + c] = (light[at + c] as number) + (1 - vapour) * (heat[h + c] as number);
            }
          }
          if (vapour > 0) {
            // Rock vapour stands high, and shines of itself.
            let ragged = 0.5;
            if (bands && up < 0.14) {
              unfold(
                w00 * mx + w01 * my + w02 * mz,
                w10 * mx + w11 * my + w12 * mz,
                w20 * mx + w21 * my + w22 * mz,
              );
              ragged = read(bands, spot.u, spot.v);
            }
            const hot =
              vapour *
              (0.4 * ragged * Math.exp(-up / (0.015 + 0.03 * ragged)) + 0.42 * Math.exp(-up / 0.2));
            const h = ((TONES * clamp(hot)) | 0) * 3;
            for (let c = 0; c < 3; c++)
              light[at + c] = (light[at + c] as number) + (heat[h + c] as number);
          }
          continue;
        }
        deep[x] = t;
        const toSun = nx * sx + ny * sy + nz * sz;
        const toward = Math.min(1, -(nx * dx + ny * dy + nz) / Math.sqrt(size));
        const lit = toSun < -0.06 ? 0 : smooth(-0.06, 0.42, toSun) * (0.55 + 0.45 * toSun);
        let r = 0;
        let g = 0;
        let b = 0;
        let tone = 0;
        let raised = 1;
        let wets = 0;
        let clouded = 0;

        // Rock vapour: a hot fog in bands. Where it is thick, nothing below is seen.
        let thick = 0;
        let fog = 0;
        // How long ago, by how far on it is, the shock came by here.
        let gone = -9;
        if (struck) {
          const [hx, hy, hz] = struck.hit;
          gone = struck.wave - Math.acos(Math.max(-1, Math.min(1, nx * hx + ny * hy + nz * hz)));
        }
        const boils = Math.max(vapour, smooth(0.75, 2.3, gone));
        if (bands && boils > 0) {
          const [ax, ay, az] = [
            w00 * nx + w01 * ny + w02 * nz,
            w10 * nx + w11 * ny + w12 * nz,
            w20 * nx + w21 * ny + w22 * nz,
          ];
          // As it thins it is blown about, or its clouds would show the corners they were made with.
          const [p, q] = tears
            ? [
                tears * (noise3(ax * 4 + ay * 3, ay * 4 - ax * 3, az * 6 + ax * 2) - 0.5),
                tears * (noise3(ax * 9 - az * 6, ay * 9 + az * 6, az * 9) - 0.5),
              ]
            : [0, 0];
          unfold(ax + 0.1 * q, ay + 0.11 * p, az + 0.13 * p + 0.07 * q);
          const band = read(bands, spot.u, spot.v);
          const fine = grained(spot.u * 2.7, spot.v * 2.7);
          thick = clamp(boils * 1.5 - 0.35 * band - 0.1);
          // Toward the limb the eye looks along the vapour, not into it.
          const edge = (1 - toward) ** 4;
          fog =
            now.heat *
              (0.36 + 0.68 * band ** 2.4 + 0.06 * fine) *
              (0.8 + 0.2 * toward) *
              (1 - edge) +
            (0.42 + 0.4 * band) * edge;
        }

        if (thick < 0.99 && plates && chips && lands) {
          unfold(
            k00 * nx + k01 * ny + k02 * nz,
            k10 * nx + k11 * ny + k12 * nz,
            k20 * nx + k21 * ny + k22 * nz,
          );
          const { u, v } = spot;
          const fine = grained(u * 2.7, v * 2.7);
          const land = read(lands, u, v);
          raised = land;
          const chip = read(chips.crack, u, v);
          const place = ((v + 0.5) | 0) * WIDE + ((u + 0.5) | 0);
          const flake = (chips.own[place] as number) / 255;
          const near = Math.min(read(plates.crack, u, v) * 1.6, 0.16 + chip * 0.75);
          let molten = now.molten;
          let front = 0;
          let hot = 0;
          const plate = (plates.own[place] as number) / 255;
          if (struck) {
            // Where the wave has passed, the ground has broken up and melts.
            const since = gone + 0.42 * (land - 0.5) + 0.12 * (plate - 0.5);
            molten = Math.max(molten, 1.05 * smooth(0, 1.1, since));
            front = since > 0 ? Math.exp(-since / 0.3) : Math.exp(since / 0.03);
            hot = shapeToward(
              struck.heat,
              q00 * nx + q01 * ny + q02 * nz,
              q10 * nx + q11 * ny + q12 * nz,
              q20 * nx + q21 * ny + q22 * nz,
            );
          }
          if (molten > 0 || now.cracks > 0) {
            // The skin over the melt: each plate takes at its own time, from its middle outward,
            // so that first there are floes, then plates with cracks between, then only seams.
            const spread = 0.62 * clamp(0.5 + 1.7 * (land - 0.5)) + 0.22 * plate + 0.16 * flake;
            // A plate that has melted no longer differs from those beside it.
            const tints = spread - melts * (0.22 * (plate - 0.5) + 0.16 * (flake - 0.5));
            const open = molten * 1.6 - 0.3 - (spread - 0.5) * 1.25 * (1 - molten * 0.5);
            const gap = Math.max(0, open) * 0.8 + 0.025 + 0.09 * front;
            const bare =
              open > 0.9 ? 1 : 1 - smooth(gap * 0.5, gap * 1.15 + 0.03, near + 0.05 * fine);
            // Where it is stirred from below, seams are wide and bright; elsewhere they have healed.
            const stirred = smooth(0.5, 0.78, 1 - land + 0.24 * (flake - 0.5));
            const alive = clamp(
              molten * 1.7 + 0.8 * front + stirred * now.cracks * (0.5 + 0.9 * plate),
            );
            const churn = 0.98 + 0.2 * fine + 0.26 * (chip - 0.3) - 0.62 * smooth(0.3, 0.75, tints);
            const under = 0.5 * Math.exp(-near / (0.06 + 0.2 * molten + 0.12 * front));
            tone = (now.heat + 0.3 * front) * alive * (bare * churn + (1 - bare) * under);
            tone = Math.max(
              tone,
              hot * (0.75 + 0.4 * fine + 0.3 * (1 - near)),
              // The shock's own light: the ground glows through as it goes by, then dies down.
              front * (0.86 + 0.2 * fine - 0.5 * near) * smooth(3.3, 2.2, struck?.wave ?? 9),
            );
          }

          // Ground, by the Sun: its slopes from the places beside it.
          const high =
            swell * 30 +
            land * (7 + 13 * seas) +
            fine * (0.05 + 0.2 * seas) +
            0.5 * Math.min(0.3, near);
          const known = !(Number.isNaN(last) || Number.isNaN(above));
          const slopeX = known ? (high - last) * steep : 0;
          const slopeY = known ? (high - above) * steep : 0;
          const slope = slopeY * sy - slopeX * sx;
          last = high;
          rock[x] = high;
          const ground =
            Math.max(0, lit * (1 + Math.max(-0.85, Math.min(1.2, slope)))) *
            (0.1 + 0.34 * land * land + 0.05 * fine);
          // Once it has rained, iron in it has rusted, more in some places than in others.
          const rust = seas * smooth(-0.25, 0.4, between(u * 0.2, v * 0.2) + 0.12 * fine);
          r = (stone[0] + (dusk[0] - stone[0]) * rust) * ground;
          g = (stone[1] + (dusk[1] - stone[1]) * rust) * ground;
          b = (stone[2] + (dusk[2] - stone[2]) * rust) * ground;

          if (struck)
            for (const { at: from, power } of struck.lamps) {
              const [lx, ly, lz] = [from[0] - dx * t, from[1] - dy * t, from[2] - t];
              const far = Math.sqrt(lx * lx + ly * ly + lz * lz);
              const falls = (nx * lx + ny * ly + nz * lz) / far + 0.12;
              if (falls <= 0) continue;
              const lean = Math.max(
                -0.9,
                Math.min(1.6, (slopeX * -lx) / far + (slopeY * ly) / far),
              );
              const much =
                (power * falls * (1 + lean) * (0.16 + 0.5 * land * land + 0.08 * fine)) /
                (0.1 + far * far);
              r += much * ember[0];
              g += much * ember[1];
              b += much * ember[2];
            }

          // The sea, from the lowest ground up.
          const depth = (shore - land) * 9;
          if (seas > 0 && depth > -0.06) {
            const wet = smooth(-0.05, 0.05, depth + 0.05 * fine);
            const shallow = Math.exp(-Math.max(0, depth) * 2.6) * blue;
            const day = lit * (0.34 + 0.12 * blue);
            const [hx, hy, hz] = [sx - dx, sy - dy, sz - 1];
            const shine = Math.max(
              0,
              (nx * hx + ny * hy + nz * hz) / Math.sqrt(hx * hx + hy * hy + hz * hz),
            );
            wets = wet;
            marks.shine[x] = wet * Math.max(shine ** 34, 0.12 * shine ** 6) * smooth(0, 0.3, toSun);
            const glint =
              (1.1 * shine ** 120 + 0.36 * shine ** 20) *
              smooth(-0.05, 0.2, toSun) *
              (0.94 + 0.14 * fine);
            const steel = 0.35 * (1 - blue) * day;
            // Life, late on, colours the water off the coasts, drawn out by its currents.
            const drifts =
              now.green *
              smooth(-0.3, 0.35, between(u * 0.31, v * 0.31) + 0.3 * between(u * 1.3, v * 1.3));
            const weed = 0.6 * lit * drifts * Math.exp(-Math.max(0, depth) * 1.1);
            marks.lives[x] =
              wet *
              smooth(-0.02, -0.2, toSun) *
              now.green *
              smooth(0.02, 0.5, between(u * 0.55, v * 0.55) + 0.5 * between(u * 1.9, v * 1.9));
            const [offshore, inshore] = [day * (1 - shallow), day * shallow];
            r +=
              (offshore * water[0] +
                inshore * shoal[0] +
                steel * stone[0] +
                glint * sun[0] +
                weed * moss[0] -
                r) *
              wet;
            g +=
              (offshore * water[1] +
                inshore * shoal[1] +
                steel * stone[1] +
                glint * sun[1] +
                weed * moss[1] -
                g) *
              wet;
            b +=
              (offshore * water[2] +
                inshore * shoal[2] +
                steel * stone[2] +
                glint * sun[2] +
                weed * moss[2] -
                b) *
              wet;
          }
        } else {
          last = 0;
          rock[x] = 0;
        }
        // Where the ground bulges out into the plume it is as hot as what streams from it, and comes
        // apart into it, unevenly. That is once the shock has gone by: its own light comes first.
        const swells = struck
          ? smooth(1.02, 1.09, swell) *
            smooth(1.85, 2.25, struck.wave) *
            smooth(2.9, 2.45, struck.wave)
          : 0;
        let frays = 0;
        if (struck && swells > 0) {
          const uneven =
            0.4 * noise3(nx * 7 + 30, ny * 7, nz * 7) +
            0.34 * noise3(nx * 25, ny * 25 + 9, nz * 25) +
            0.26 * noise3(nx * 70, ny * 70, nz * 70 + 9);
          const nears = 1 - Math.exp(-0.6 * struck.plume(x, y)) + 1.5 * (uneven - 0.5);
          tone = Math.max(tone, swells * 0.92 * smooth(0.12, 1.05, nears));
          frays = swells * smooth(0.85, 1.3, nears);
        }
        if (thick > 0) {
          tone += (fog - tone) * thick;
          r *= 1 - thick;
          g *= 1 - thick;
          b *= 1 - thick;
        }

        // Clouds of water: lit by the Sun above and by the melt below.
        if (clouds) {
          unfold(
            w00 * nx + w01 * ny + w02 * nz,
            w10 * nx + w11 * ny + w12 * nz,
            w20 * nx + w21 * ny + w22 * nz,
          );
          const puff = read(clouds, spot.u, spot.v) + 0.05 * grained(spot.u * 5.1, spot.v * 5.1);
          const cover = smooth(1 - steam, 1.34 - steam, puff + 0.06);
          const rise = cover * (0.5 + 1.1 * puff);
          const lean = Number.isNaN(above)
            ? 0
            : ((rise - lastCloud) * -sx + (rise - (cloud[x] as number)) * sy) * (0.019 / pixel);
          lastCloud = rise;
          cloud[x] = rise;
          clouded = cover;
          marks.cloud[x] = cover;
          marks.shine[x] = (marks.shine[x] as number) * (1 - cover);
          marks.lives[x] = (marks.lives[x] as number) * (1 - cover);
          if (cover > 0) {
            const white =
              lit * cover * (0.66 + 0.5 * (puff - 0.5) + Math.max(-0.42, Math.min(0.5, lean)));
            // What the Sun doesn't reach of them has the light of the sky.
            const shade = cover * smooth(-0.15, 0.35, toSun) * 0.17;
            const low = smooth(0.42, 0, toSun) * smooth(-0.12, 0.1, toSun);
            const keep = 1 - 0.95 * cover;
            r = r * keep + white * (sun[0] + (dusk[0] - sun[0]) * low) + shade * air[0];
            g = g * keep + white * (sun[1] + (dusk[1] - sun[1]) * low) + shade * air[1];
            b = b * keep + white * (sun[2] + (dusk[2] - sun[2]) * low) + shade * air[2];
            // The ground's own light comes through them as a dull red.
            tone *= 1 - (0.62 - 0.3 * now.lantern) * cover;
            if (now.lantern > 0) {
              // By night the melt lights them from below, brightest where they are thin.
              const over = smooth(0.47, 0.66, 1 - raised) * now.lantern;
              const glow =
                cover *
                over *
                (0.36 + 0.34 * (1 - puff) + Math.max(-0.12, Math.min(0.16, 0.3 * lean)));
              tone = Math.max(tone, glow) + 0.25 * Math.min(tone, glow);
            }
          }
        }
        // Air between: blue by day, thickest toward the limb.
        const haze =
          (1 - Math.max(0, boils)) *
          hazy *
          (0.05 + 0.75 * (1 - toward) ** 3.2) *
          smooth(-0.2, 0.4, toSun);
        const h = ((TONES * clamp(tone)) | 0) * 3;
        const holds = 1 - frays;
        // How its light stirs: fog and clouds along the winds, melt in its cracks, and the sea in
        // long low swells.
        const glows = (heat[h] as number) + (heat[h + 1] as number) + (heat[h + 2] as number);
        const fires = glows / (glows + r + g + b + haze + 0.02);
        const eases = smooth(0, 0.3, toward);
        const clouds0 = clouded * (1 - fires);
        const winds = Math.max(thick * fires, clouds0);
        if (wets > 0.5 && winds <= 0.3 && fires <= 0.25) {
          const [across, down] = [nx * 210 + ny * 40, ny * 480 - nx * 150];
          marks.stir[x] = stirring(across, down, 17, 0.17 * eases);
        } else if (winds > 0.3) {
          const [ax, ay, az] = [
            w00 * nx + w01 * ny + w02 * nz,
            w10 * nx + w11 * ny + w12 * nz,
            w20 * nx + w21 * ny + w22 * nz,
          ];
          marks.stir[x] = stirring(
            angle(ax, ay) * 768,
            az * 330,
            clouds0 > thick * fires ? -14 : -24,
            // Not at the pole, where their lines would meet in a star.
            eases *
              smooth(0.02, 0.2, ax * ax + ay * ay) *
              (clouds0 > thick * fires ? 0.3 * clouds0 : 0.62 * winds),
          );
        } else if (fires > 0.25)
          marks.stir[x] = stirring(x, y, 18, 0.78 * smooth(0.25, 0.8, fires));
        light[at] =
          frays * (light[at] as number) + holds * (r + air[0] * haze + (heat[h] as number));
        light[at + 1] =
          frays * (light[at + 1] as number) + holds * (g + air[1] * haze + (heat[h + 1] as number));
        light[at + 2] =
          frays * (light[at + 2] as number) + holds * (b + air[2] * haze + (heat[h + 2] as number));
      }
    },
  };
}
