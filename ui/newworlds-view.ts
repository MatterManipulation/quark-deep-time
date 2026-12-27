export interface Eye {
  from: { x: number; y: number; z: number };
  /** Where the star is on the stage, and how long the lens is, in pixels. */
  star: { x: number; y: number };
  lens: number;
  /** The way a pixel looks: `on` × `lens` + `right` × how far right of the star it is +
   * `up` × how far above. */
  on: readonly [number, number, number];
  right: readonly [number, number, number];
  up: readonly [number, number, number];
}
export interface Stand {
  /** How far from the star, and how high over the midplane, as an angle. */
  out: number;
  above: number;
  /** How the disc leans on the stage: there is no up out here. */
  roll: number;
  /** Where on the stage the star is, as shares of it. */
  x: number;
  y: number;
}

export function lookFrom(width: number, height: number, { out, above, roll, x, y }: Stand): Eye {
  const [c, s] = [Math.cos(above), Math.sin(above)];
  const [cr, sr] = [Math.cos(roll), Math.sin(roll)];
  return {
    from: { x: out * c, y: 0, z: out * s },
    star: { x: width * x, y: height * y },
    lens: Math.sqrt(width * height) * 0.92,
    on: [-c, 0, -s],
    right: [-s * sr, cr, c * sr],
    up: [-s * cr, -sr, c * cr],
  };
}

/** Where a place in the system is on the stage, and how far off. */
export function seen({ from, star, lens, on, right, up }: Eye, x: number, y: number, z: number) {
  const [dx, dy, dz] = [x - from.x, y - from.y, z - from.z];
  const far = dx * on[0] + dy * on[1] + dz * on[2];
  const by = lens / far;
  return {
    x: star.x + (dx * right[0] + dy * right[1] + dz * right[2]) * by,
    y: star.y - (dx * up[0] + dy * up[1] + dz * up[2]) * by,
    far,
  };
}
