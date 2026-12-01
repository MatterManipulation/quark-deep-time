/** A stage with a side under this many art pixels (600 CSS pixels, where
 * Matter's own page turns compact) is small: a phone's. */
const SMALL = 150;
/** On a small upright stage the middle sits this many widths down, above the
 * foot, where a window's words and its dock lie. */
const RAISED = 0.875;
/** A small stage's half short side, in the scene's units: a desktop's shape,
 * which the scenes are composed in, so no core leaves the stage. */
const HALF_SHORT = 0.6;

/** How a scene lies on a stage of `width` × `height` art pixels. */
export interface Stage {
  /** Where its middle lands. */
  cx: number;
  cy: number;
  /** Art pixels to one of the scene's units. */
  unit: number;
  /** The scene lies on its side: its x runs up the stage. */
  turned: boolean;
  /** The stage is a phone's size. */
  small: boolean;
}

/** How a scene drawn for a wide stage lies on this one: across a desktop's
 * width; on a small stage whole in its short side, and turned a quarter
 * when it stands upright. */
export function stageOf(width: number, height: number): Stage {
  const short = Math.min(width, height);
  const small = short < SMALL;
  const cx = width / 2;
  const cy = middle(width, height);
  if (!small) return { cx, cy, unit: width / 2, turned: false, small };
  const unit = Math.min(Math.max(width, height) / 2, short / 2 / HALF_SHORT);
  return { cx, cy, unit, turned: height > width, small };
}

/** How far down a stage the middle of its picture sits, in art pixels. */
export function middle(width: number, height: number): number {
  const upright = Math.min(width, height) < SMALL && height > width;
  return upright ? Math.min(height / 2, RAISED * width) : height / 2;
}

/** Where a point of the scene lands on the stage, in art pixels. */
export function onStage(stage: Stage, x: number, y: number): [number, number] {
  const { cx, cy, unit, turned } = stage;
  return turned ? [cx - y * unit, cy - x * unit] : [cx + x * unit, cy - y * unit];
}

/** The scene's point at (`px`, `py`) on the stage, in art pixels. */
export function fromStage(stage: Stage, px: number, py: number): [number, number] {
  const { cx, cy, unit, turned } = stage;
  const [x, y] = [(px - cx) / unit, (cy - py) / unit];
  return turned ? [y, -x] : [x, y];
}
