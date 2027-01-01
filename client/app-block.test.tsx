import type { PluginTheme } from "@getpaseo/plugin";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, View: "View", Pressable: "Pressable", StyleSheet: {} }));
vi.mock("@getpaseo/plugin/client", () => ({}));
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: "Icon", useToast: () => ({}) }));
vi.mock("@getpaseo/plugin/client/ui", () => ({}));
vi.mock("./loaders", () => ({}));
vi.mock("./render", () => ({}));
vi.mock("./typography", () => ({ Text: "Text", TypographyProvider: "Typography" }));

const { AppBlockView } = await import("./live-ui");

afterEach(() => vi.unstubAllGlobals());

it("keeps the app iframe across equivalent theme snapshots and replaces it for new HTML or colors", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  const remove = vi.fn();
  const createElement = vi.fn(() => ({ style: {}, setAttribute: vi.fn(), remove, srcdoc: "" }));
  vi.stubGlobal("document", { createElement });
  const appendChild = vi.fn();
  const app = (html = "<input>", accent = "#123456") => (
    <AppBlockView html={html} complete theme={{ colors: { accent } } as PluginTheme} platform="web" />
  );
  let view!: TestRenderer.ReactTestRenderer;
  act(() => {
    view = TestRenderer.create(app(), { createNodeMock: () => ({ appendChild }) });
  });
  try {
    expect(appendChild).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i++) act(() => view.update(app()));
    expect(remove).not.toHaveBeenCalled();
    expect(appendChild).toHaveBeenCalledTimes(1);

    act(() => view.update(app("<textarea></textarea>")));
    expect(appendChild).toHaveBeenCalledTimes(2);
    expect(appendChild.mock.lastCall?.[0].srcdoc).toContain("<textarea></textarea>");
    act(() => view.update(app("<textarea></textarea>", "#abcdef")));
    expect(appendChild).toHaveBeenCalledTimes(3);
    expect(appendChild.mock.lastCall?.[0].srcdoc).toContain("--primary:#abcdef");
  } finally {
    act(() => view.unmount());
  }
  expect(remove).toHaveBeenCalledTimes(3);
});
