import { expect, test } from "vitest";
import { collisionLabel } from "../ui/andromeda-model.ts";
import { galacticLabel } from "../ui/galaxy-model.ts";
import { captionLines, MARK, paintText } from "../ui/glyphs.ts";

const captions = [
  "Today",
  "In 100 million years",
  collisionLabel(4.5),
  collisionLabel(13.8),
  collisionLabel(23.9),
];

test("captions are sentence case, and the pixel face keeps lowercase letters", () => {
  expect(galacticLabel(1)).toBe("In 1 million years");
  expect(collisionLabel(1)).toBe("In 1 billion years");
  const lowercase = paintText("abcdefghijklmnopqrstuvwxyz", 1);
  const capitals = paintText("ABCDEFGHIJKLMNOPQRSTUVWXYZ", 1);
  expect(lowercase.words.some((ink) => ink !== 0)).toBe(true);
  expect(lowercase.words).not.toEqual(capitals.words);
});

test("the time's caption stays whole inside the stage at any width, clear of Matter's mark", () => {
  // Stages in art pixels: 360 px, half a laptop's, a laptop's, a wide screen's.
  for (const width of [90, 180, 360, 640])
    for (const text of captions) {
      const lines = captionLines(text, width, width);
      expect(lines.map((line) => line.text).join(" "), `${text} at ${width}`).toBe(text);
      for (const line of lines) {
        const wide = paintText(line.text, 1).width;
        expect(line.x, `${line.text} at ${width}`).toBeGreaterThanOrEqual(0);
        expect(line.x + wide, `${line.text} at ${width}`).toBeLessThanOrEqual(width);
        // Beside Matter's mark, it stays right of it.
        if (line.y < MARK.bottom)
          expect(line.x, `${line.text} at ${width}`).toBeGreaterThanOrEqual(
            Math.ceil(width / 2) + MARK.half,
          );
      }
    }
});

test("where the title row holds it, the caption is one line there, as before", () => {
  const [line, ...rest] = captionLines("In 100 million years", 360, 360);
  expect(rest).toEqual([]);
  expect(line?.y).toBe(2);
});
