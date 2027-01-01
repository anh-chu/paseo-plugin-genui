import React from "react";
import TestRenderer, { act, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { RepairNotice } from "./repair-notice";

vi.mock("react-native", () => ({
  View: "View", Pressable: "Pressable", Text: "Text", StyleSheet: {}, Platform: { OS: "ios" },
}));
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: () => null, TextInput: "TextInput" }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("keeps the request collapsed until expanded and shows its exact text", () => {
  const text = "[genui] **diagnostic**\n```ui\nBroken()\n```";
  const props = { item: { data: { text } }, theme: { colors: {} }, layout: { platform: "ios" } };
  let view!: ReactTestRenderer;
  act(() => { view = TestRenderer.create(<RepairNotice {...(props as any)} />); });
  const button = () => view.root.findByProps({ accessibilityRole: "button" });
  const press = () => act(() => button().props.onPress());
  expect(button().props["aria-expanded"]).toBe(false);
  expect(JSON.stringify(view.toJSON())).toContain("Generative UI requested a fix");
  expect(view.root.findAllByProps({ selectable: true })).toHaveLength(0);
  press();
  expect(button().props["aria-expanded"]).toBe(true);
  expect(view.root.findByProps({ selectable: true }).props.children).toBe(text);
  press();
  expect(button().props["aria-expanded"]).toBe(false);
  expect(view.root.findAllByProps({ selectable: true })).toHaveLength(0);
  act(() => view.unmount());
});
