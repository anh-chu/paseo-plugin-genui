// Calendar agenda on narrow widths and the native Select picker on touch.
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

const sheet = vi.fn();
vi.mock("react-native", () => {
  const host = (name: string) =>
    function HostComponent(props: Record<string, unknown>) {
      return React.createElement(name, props);
    };
  return {
    View: host("View"),
    Text: host("Text"),
    Pressable: host("Pressable"),
    ScrollView: host("ScrollView"),
    Image: host("Image"),
    Modal: host("Modal"),
    ActionSheetIOS: { showActionSheetWithOptions: (...args: unknown[]) => sheet(...args) },
    StyleSheet: { hairlineWidth: 1, create: <T,>(styles: T) => styles, flatten: (style: unknown) => style },
    Platform: { OS: "ios", select: (choices: Record<string, unknown>) => choices.ios ?? choices.default },
  };
});
vi.mock("@getpaseo/plugin/client/react-native", () => ({
  Icon: () => null,
  Modal: () => null,
  TextInput: (props: Record<string, unknown>) => React.createElement("TextInput", props),
  copyText: () => undefined,
  useToast: () => ({ show: () => undefined }),
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ ExternalLink: () => null }));
vi.mock("@getpaseo/plugin/client", () => ({ openExternalUrl: () => undefined }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { UiRuntimeContext } = await import("../runtime");
const { Calendar, Chart } = await import("./data");
const { Select } = await import("./inputs");
const { monthAgenda, parseEvents } = await import("../../shared/logic/explain-logic");

const setValue = vi.fn();
function render(element: React.ReactElement, runtime: { compact: boolean; platform: "ios" | "android" | "web" }) {
  const value = {
    setValue,
    theme: { colors: new Proxy({}, { get: () => "#000" }) },
    monoFont: "mono",
    ...runtime,
  } as never;
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(<UiRuntimeContext.Provider value={value}>{element}</UiRuntimeContext.Provider>);
  });
  return renderer;
}
const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAll((n) => (n.type as unknown) === "Text").flatMap((n) => n.children.filter((c): c is string => typeof c === "string"));

describe("monthAgenda", () => {
  it("groups one month's events by day in date order", () => {
    const { events } = parseEvents([
      { date: "2026-05-09", title: "B" },
      { date: "2026-05-02", title: "A" },
      { date: "2026-05-09", title: "C" },
      { date: "2026-06-01", title: "Other month" },
    ] as never);
    expect(monthAgenda(events, { year: 2026, month: 5 }).map((d) => [d.day, d.events.map((e) => e.title)])).toEqual([
      [2, ["A"]],
      [9, ["B", "C"]],
    ]);
  });
});

describe("Calendar", () => {
  const props = { month: "2026-05", events: [{ date: "2026-05-09", title: "Launch" }] } as never;
  it("lists the month's events as an agenda when compact", () => {
    const r = render(<Calendar props={props} />, { compact: true, platform: "ios" });
    expect(texts(r)).toContain("Launch");
    expect(texts(r)).not.toContain("10");
  });
  it("keeps the grid when not compact", () => {
    const r = render(<Calendar props={props} />, { compact: false, platform: "ios" });
    expect(texts(r)).toContain("10");
  });
});

describe("Select", () => {
  const props = { value: { kind: "binding", name: "x", value: "b" }, options: ["a", "b", "c"], label: "Pick" } as never;
  it("opens the iOS action sheet and stores the pick", () => {
    const r = render(<Select props={props} />, { compact: false, platform: "ios" });
    act(() => r.root.findByProps({ accessibilityLabel: "Pick" }).props.onPress());
    const [config, done] = sheet.mock.calls[0]!;
    expect(config.options).toEqual(["a", "b", "c", "Cancel"]);
    done(2);
    expect(setValue).toHaveBeenCalledWith("x", "c");
    done(3);
    expect(setValue).toHaveBeenCalledTimes(1);
  });
  it("renders a native <select> on a compact web view", () => {
    const r = render(<Select props={props} />, { compact: true, platform: "web" });
    const select = r.root.findByType("select" as never);
    expect(select.props.value).toBe("1");
    act(() => select.props.onChange({ target: { value: "0" } }));
    expect(setValue).toHaveBeenLastCalledWith("x", "a");
  });
});

describe("Chart series colors", () => {
  // The mock theme returns the same color for every token, including accent and success.
  function barColors(series: Record<string, unknown>, compact: boolean) {
    const r = render(<Chart props={{ type: "bar", labels: ["A"], series } as never} />, { compact, platform: "ios" });
    const views = r.root.findAll((n) => (n.type as unknown) === "View").map((n) => n.props.style);
    return {
      dots: views.filter((s) => s?.width === 8).map((s) => s.backgroundColor),
      bars: views.filter((s) => s?.height === "100%").map((s) => s.backgroundColor),
    };
  }

  it("distinguishes default series and matches their legend dots on compact screens", () => {
    const { dots, bars } = barColors({ A: [1], B: { values: [2] }, C: { values: [3], tone: "good" } }, true);
    expect(bars).toEqual(["#60A5FA", "#FB923C", "#000"]);
    expect(dots).toEqual(bars);
  });

  it("keeps single series themed and varies shades and tints after the ten base colors", () => {
    expect(barColors({ A: [1] }, false).bars).toEqual(["#000"]);
    const series = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i, [i]]));
    const { bars, dots } = barColors(series, false);
    expect(dots).toEqual(bars);
    expect(new Set(bars.map((c) => c.toLowerCase())).size).toBe(100);
    expect(bars[10]).toBe("#4b81c4");
    expect(bars[20]).toBe("#82b8fb");
    expect(bars[30]).toBe("#5897e5");
  });
});
