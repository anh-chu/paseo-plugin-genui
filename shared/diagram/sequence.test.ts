import { describe, expect, it } from "vitest";
import { layoutSequence } from "./layout";
import { parseSequence } from "./sequence";

describe("sequence message layout", () => {
  it.each([
    ["A->>A: 保存当前设备和会话状态", 0],
    ["A->>B: Connect\nB->>B: Save session state", 1],
    ["A->>B: Connect\nA->>A: Save", 0],
  ] as const)(
    "keeps the label and loop on the canvas for %s",
    (source, index) => {
      const { columns, rows, width } = layoutSequence(parseSequence(`sequenceDiagram\n${source}`)!);
      const row = rows.at(-1)!;
      if (row.kind !== "message") throw new Error("Expected a self-message");
      expect(row.self).toBe(true);
      expect(row.width).toBeGreaterThanOrEqual(columns[index].width);
      expect(row.left).toBeGreaterThanOrEqual(0);
      expect(row.left + row.width).toBeLessThanOrEqual(width);
      expect(row.left + row.lineLeft).toBe(columns[index].centerX);
      expect(row.lineLeft + row.lineWidth).toBeLessThanOrEqual(row.width);
    },
  );
});
