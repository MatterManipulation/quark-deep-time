import type { BackgroundProps, ThemePalette } from "@matter/sdk/window";
import type { pixelArt } from "@matter/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { quietScene } from "./quiet-scene.ts";
import { SMALL_PIXEL, smallStage } from "./small-stage.ts";

/** A whole stage painted as one picture, which may follow the time of day. */
export interface Scene {
  pixels: pixelArt.Pixels;
  /** Does a few milliseconds of what the first `draw` would have to do at once, and says
   * whether there is more. For a scene that takes long to make. */
  prepare?(tick: number): boolean;
  /** Paints the scene at a tick, any integer, and says whether anything changed.
   * `still` holds everything but the light. */
  draw(tick: number, still?: boolean): boolean;
}

/** Makes a scene in a theme for a stage of `width` × `height` art pixels. `hourAt`
 * tells a tick's time of day where the computer is, 0 to 24. */
type MakeScene = (
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
) => Scene;

/** CSS pixels per art pixel. */
const PIXEL = 3;

/** How long a new size holds before the scene is made again for it, in milliseconds. */
const SETTLES = 200;
/** How often the light moves on with motion reduced, in milliseconds: Matter's clock
 * takes no steps then. */
const MOVES_ON = 10 * 60_000;

/** The size a scene is made for: the stage's, once it has stopped changing. On a phone
 * the keyboard only covers the scene's foot. */
function useSettled(viewport: BackgroundProps["viewport"], compact: boolean) {
  const { width, height } = viewport;
  const [size, setSize] = useState({ width, height });
  const covered = compact && width === size.width && height < size.height;
  const changed = !covered && (width !== size.width || height !== size.height);
  useEffect(() => {
    if (!changed) return;
    const timer = setTimeout(() => setSize({ width, height }), SETTLES);
    return () => clearTimeout(timer);
  }, [changed, width, height]);
  return { size, changed };
}

/** A background that shows the scene `make` makes, a module's own function, sized to
 * the window. It is painted when the scene says it changed; with motion reduced, only
 * as its light does. */
export function SceneStage({
  make,
  palette,
  viewport,
  compact,
  still,
  clock,
}: BackgroundProps & { make: MakeScene }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { size, changed } = useSettled(viewport, compact);
  const small = smallStage(size);
  const pixel = small ? SMALL_PIXEL : PIXEL;
  const width = Math.ceil(size.width / pixel);
  const height = Math.ceil(size.height / pixel);
  const { ms } = clock;
  const scene = useMemo(() => {
    const made = make(palette, width, height, small, (tick) => {
      const time = new Date(tick * ms);
      return time.getHours() + time.getMinutes() / 60;
    });
    return small ? quietScene(made, palette) : made;
  }, [make, palette, width, height, small, ms]);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const { pixels } = scene;
    const show = () => {
      context.canvas.width = pixels.width;
      context.canvas.height = pixels.height;
      const image = new ImageData(pixels.data, pixels.width, pixels.height);
      // Sizing the canvas clears it, so what the scene holds is shown again, changed or not.
      scene.draw(clock.now(), still);
      context.putImageData(image, 0, 0);
      const paint = (now: number) => {
        if (scene.draw(now, still)) context.putImageData(image, 0, 0);
      };
      if (!still) return clock.subscribe(paint);
      const timer = setInterval(() => paint(clock.now()), MOVES_ON);
      return () => clearInterval(timer);
    };
    // The canvas keeps the scene before this one until this one is ready.
    let stop: (() => void) | undefined;
    const prepare = () => {
      if (!scene.prepare?.(clock.now())) {
        stop = show();
        return;
      }
      const timer = setTimeout(prepare);
      stop = () => clearTimeout(timer);
    };
    prepare();
    return () => stop?.();
  }, [scene, still, clock]);
  return (
    <div className="deep-time-stage" aria-hidden="true">
      <canvas
        ref={canvas}
        // While the window is being resized, the scene it had is stretched to cover it.
        style={
          changed
            ? { inset: 0, width: "100%", height: "100%", objectFit: "cover" }
            : { left: 0, top: 0, width: width * pixel, height: height * pixel }
        }
      />
    </div>
  );
}
