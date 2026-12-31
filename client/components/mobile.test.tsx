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
  Icon: (props: Record<string, unknown>) => React.createElement("Icon", props),
  Modal: () => null,
  TextInput: (props: Record<string, unknown>) => React.createElement("TextInput", props),
  copyText: () => undefined,
  useToast: () => ({ show: () => undefined }),
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ ExternalLink: () => null }));
vi.mock("@getpaseo/plugin/client", () => ({ openExternalUrl: () => undefined }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { UiRuntimeContext } = await import("../runtime");
const { Calendar } = await import("./data");
const { Other } = await import("./feedback");
const { Button, ButtonGroup, Choice, FollowUps, Form, Select, Swatches } = await import("./inputs");
const { Decision, Plan } = await import("./widgets");
const { monthAgenda, parseEvents } = await import("../../shared/logic/explain-logic");

const setValue = vi.fn();
function render(element: React.ReactElement, runtime: { compact: boolean; platform: "ios" | "android" | "web" }) {
  const value = {
    setValue,
    run: async () => undefined,
    queued: () => null,
    setQueued: () => undefined,
    queue: [],
    answer: null,
    dismiss: () => undefined,
    superseded: false,
    agentId: null,
    blockKey: "test-block",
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

describe("narrow button and pick-list wrapping", () => {
  const longLabel = "1. Build Slice 1A now (lib/ade-bot-bus + bin/ade-bot-bus + systemd/NixOS)";

  it("caps Button inside ButtonGroup, keeps short buttons unsized, and protects leading icons", () => {
    const buttons = [
      {
        key: "b1",
        type: "Button" as const,
        props: { label: longLabel, icon: "code", variant: "primary" },
        element: <Button props={{ label: longLabel, icon: "code", variant: "primary" }} />,
      },
      {
        key: "b2",
        type: "Button" as const,
        props: { label: "Cancel" },
        element: <Button props={{ label: "Cancel" }} />,
      },
    ];
    const r = render(<ButtonGroup buttons={buttons} />, { compact: true, platform: "android" });
    const views = r.root.findAllByType("View" as never);
    expect(views[0]!.props.style.minWidth).toBe(0);
    expect(views[0]!.props.style.maxWidth).toBe("100%");
    expect(views[1]!.props.style.minWidth).toBe(0);
    expect(views[1]!.props.style.maxWidth).toBe("100%");
    expect(views[1]!.props.style.flexWrap).toBe("wrap");

    const pressables = r.root.findAllByType("Pressable" as never);
    expect(pressables).toHaveLength(2);
    for (const p of pressables) {
      expect(p.props.style.maxWidth).toBe("100%");
      expect(p.props.style.minWidth).toBe(0);
      expect(p.props.style.width).toBeUndefined();
      const label = p.findByType("Text" as never);
      expect(label.props.style.flexShrink).toBe(1);
      expect(label.props.style.minWidth).toBe(0);
    }

    const iconWrapper = pressables[0]!.findByType("View" as never);
    expect(iconWrapper.props.style.flexShrink).toBe(0);
    expect(iconWrapper.findByType("Icon" as never)).toBeTruthy();
  });

  it("caps FollowUps prompts with a rounded radius safe for multi-line wrapping", () => {
    const prompts = ["Show details", longLabel];
    const r = render(<FollowUps props={{ prompts }} />, { compact: true, platform: "ios" });
    const pressables = r.root.findAllByType("Pressable" as never);
    expect(pressables).toHaveLength(2);
    for (const p of pressables) {
      expect(p.props.style.maxWidth).toBe("100%");
      expect(p.props.style.minWidth).toBe(0);
      expect(p.props.style.width).toBeUndefined();
      expect(p.props.style.borderRadius).toBeLessThanOrEqual(16);
      const label = p.findByType("Text" as never);
      expect(label.props.style.flexShrink).toBe(1);
      expect(label.props.style.minWidth).toBe(0);
    }
  });

  it("caps Other and wraps SmallButton actions when opened", () => {
    const r = render(<Other props={{ label: longLabel }} />, { compact: true, platform: "android" });
    const closed = r.root.findByType("Pressable" as never);
    expect(closed.props.style.maxWidth).toBe("100%");
    expect(closed.props.style.minWidth).toBe(0);
    expect(closed.props.style.width).toBeUndefined();
    expect(closed.findByType("Text" as never).props.style.flexShrink).toBe(1);
    expect(closed.findByType("Text" as never).props.style.minWidth).toBe(0);

    act(() => closed.props.onPress());
    const smallButtons = r.root.findAllByType("Pressable" as never);
    expect(smallButtons).toHaveLength(3);
    for (const btn of smallButtons) {
      expect(btn.props.style.maxWidth).toBe("100%");
      expect(btn.props.style.minWidth).toBe(0);
      const label = btn.findByType("Text" as never);
      expect(label.props.style.flexShrink).toBe(1);
      expect(label.props.style.minWidth).toBe(0);
    }
    const views = r.root.findAllByType("View" as never);
    const actionRow = views[views.length - 1]!;
    expect(actionRow.props.style.flexWrap).toBe("wrap");
    expect(actionRow.props.style.maxWidth).toBe("100%");
  });

  it("wraps Form submit, Plan submit, Decision button, Choice pills, and Swatches", () => {
    const form = render(<Form props={{ children: [], submit: longLabel }} />, { compact: true, platform: "ios" });
    const formSubmit = form.root.findAllByType("Pressable" as never)[0]!;
    expect(formSubmit.props.style.maxWidth).toBe("100%");
    expect(formSubmit.props.style.minWidth).toBe(0);
    expect(formSubmit.findByType("Text" as never).props.style.flexShrink).toBe(1);
    expect(formSubmit.findByType("Text" as never).props.style.minWidth).toBe(0);

    const plan = render(
      <Plan props={{ steps: [{ title: "First step" }], submit: longLabel }} />,
      { compact: true, platform: "android" },
    );
    const planPressables = plan.root.findAllByType("Pressable" as never);
    const planSubmit = planPressables[planPressables.length - 1]!;
    expect(planSubmit.props.style.maxWidth).toBe("100%");
    expect(planSubmit.props.style.minWidth).toBe(0);
    expect(planSubmit.findByType("Text" as never).props.style.flexShrink).toBe(1);
    expect(planSubmit.findByType("Text" as never).props.style.minWidth).toBe(0);

    const decision = render(
      <Decision
        props={{
          options: [{ name: longLabel, scores: [5] }],
          criteria: ["Fit"],
        }}
      />,
      { compact: true, platform: "android" },
    );
    const decisionBtn = decision.root.findAllByType("Pressable" as never).find((p) =>
      p.findAllByType("Text" as never).some((t) => t.children.join("").startsWith("Go with")),
    )!;
    expect(decisionBtn.props.style.maxWidth).toBe("100%");
    expect(decisionBtn.props.style.minWidth).toBe(0);
    expect(decisionBtn.findByType("Text" as never).props.style.flexShrink).toBe(1);
    expect(decisionBtn.findByType("Text" as never).props.style.minWidth).toBe(0);

    const choice = render(
      <Choice
        props={{
          value: { kind: "binding", name: "c", value: "short" },
          options: ["short", longLabel],
        }}
      />,
      { compact: true, platform: "ios" },
    );
    for (const p of choice.root.findAllByType("Pressable" as never)) {
      expect(p.props.style.maxWidth).toBe("100%");
      const label = p.findByType("Text" as never);
      expect(label.props.style.flexShrink).toBe(1);
      expect(label.props.style.minWidth).toBe(0);
    }

    const swatches = render(
      <Swatches
        props={{
          value: { kind: "binding", name: "s", value: "#00ff00" },
          colors: [{ value: "#00ff00", name: longLabel }],
        }}
      />,
      { compact: true, platform: "android" },
    );
    const swatchBtn = swatches.root.findByType("Pressable" as never);
    expect(swatchBtn.props.style.maxWidth).toBe("100%");
    expect(swatchBtn.props.style.minWidth).toBe(0);
    expect(swatchBtn.findByType("View" as never).props.style.flexShrink).toBe(0);
    expect(swatchBtn.findByType("Text" as never).props.style.flexShrink).toBe(1);
    expect(swatchBtn.findByType("Text" as never).props.style.minWidth).toBe(0);
  });
});
