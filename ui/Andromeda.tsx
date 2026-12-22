import type { BackgroundProps } from "@matter/sdk/window";
import { useEffect, useMemo, useRef } from "react";
import { createAndromeda, PIXEL } from "./andromeda-art.ts";

/** When Matter's window started: the sky starts from today's then. */
const STARTED = Date.now();

/** Andromeda as our night sky shows it, then a billion years an hour, half
 * that through the collision: it comes on, fills the sky as the two galaxies
 * pass and draw each other out into tails, falls back, and they settle into
 * one elliptical that ages; with the time it stands in. */
export function Andromeda({ palette, viewport, titleRow, compact, still, clock }: BackgroundProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  /** Whether any sky has been shown yet. */
  const isUp = useRef(false);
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
        replaces: isUp.current,
      }),
    [palette, width, height, titleRowEnd, compact, clock.ms],
  );
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const { pixels } = sky;
    const image = new ImageData(pixels.data, pixels.width, pixels.height);
    let isSized = false;
    const tick = (now: number) => {
      if (!sky.draw(now, still)) return;
      // Sizing a canvas clears it, so the last sky stays until this one can be put.
      if (!isSized) {
        context.canvas.width = pixels.width;
        context.canvas.height = pixels.height;
      }
      [isSized, isUp.current] = [true, true];
      context.putImageData(image, 0, 0);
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
