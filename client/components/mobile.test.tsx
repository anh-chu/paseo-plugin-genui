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
const openUrl = vi.fn();
const rpc = { pullRequest: vi.fn() };
vi.mock("@getpaseo/plugin/client", () => ({ openExternalUrl: (...args: unknown[]) => openUrl(...args) }));
vi.mock("../loaders", () => ({ useProjectRpc: () => rpc }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { UiRuntimeContext } = await import("../runtime");
const { Calendar } = await import("./data");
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

describe("compact card layout", () => {
  it.each([true, false])("wraps only horizontal rows (compact=%s)", async (compact) => {
    const { Row } = await import("./layout");
    const { registerRenderers } = await import("../node-renderer");
    const { Badge } = await import("./content");
    registerRenderers({ Badge } as never, () => null);
    const children = ["Passing", "Failing", "Pending"].map((text) => ({
      kind: "node", type: "Badge", key: text, props: { text },
    }));
    const r = render(<Row props={{ children } as never} />, { compact, platform: "ios" });
    const style = r.root.findByType("View" as never).props.style;
    expect(style.flexDirection).toBe(compact ? "column" : "row");
    expect(style.flexWrap).toBe(compact ? "nowrap" : "wrap");
    expect(texts(r)).toEqual(["Passing", "Failing", "Pending"]);
  });

  it.each(["Open", "Draft", "Merged", "Closed"])("links the whole %s card", async (label) => {
    const { PullRequest } = await import("./project");
    const url = "https://github.com/acme/worker/pull/142";
    const title = "Open files on mobile and let users choose the workspace viewer for local images";
    rpc.pullRequest.mockResolvedValueOnce({
      ok: true,
      pullRequest: {
        state: label.toLowerCase(), number: 142, title, url, headRef: "feature", baseRef: "main",
        checks: { passed: 0, failed: 0, pending: 0 }, review: { state: "changes_requested" },
      },
    });
    const r = render(<PullRequest props={{}} />, { compact: true, platform: "ios" });
    await act(async () => {});
    const card = r.root.findByType("Pressable" as never);
    expect(card.props.accessibilityRole).toBe("link");
    expect(texts(r)).toEqual(expect.arrayContaining([label, title, "No checks", "Changes requested"]));
    openUrl.mockClear();
    card.props.onPress();
    expect(openUrl).toHaveBeenCalledExactlyOnceWith(url);
  });
});
