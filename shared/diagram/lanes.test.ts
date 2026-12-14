import { expect, it } from "vitest";
import { parseFlowchart } from "./flowchart";
import { layoutFlowchart } from "./layout";

it.each(["TD", "TB", "BT", "LR", "RL"])("keeps the bypass outside nodes and inside the %s canvas", (dir) => {
  const chart = parseFlowchart(`flowchart ${dir}
    A --> B
    B --> C
    C --> D
    A --> D`)!;
  const { nodes, edges, width, height } = layoutFlowchart(chart);
  const bypass = edges.find((e) => e.from === "A" && e.to === "D")!;
  const expected = { TD: "down", TB: "down", BT: "up", LR: "right", RL: "left" };
  expect(bypass.arrowAt?.direction).toBe(expected[dir as keyof typeof expected]);
  const lane = bypass.segments[2];
  if (dir === "LR" || dir === "RL") {
    expect(lane.y).toBeGreaterThan(Math.max(...nodes.map((n) => n.y + n.height)));
    expect(lane.y + lane.height).toBeLessThanOrEqual(height);
  } else {
    expect(lane.x).toBeGreaterThan(Math.max(...nodes.map((n) => n.x + n.width)));
    expect(lane.x + lane.width).toBeLessThanOrEqual(width);
  }
});
