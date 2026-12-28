import type { BackgroundProps } from "@matter/sdk/window";
import { useEffect, useState } from "react";

/** How long a new size holds before a picture is made again for it, in milliseconds. */
const SETTLES = 200;

/** The size a picture is made for: the stage's, once it has stopped changing, and with it
 * where the title row's room ends. On a phone the keyboard only covers the picture's foot. */
export function useSettled(viewport: BackgroundProps["viewport"], compact: boolean, end = 0) {
  const { width, height } = viewport;
  const [size, setSize] = useState({ width, height, end });
  const covered = compact && width === size.width && height < size.height;
  const changed = !covered && (width !== size.width || height !== size.height || end !== size.end);
  useEffect(() => {
    if (!changed) return;
    const timer = setTimeout(() => setSize({ width, height, end }), SETTLES);
    return () => clearTimeout(timer);
  }, [changed, width, height, end]);
  return { size, changed };
}
