import React from "react";
import TestRenderer, { act, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Modal: "Modal",
  Platform: { OS: "web" },
  Pressable: "Pressable",
  Text: "Text",
  View: "View",
  StyleSheet: { hairlineWidth: 1, absoluteFill: {} },
  useWindowDimensions: () => ({ width: 1200, height: 900, fontScale: 1.25 }),
}));
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: () => null }));
vi.mock("../host-scroll", () => ({ ScrollView: "ScrollView" }));
vi.mock("../runtime", () => ({ useUiRuntime: () => ({ theme: { colors: {} }, compact: false }) }));
vi.mock("../markdown", () => ({ MarkdownText: "MarkdownText" }));
vi.mock("../node-renderer", () => ({ RenderNode: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { Diagram } = await import("./diagram");

it.each(["LR", "TD"])("fits a %s diagram to the pop-out and keeps details accessible", (direction) => {
  let renderer!: ReactTestRenderer;
  const mermaid = `flowchart ${direction}\nA --> B --> C --> D --> E --> F --> G --> H`;
  act(() => {
    renderer = TestRenderer.create(<Diagram props={{ mermaid, details: { A: "First node" } }} />);
  });
  const press = (label: string) => {
    act(() => renderer.root.findByProps({ accessibilityLabel: label }).props.onPress());
  };
  press("Expand diagram");
  const modal = renderer.root.findByType("Modal");
  const stage = modal.find((node) => !!node.props.onLayout);
  expect(stage.parent!.props.style.width).toBeGreaterThan(1000);
  const layout = { width: 600, height: 360 };
  act(() => stage.props.onLayout({ nativeEvent: { layout } }));
  const box = () => stage.find((node) => node.props.style?.position === "absolute").props.style;
  const fitted = box();
  expect(fitted.width).toBeLessThanOrEqual(layout.width);
  expect(fitted.height).toBeLessThanOrEqual(layout.height);
  expect(fitted.left * 2 + fitted.width).toBeCloseTo(layout.width);
  expect(fitted.top * 2 + fitted.height).toBeCloseTo(layout.height);

  press("Zoom in");
  expect(box().width).toBeGreaterThan(fitted.width);
  press("Fit to window");
  expect(box()).toEqual(fitted);
  const first = stage.find((node) => node.type === "Pressable" && node.findAllByProps({ children: "A" }).length > 0);
  act(() => first.props.onPress());
  expect(modal.findByProps({ text: "First node" })).toBeDefined();
  press("Close");
  expect(renderer.root.findAllByType("Modal")).toHaveLength(0);
  act(() => renderer.unmount());
});
