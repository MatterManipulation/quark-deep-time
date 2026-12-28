/** The characters the backgrounds write: plain words that say when a
 * background stands, and what a mark is. Five art pixels tall, with one more
 * for descenders, one pixel strokes, each as wide as its form needs: most four, M, V, W and Y five, a
 * pixel between letters. */
const GLYPHS: Record<string, readonly string[]> = {
  "0": [".##.", "#..#", "#..#", "#..#", ".##."],
  "1": [".#", "##", ".#", ".#", ".#"],
  "2": [".##.", "#..#", "..#.", ".#..", "####"],
  "3": ["###.", "...#", ".##.", "...#", "###."],
  "4": ["#..#", "#..#", "####", "...#", "...#"],
  "5": ["####", "#...", "###.", "...#", "###."],
  "6": [".##.", "#...", "###.", "#..#", ".##."],
  "7": ["####", "...#", "..#.", ".#..", ".#.."],
  "8": [".##.", "#..#", ".##.", "#..#", ".##."],
  "9": [".##.", "#..#", ".###", "...#", ".##."],
  "-": ["...", "...", "###", "...", "..."],
  "+": ["...", ".#.", "###", ".#.", "..."],
  ".": [".", ".", ".", ".", "#"],
  ",": ["..", "..", "..", ".#", "#."],
  " ": ["..", "..", "..", "..", ".."],
  A: [".##.", "#..#", "####", "#..#", "#..#"],
  B: ["###.", "#..#", "###.", "#..#", "###."],
  C: [".###", "#...", "#...", "#...", ".###"],
  D: ["###.", "#..#", "#..#", "#..#", "###."],
  E: ["####", "#...", "###.", "#...", "####"],
  F: ["####", "#...", "###.", "#...", "#..."],
  G: [".###", "#...", "#.##", "#..#", ".###"],
  H: ["#..#", "#..#", "####", "#..#", "#..#"],
  I: ["###", ".#.", ".#.", ".#.", "###"],
  J: ["..##", "...#", "...#", "#..#", ".##."],
  K: ["#..#", "#.#.", "##..", "#.#.", "#..#"],
  L: ["#...", "#...", "#...", "#...", "####"],
  M: ["#...#", "##.##", "#.#.#", "#...#", "#...#"],
  N: ["#..#", "##.#", "#.##", "#..#", "#..#"],
  O: [".##.", "#..#", "#..#", "#..#", ".##."],
  P: ["###.", "#..#", "###.", "#...", "#..."],
  Q: [".##.", "#..#", "#..#", "#.#.", ".#.#"],
  R: ["###.", "#..#", "###.", "#.#.", "#..#"],
  S: [".###", "#...", ".##.", "...#", "###."],
  T: ["###", ".#.", ".#.", ".#.", ".#."],
  U: ["#..#", "#..#", "#..#", "#..#", ".##."],
  V: ["#...#", "#...#", ".#.#.", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#.#.#", "##.##", "#...#"],
  X: ["#..#", "#..#", ".##.", "#..#", "#..#"],
  Y: ["#...#", ".#.#.", "..#..", "..#..", "..#.."],
  Z: ["####", "...#", ".##.", "#...", "####"],
  a: ["....", "....", ".##.", ".###", "#.##", "...."],
  b: ["#...", "#...", "###.", "#..#", "###.", "...."],
  c: ["....", "....", ".###", "#...", ".###", "...."],
  d: ["...#", "...#", ".###", "#..#", ".###", "...."],
  e: ["....", "....", ".##.", "####", ".###", "...."],
  f: [".##", ".#.", "###", ".#.", ".#.", "..."],
  g: ["....", "....", ".###", "#..#", ".###", "###."],
  h: ["#...", "#...", "###.", "#..#", "#..#", "...."],
  i: ["#", ".", "#", "#", "#", "."],
  j: [".#", "..", ".#", ".#", ".#", "#."],
  k: ["#...", "#...", "#.#.", "##..", "#.#.", "...."],
  l: ["#", "#", "#", "#", "#", "."],
  m: [".....", ".....", "####.", "#.#.#", "#.#.#", "....."],
  n: ["....", "....", "###.", "#..#", "#..#", "...."],
  o: ["....", "....", ".##.", "#..#", ".##.", "...."],
  p: ["....", "....", "###.", "#..#", "###.", "#..."],
  q: ["....", "....", ".###", "#..#", ".###", "...#"],
  r: ["...", "...", "###", "#..", "#..", "..."],
  s: ["....", "....", ".###", ".##.", "###.", "...."],
  t: [".#.", ".#.", "###", ".#.", "..#", "..."],
  u: ["....", "....", "#..#", "#..#", ".###", "...."],
  v: ["...", "...", "#.#", "#.#", ".#.", "..."],
  w: [".....", ".....", "#.#.#", "#.#.#", ".#.#.", "....."],
  x: ["...", "...", "#.#", ".#.", "#.#", "..."],
  y: ["....", "....", "#..#", ".#.#", "..#.", ".#.."],
  z: ["...", "...", "###", ".#.", "###", "..."],
};

/** Where the time goes: `right` art pixels in from the end of the title row's
 * room and `top` from the stage's top, in the title row, where no window
 * goes, clear of the window's buttons off a Mac. */
export const LABEL = { right: 5, top: 2 } as const;

/** Matter's mark at the top centre of the stage, at rest at its largest, in
 * art pixels: `half` its width each side of the centre (140 CSS pixels and
 * its glow, 150), `bottom` how far down it reaches (75), past the 40-pixel
 * title row over the windows. Matter's `markLayout`. */
export const MARK = { half: 19, bottom: 19 } as const;
/** A line of the caption and where it starts, in art pixels. */
export interface CaptionLine {
  text: string;
  x: number;
  y: number;
}

/** Where the time's caption goes on a stage `width` art pixels wide, the
 * title row's room ending at `end`: one line in the title row, ending
 * `LABEL.right` before `end`, when it fits right of Matter's mark; else
 * below the mark, right-aligned, as many words to a line as the stage holds,
 * so the whole caption stays on the stage at any width. `pixel` is how many CSS
 * pixels an art pixel is; the mark and the top are measured in fours. */
export function captionLines(text: string, end: number, width: number, pixel = 4): CaptionLine[] {
  const [half, bottom, top] = [MARK.half, MARK.bottom, LABEL.top].map((size) =>
    Math.ceil((size * 4) / pixel),
  ) as [number, number, number];
  const right = end - LABEL.right;
  const one = paintText(text, 1).width;
  if (right - one >= Math.ceil(width / 2) + half) return [{ text, x: right - one, y: top }];
  const room = right - LABEL.right;
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && paintText(`${last} ${word}`, 1).width <= room)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.map((line, index) => ({
    text: line,
    x: Math.max(0, right - paintText(line, 1).width),
    y: bottom + 2 + index * 7,
  }));
}

/** A small picture placed on a canvas: `words` are packed colors, 0 where clear. */
export interface Sprite {
  x: number;
  y: number;
  width: number;
  height: number;
  words: Uint32Array;
}

/** `text` in one packed `color`, its top-left corner at (`x`, `y`). Unknown
 * characters are spaces. */
export function paintText(text: string, color: number, x = 0, y = 0): Sprite {
  const characters = [...text].map((character) => GLYPHS[character] ?? GLYPHS[" "] ?? []);
  const advances = characters.map((rows) => (rows[0]?.length ?? 0) + 1);
  const width = Math.max(0, advances.reduce((sum, advance) => sum + advance, 0) - 1);
  const height = Math.max(5, ...characters.map((rows) => rows.length));
  const words = new Uint32Array(width * height);
  let left = 0;
  characters.forEach((rows, index) => {
    rows.forEach((row, line) => {
      for (let column = 0; column < row.length; column++)
        if (row[column] === "#") words[line * width + left + column] = color;
    });
    left += advances[index] as number;
  });
  return { x, y, width, height, words };
}
