import type { BackgroundProps } from "@matter/sdk/window";
import { useEffect, useMemo, useRef } from "react";
import { createAndromeda, PIXEL } from "./andromeda-art.ts";
import { useSettled } from "./settled.ts";
import { soon } from "./soon.ts";

/** How often the sky moves on with motion reduced, in milliseconds: Matter's clock
 * takes no steps then. */
const MOVES_ON = 10 * 60_000;

/** Andromeda by the computer's clock: as our night sky shows it at four in the
 * morning, then coming on through the day until it fills the sky. At about five the
 * two galaxies pass and draw each other out into tails; in the evening they fall
 * back and settle into one elliptical, which ages through the night; with the time
 * it stands in. */
export function Andromeda({ palette, viewport, titleRow, compact, still, clock }: BackgroundProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { size, changed } = useSettled(viewport, compact, titleRow.right);
  const titleRowEnd = size.end;
  const width = Math.ceil(size.width / PIXEL);
  const height = Math.ceil(size.height / PIXEL);
  const left = Math.floor((size.width - width * PIXEL) / 2);
  const top = Math.floor((size.height - height * PIXEL) / 2);
  const sky = useMemo(
    () => createAndromeda({ palette, width, height, titleRowEnd, compact, tickMs: clock.ms }),
    [palette, width, height, titleRowEnd, compact, clock.ms],
  );
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const { pixels } = sky;
    const image = new ImageData(pixels.data, pixels.width, pixels.height);
    let isSized = false;
    const put = () => {
      // Sizing a canvas clears it, so the last sky stays until this one can be put.
      if (!isSized) {
        context.canvas.width = pixels.width;
        context.canvas.height = pixels.height;
      }
      isSized = true;
      context.putImageData(image, 0, 0);
    };
    if (still) {
      // The next sky is worked out a little at a time, and put once it is whole.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const work = (now: number) => {
        if (sky.prepare(now)) {
          timer = setTimeout(work, 0, now);
          return;
        }
        sky.draw(now, true);
        put();
        timer = setTimeout(() => work(clock.now()), MOVES_ON);
      };
      work(clock.now());
      return () => clearTimeout(timer);
    }
    const tick = (now: number) => {
      if (sky.draw(now)) put();
    };
    // The canvas keeps the sky before this one until this one's first is ready.
    const opened = clock.now();
    let stop: (() => void) | undefined;
    const prepare = () => {
      if (sky.prepare(opened, true)) {
        stop = soon(prepare);
        return;
      }
      tick(clock.now());
      stop = clock.subscribe(tick);
    };
    prepare();
    return () => stop?.();
  }, [sky, still, clock]);
  return (
    <div className="deep-time-stage" aria-hidden="true">
      <canvas
        ref={canvas}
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
