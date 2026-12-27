import type { BackgroundProps } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { useEffect, useMemo, useRef } from "react";
import { createGalaxy, PIXEL } from "./galaxy-art.ts";
import { useSettled } from "./settled.ts";
import { createStarfield } from "./starfield.ts";

const SEED = 0x5ca1ab1e;
/** When Matter's window started: the Sun starts from where it really is then. */
const STARTED = Date.now();

/** The Milky Way seen from above its plane, the Sun where it really is today,
 * then a galactic year a day, over the halo's sparse stars and distant
 * galaxies, and the time it stands in. The stars are sized to the screen, so
 * resizing the window only crops them; the Galaxy fits the window. Each tick
 * of the window's clock repaints only what moved a pixel: stars, nebulae and
 * clusters, the Sun, the time as it turns, and glimmering stars; every eight
 * seconds the arms and bar, as far as they turned. */
export function GalacticYear({
  palette,
  viewport,
  titleRow,
  compact,
  still,
  clock,
}: BackgroundProps) {
  const starCanvas = useRef<HTMLCanvasElement>(null);
  const galaxyCanvas = useRef<HTMLCanvasElement>(null);
  const { size, changed } = useSettled(viewport, compact, titleRow.right);
  const titleRowEnd = size.end;
  const width = Math.ceil(size.width / PIXEL);
  const height = Math.ceil(size.height / PIXEL);
  // Both canvases centered on the stage, on one grid of art pixels.
  const left = Math.floor((size.width - width * PIXEL) / 2);
  const top = Math.floor((size.height - height * PIXEL) / 2);
  const skyWidth = Math.max(width, Math.ceil(window.screen.width / PIXEL));
  const skyHeight = Math.max(height, Math.ceil(window.screen.height / PIXEL));
  const stars = useMemo(
    () =>
      createStarfield(palette, skyWidth, skyHeight, {
        seed: SEED,
        sparsity: 420,
        galaxies: Math.round((skyWidth * skyHeight) / 2600),
      }),
    [palette, skyWidth, skyHeight],
  );
  const galaxy = useMemo(
    () =>
      createGalaxy({
        palette,
        width,
        height,
        started: STARTED,
        titleRowEnd,
        compact,
        tickMs: clock.ms,
      }),
    [palette, width, height, titleRowEnd, compact, clock.ms],
  );
  useEffect(() => {
    if (starCanvas.current) pixelArt.paint(starCanvas.current, stars.pixels);
  }, [stars]);
  useEffect(() => {
    const starContext = starCanvas.current?.getContext("2d");
    const context = galaxyCanvas.current?.getContext("2d");
    if (!starContext || !context) return;
    const { pixels } = galaxy;
    context.canvas.width = pixels.width;
    context.canvas.height = pixels.height;
    const image = new ImageData(pixels.data, pixels.width, pixels.height);
    let shown = Number.NaN;
    const tick = (now: number) => {
      if (now === shown) return;
      const changed = galaxy.draw(now);
      // Sizing the canvas cleared it, so the first frame puts it whole.
      if (Number.isNaN(shown)) context.putImageData(image, 0, 0);
      else
        for (const { x, y, width, height } of changed)
          context.putImageData(image, 0, 0, x, y, width, height);
      shown = now;
      if (still) return;
      for (const { x, y, color } of stars.glimmer(now)) {
        starContext.fillStyle = `rgb(${color.join(" ")})`;
        starContext.fillRect(x, y, 1, 1);
      }
    };
    tick(clock.now());
    if (still) return;
    return clock.subscribe(tick);
  }, [stars, galaxy, still, clock]);
  return (
    <div className="deep-time-stage" aria-hidden="true">
      <canvas
        ref={starCanvas}
        style={{
          left: left + Math.floor((width - skyWidth) / 2) * PIXEL,
          top: top + Math.floor((height - skyHeight) / 2) * PIXEL,
          width: skyWidth * PIXEL,
          height: skyHeight * PIXEL,
        }}
      />
      <canvas
        ref={galaxyCanvas}
        style={{
          objectFit: "cover",
          ...(changed
            ? { inset: 0, width: "100%", height: "100%" }
            : { left, top, width: width * PIXEL, height: height * PIXEL }),
        }}
      />
    </div>
  );
}
