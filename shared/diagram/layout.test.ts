import { describe, expect, it } from "vitest";
import { parseFlowchart } from "./flowchart";
import { layoutFlowchart } from "./layout";

function draw(source: string) {
  const chart = parseFlowchart(source);
  if (!chart) throw new Error("Expected a flowchart");
  expect(chart.skipped).toEqual([]);
  const layout = layoutFlowchart(chart);
  for (const edge of layout.edges) {
    for (const segment of edge.segments) {
      const context = `${edge.from} -> ${edge.to}`;
      expect(segment.x, context).toBeGreaterThanOrEqual(0);
      expect(segment.y, context).toBeGreaterThanOrEqual(0);
      expect(segment.x + segment.width, context).toBeLessThanOrEqual(layout.width);
      expect(segment.y + segment.height, context).toBeLessThanOrEqual(layout.height);
    }
  }
  return layout;
}

describe("flowchart lane routing", () => {
  it("keeps the chat diagram's four long edges close to the node band", () => {
    const layout = draw(`flowchart TD
 A[用户] --> B[Chat Client]
 B --> C[Application server]
 P[UI 组件协议与提示词] --> C
 C --> D[LLM Provider]
 D --> E[Streaming Response]
 E --> B
 B --> F[Message Parser]
 F --> G[Markdown Renderer]
 F --> H[UI Runtime]
 H --> I[组件库]
 I --> J[交互事件]
 J -->|本地计算| H
 J -->|提交结果| C`);
    expect(layout.nodes).toHaveLength(11);
    expect(layout.edges).toHaveLength(13);
    const right = Math.max(...layout.nodes.map((node) => node.x + node.width));
    const lanes = layout.edges
      .filter((edge) => edge.segments.length === 5)
      .map((edge) => edge.segments[2].x)
      .sort((a, b) => a - b);
    expect(new Set(lanes).size).toBe(4);
    expect(lanes[0]).toBeGreaterThan(right);
    expect(lanes[0] - right).toBeLessThanOrEqual(lanes[1] - lanes[0]);
  });

  it.each([
    ["TD", "down", "up"],
    ["TB", "down", "up"],
    ["BT", "up", "down"],
    ["LR", "right", "left"],
    ["RL", "left", "right"],
  ])("routes %s skips and returns into the facing side of the target", (dir, forward, backward) => {
    const layout = draw(`flowchart ${dir}\n A --> B\n B --> C\n A --> C\n C --> A`);
    expect(layout.edges).toHaveLength(4);
    for (const [index, direction] of [[2, forward], [3, backward]] as const) {
      const edge = layout.edges[index];
      const target = layout.nodes.find((node) => node.id === edge.to)!;
      expect(edge.segments).toHaveLength(5);
      expect(edge.arrowAt).toEqual({
        direction,
        x: target.x + (direction === "left" ? target.width : direction === "right" ? 0 : target.width / 2),
        y: target.y + (direction === "up" ? target.height : direction === "down" ? 0 : target.height / 2),
      });
    }
  });

  it("leaves space for a wide shortcut label next to the middle node", () => {
    const layout = draw(`flowchart TD
 A --> B
 B --> C
 A -->|a reasonably long shortcut label| C`);
    const label = layout.edges[2].labelAt!;
    const middle = layout.nodes.find((node) => node.id === "B")!;
    expect(label.x - label.width / 2).toBeGreaterThan(middle.x + middle.width);
    expect(label.x + label.width / 2).toBeLessThanOrEqual(layout.width);
  });

  it.each(["BT", "RL"])("turns clear of a larger %s sibling on both exits and entries", (dir) => {
    const layout = draw(`flowchart ${dir}
 A --> B
 B --> C
 C --> D
 A --> D
 D --> A
 X[wide sibling<br>line2<br>line3<br>line4] --> B`);
    const sibling = layout.nodes.find((node) => node.id === "X")!;
    const bypasses = layout.edges.filter((edge) => edge.segments.length === 5);
    expect(bypasses).toHaveLength(2);
    for (const edge of bypasses) {
      for (const s of edge.segments) {
        const intersects =
          s.x < sibling.x + sibling.width &&
          s.x + s.width > sibling.x &&
          s.y < sibling.y + sibling.height &&
          s.y + s.height > sibling.y;
        expect(intersects, `${edge.from} -> ${edge.to}`).toBe(false);
      }
    }
  });
});
