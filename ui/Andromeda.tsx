import type { BackgroundProps } from "@matter/sdk/window";
import { useEffect, useMemo, useRef } from "react";
import { createAndromeda, PIXEL } from "./andromeda-art.ts";

/** When Matter's window started: the sky starts from today's then. */
const STARTED = Date.now();

/** Andromeda as our night sky shows it, then a billion years an hour, half
 * that through the collision: it
 * comes on, fills the sky as the two galaxies pass, swings out and falls back
 * in two bright cores, and they settle into one elliptical that ages; with
 * the time it stands in. The view widens as it comes, so it always fills the
 * stage. Each tick of the window's clock repaints a share of the scene and
 * whatever twinkled, moved or turned. */
export function Andromeda({ palette, viewport, titleRow, compact, still, clock }: BackgroundProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const titleRowEnd = titleRow.right;
  const width = Math.ceil(viewport.width / PIXEL);
  const height = Math.ceil(viewport.height / PIXEL);
  const left = Math.floor((viewport.width - width * PIXEL) / 2);
  const top = Math.floor((viewport.height - height * PIXEL) / 2);
  const sky = useMemo(
    () =>
      createAndromeda({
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
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const { pixels } = sky;
    context.canvas.width = pixels.width;
    context.canvas.height = pixels.height;
    const image = new ImageData(pixels.data, pixels.width, pixels.height);
    let shown = Number.NaN;
    const tick = (now: number) => {
      if (now === shown) return;
      const changed = sky.draw(now);
      // Sizing the canvas cleared it, so the first frame puts it whole.
      if (Number.isNaN(shown)) context.putImageData(image, 0, 0);
      else
        for (const { x, y, width, height } of changed)
          context.putImageData(image, 0, 0, x, y, width, height);
      shown = now;
    };
    tick(clock.now());
    if (still) return;
    return clock.subscribe(tick);
  }, [sky, still, clock]);
  return (
    <div className="deep-time-stage" aria-hidden="true">
      <canvas ref={canvas} style={{ left, top, width: width * PIXEL, height: height * PIXEL }} />
    </div>
  );
}
