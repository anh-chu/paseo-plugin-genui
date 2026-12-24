import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

const platform = { OS: "web" as "web" | "ios" | "android" };

vi.mock("react-native", async () => {
  const ReactModule = await import("react");
  const host = (name: string) =>
    ReactModule.forwardRef<unknown, Record<string, unknown>>(function HostComponent(props, ref) {
      return ReactModule.createElement(name, { ...props, ref }, props.children as React.ReactNode);
    });
  return {
    View: host("View"),
    Text: host("Text"),
    Pressable: host("Pressable"),
    ScrollView: host("ScrollView"),
    Image: host("Image"),
    Modal: (props: Record<string, unknown>) =>
      props.visible ? ReactModule.createElement("Modal", props, props.children as React.ReactNode) : null,
    ActionSheetIOS: { showActionSheetWithOptions: () => undefined },
    StyleSheet: { hairlineWidth: 1, create: <T,>(styles: T) => styles, flatten: (style: unknown) => style },
    Platform: {
      get OS() {
        return platform.OS;
      },
      select: (choices: Record<string, unknown>) => choices[platform.OS] ?? choices.default,
    },
  };
});

vi.mock("@getpaseo/plugin/client/react-native", async () => {
  const ReactModule = await import("react");
  return {
    Icon: () => null,
    Modal: () => null,
    TextInput: (props: Record<string, unknown>) => ReactModule.createElement("TextInput", props),
    copyText: () => undefined,
    useToast: () => ({ show: () => undefined }),
  };
});

vi.mock("@getpaseo/plugin/client/ui", async () => {
  const ReactModule = await import("react");
  const host = (name: string) => (props: Record<string, unknown>) =>
    ReactModule.createElement(name, props, props.children as React.ReactNode);
  return {
    ExternalLink: () => null,
    ScrollView: host("HostScrollView"),
  };
});

vi.mock("@getpaseo/plugin/client", () => ({ openExternalUrl: () => undefined }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { registerRenderers } = await import("../node-renderer");
const { UiRuntimeContext } = await import("../runtime");
const { Badge, Callout, Draft, KeyValue, List, Text } = await import("./content");
const { Findings } = await import("./dev");
const { Button, Checklist, Choice, FollowUps, Radio, Select, Swatches, Toggle } = await import("./inputs");
const { Details, Tabs } = await import("./layout");
const { Plan } = await import("./widgets");

registerRenderers({ Badge, Text } as never, () => null);

let renderer: TestRenderer.ReactTestRenderer | undefined;

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
});

function mount(os: "web" | "ios", element: React.ReactElement) {
  platform.OS = os;
  const runtime = {
    theme: { colors: new Proxy({}, { get: () => "#000" }) },
    monoFont: "mono",
    compact: false,
    platform: os,
    run: () => Promise.resolve(),
    setValue: () => undefined,
    openFile: null,
    answer: null,
    superseded: false,
    dismiss: () => undefined,
    queue: [],
    queued: () => null,
    setQueued: () => undefined,
  } as never;
  act(() => {
    renderer = TestRenderer.create(
      <UiRuntimeContext.Provider value={runtime}>{element}</UiRuntimeContext.Provider>,
    );
  });
  return renderer!;
}

function ownText(node: ReactTestInstance): string {
  return node.children
    .map((child) => (typeof child === "string" ? child : ownText(child)))
    .join("");
}

function findTextNode(r: TestRenderer.ReactTestRenderer, text: string): ReactTestInstance {
  const nodes = r.root.findAll(
    (node) => (node.type as unknown) === "Text" && ownText(node) === text,
  );
  if (nodes.length === 0) {
    const all = r.root
      .findAll((node) => (node.type as unknown) === "Text")
      .map((node) => ownText(node));
    throw new Error(`Text "${text}" not found. Saw: ${JSON.stringify(all)}`);
  }
  return nodes[0]!;
}

describe("Web text selection defaults and control opt-outs", () => {
  it("makes display text selectable on web across content and data components", () => {
    const r = mount(
      "web",
      <>
        <Callout props={{ title: "Heads up", text: "Body copy" }} />
        <List props={{ items: [{ title: "Row title", detail: "With **bold** text", value: "42" }] }} />
        <KeyValue props={{ pairs: [["Owner", "Alice"]] }} />
        <Badge props={{ text: "Ready", tone: "good" }} />
        <Findings
          props={{
            items: [
              { severity: "high", title: "Null deref", file: "src/app.ts", line: 12, detail: "Check value" },
              { severity: "low", title: "Unused var", file: "src/app.ts", line: 20, detail: "Remove it" },
            ],
          }}
        />
        <Swatches props={{ colors: [{ value: "#ff0000", name: "Crimson" }] }} />
      </>,
    );

    expect(findTextNode(r, "Heads up").props.selectable).toBe(true);
    expect(findTextNode(r, "Body copy").props.selectable).toBe(true);
    expect(findTextNode(r, "Row title").props.selectable).toBe(true);
    expect(findTextNode(r, "bold").props.selectable).toBe(true);
    expect(findTextNode(r, "42").props.selectable).toBe(true);
    expect(findTextNode(r, "Owner").props.selectable).toBe(true);
    expect(findTextNode(r, "Alice").props.selectable).toBe(true);
    expect(findTextNode(r, "Ready").props.selectable).toBe(true);
    expect(findTextNode(r, "Null deref").props.selectable).toBe(true);
    expect(findTextNode(r, "high").props.selectable).toBe(true);
    expect(findTextNode(r, "src/app.ts:12").props.selectable).toBe(true);
    expect(findTextNode(r, "Check value").props.selectable).toBe(true);
    expect(findTextNode(r, "Crimson").props.selectable).toBe(true);
  });

  it("keeps interactive controls non-selectable on web while keeping surrounding display text selectable", () => {
    const r = mount(
      "web",
      <>
        <List
          props={{
            items: [
              {
                title: "Run check",
                detail: "With **action** bold",
                value: { kind: "node", type: "Badge", key: "b1", props: { text: "Live", tone: "good" } },
                action: { kind: "action", type: "send", text: "go" },
              },
            ],
          }}
        />
        <Button props={{ label: "Deploy", action: { kind: "action", type: "send", text: "deploy" } }} />
        <Choice props={{ value: { kind: "binding", name: "c", value: "One" }, options: ["One", "Two"] }} />
        <FollowUps props={{ prompts: ["Tell me more"] }} />
        <Tabs
          props={{
            labels: ["Overview"],
            children: [{ kind: "node", type: "Text", key: "t1", props: { text: "Tab body" } }],
          }}
        />
        <Details
          props={{
            title: "Expand me",
            children: [{ kind: "node", type: "Text", key: "d1", props: { text: "Hidden body" } }],
          }}
        />
        <Toggle props={{ value: { kind: "binding", name: "t", value: false }, label: "Enable alerts" }} />
        <Radio
          props={{
            value: { kind: "binding", name: "r", value: "A" },
            options: [{ value: "Alpha", detail: "With **radio** bold" }],
          }}
        />
        <Checklist props={{ value: { kind: "binding", name: "ck", value: [] }, options: ["Ship it"] }} />
        <Select props={{ value: { kind: "binding", name: "s", value: "Pick A" }, options: ["Pick A", "Pick B"] }} />
        <Swatches
          props={{
            value: { kind: "binding", name: "sw", value: "#00ff00" },
            colors: [{ value: "#00ff00", name: "Emerald" }],
          }}
        />
        <Draft props={{ title: "Reply", markdown: "Draft body text" }} />
        <Findings
          props={{
            items: [
              { severity: "high", title: "Leak", file: "src/a.ts", line: 1, detail: "Fix leak" },
              { severity: "low", title: "Style", file: "src/a.ts", line: 2, detail: "Fix style" },
            ],
          }}
        />
        <Plan
          props={{
            steps: [{ title: "Add migration", detail: "Create table", files: ["db/01.sql"] }],
          }}
        />
      </>,
    );

    // List action row (including nested bold span and Badge node)
    expect(findTextNode(r, "Run check").props.selectable).toBe(false);
    expect(findTextNode(r, "action").props.selectable).toBe(false);
    expect(findTextNode(r, "Live").props.selectable).toBe(false);

    // Pure controls
    expect(findTextNode(r, "Deploy").props.selectable).toBe(false);
    expect(findTextNode(r, "One").props.selectable).toBe(false);
    expect(findTextNode(r, "Tell me more").props.selectable).toBe(false);
    expect(findTextNode(r, "Overview").props.selectable).toBe(false);
    expect(findTextNode(r, "Expand me").props.selectable).toBe(false);
    expect(findTextNode(r, "Enable alerts").props.selectable).toBe(false);
    expect(findTextNode(r, "Alpha").props.selectable).toBe(false);
    expect(findTextNode(r, "radio").props.selectable).toBe(false);
    expect(findTextNode(r, "Ship it").props.selectable).toBe(false);
    expect(findTextNode(r, "Pick A").props.selectable).toBe(false);
    expect(findTextNode(r, "Emerald").props.selectable).toBe(false);

    // Draft buttons vs body
    expect(findTextNode(r, "Source").props.selectable).toBe(false);
    expect(findTextNode(r, "Copy").props.selectable).toBe(false);
    expect(findTextNode(r, "Draft body text").props.selectable).toBe(true);

    // Findings buttons vs content
    expect(findTextNode(r, "Fix all").props.selectable).toBe(false);
    expect(findTextNode(r, "Fix this").props.selectable).toBe(false);
    expect(findTextNode(r, "Leak").props.selectable).toBe(true);
    expect(findTextNode(r, "Fix leak").props.selectable).toBe(true);

    // Plan submit button vs step content
    expect(findTextNode(r, "Approve plan").props.selectable).toBe(false);
    expect(findTextNode(r, "1. Add migration").props.selectable).toBe(true);
    expect(findTextNode(r, "Create table").props.selectable).toBe(true);
    expect(findTextNode(r, "db/01.sql").props.selectable).toBe(true);
  });

  it("leaves List row text selectable undefined on iOS", () => {
    const r = mount("ios", <List props={{ items: [{ title: "Mobile row", detail: "Plain detail", value: "7" }] }} />);
    expect(findTextNode(r, "Mobile row").props.selectable).toBeUndefined();
    expect(findTextNode(r, "Plain detail").props.selectable).toBeUndefined();
    expect(findTextNode(r, "7").props.selectable).toBeUndefined();
  });
});
