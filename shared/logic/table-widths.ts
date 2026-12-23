import { parseInline } from "../diagram/markdown";
import { asRecord, isNode, text } from "./values";

/**
 * Column widths proportional to content.
 * Each column's grow weight is the average length of its cell text (longest line per cell; the first column,
 * usually row labels, uses its longest cell), never less than the header's longest word, clamped so no column grows more than 3x the narrowest one. Every column keeps a minimum
 * width; when the table is wider than its container it still scrolls horizontally.
 * (Average rather than longest: one long cell would otherwise starve every other column.)
 */
export const COL_MIN = 96;
const COL_RATIO_MAX = 3;
const NODE_DEFAULT_WIDTH = 8;
const BADGE_CHROME = 3;

function isWideCodePoint(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0x303e) ||
    (cp >= 0x3040 && cp <= 0x33ff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0xa960 && cp <= 0xa97f) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  );
}

function displayWidth(value: string): number {
  let width = 0;
  for (const ch of value) {
    width += isWideCodePoint(ch.codePointAt(0)!) ? 2 : 1;
  }
  return width;
}

function visibleMaxLineLength(value: string): number {
  let max = 0;
  let current = 0;
  for (const span of parseInline(value)) {
    const lines = span.text.split("\n");
    current += displayWidth(lines[0]!);
    for (let i = 1; i < lines.length; i += 1) {
      if (current > max) max = current;
      current = displayWidth(lines[i]!);
    }
  }
  return Math.max(max, current);
}
function partLength(value: unknown): number {
  if (isNode(value)) {
    if (value.type === "Badge") {
      // Badge renders literal plain text, not InlineMarkdown.
      const labelWidth = Math.max(0, ...text(value.props.text).split("\n").map(displayWidth));
      return labelWidth > 0 ? labelWidth + BADGE_CHROME : 4;
    }
    return NODE_DEFAULT_WIDTH;
  }
  return visibleMaxLineLength(text(value));
}
function cellLength(value: unknown): number {
  if (Array.isArray(value)) {
    let total = 0;
    for (const part of value) {
      const len = partLength(part);
      if (len > 0) {
        if (total > 0) total += 1;
        total += len;
      }
    }
    return Math.max(total, 1);
  }
  return Math.max(partLength(value), 1);
}
export function columnWeights(columns: string[], rows: readonly unknown[]): number[] {
  const raw = columns.map((col, i) => {
    const lengths: number[] = [];
    for (const row of rows) {
      const rec = asRecord(row as never);
      const cell = Array.isArray(row) ? row[i] : rec ? rec[col] : i === 0 ? row : undefined;
      lengths.push(cell === undefined || cell === null ? 0 : cellLength(cell));
    }
    const mean = lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0;
    // The first column usually names the row: size it by its longest cell so labels stay on one line.
    const body = i === 0 && lengths.length ? Math.max(...lengths) : mean;
    // Headers may wrap, so only their longest word sets a floor (a long header over short values stays narrow).
    const headerWord = Math.max(0, ...col.split(/\s+/).map(displayWidth));
    return Math.max(4, headerWord, body);
  });
  const floor = Math.min(...raw);
  return raw.map((w) => Math.min(w, floor * COL_RATIO_MAX));
}

/** Pixel widths from weights: proportional share of `total`, never below COL_MIN (columns under the minimum are fixed and the rest re-shared). */
export function columnWidths(weights: number[], total: number): number[] {
  const widths = weights.map(() => 0);
  let free = weights.map((_, i) => i);
  let room = total;
  for (let guard = 0; guard < weights.length + 1; guard++) {
    const sum = free.reduce((a, i) => a + weights[i]!, 0) || 1;
    const small = free.filter((i) => (room * weights[i]!) / sum < COL_MIN);
    if (small.length === 0) {
      for (const i of free) widths[i] = (room * weights[i]!) / sum;
      break;
    }
    for (const i of small) widths[i] = COL_MIN;
    room -= small.length * COL_MIN;
    free = free.filter((i) => !small.includes(i));
    if (free.length === 0) break;
  }
  return widths.map((w) => Math.floor(w));
}
