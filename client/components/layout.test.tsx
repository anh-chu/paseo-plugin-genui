// Renders layouts and item comments with real component renderers.
// React Native and the Paseo client modules are stubbed with plain host elements.
import React from "react";
import TestRenderer, { act, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

const { compile, evaluate, initialState } = await import("../../shared/core");
const { DefaultCommentsContext, registerRenderers, RenderNode } = await import("../node-renderer");
const { propsKey, usePersistedState, UiRuntimeContext } = await import("../runtime");
const { readStorage, writeStorage } = await import("../web");
const { List } = await import("./content");
const { Steps, Table } = await import("./data");
const { Findings } = await import("./dev");
const { OptionCards } = await import("./inputs");
const { Tabs } = await import("./layout");
const { Decision, Plan } = await import("./widgets");

registerRenderers({ Decision, Findings, List, OptionCards, Plan, Steps, Table, Tabs } as never, () => null);

let blockCount = 0;
let blockKey = "";
const queued = new Map<string, string>();

function runtime() {
  return {
    setValue: () => undefined,
    run: async () => undefined,
    openFile: null,
    loadImage: null,
    readText: null,
    loadAudio: null,
    playAudio: null,
    answer: null,
    dismiss: () => undefined,
    queue: [],
    setQueued: (id: string, value: string | null) => {
      if (value === null) queued.delete(id);
      else queued.set(id, value);
    },
    queued: (id: string) => queued.get(id) ?? null,
    superseded: false,
    agentId: null,
    blockKey,
    theme: { colors: new Proxy({}, { get: () => "#000" }) },
    compact: false,
    platform: "ios" as const,
  } as never;
}

function render(element: React.ReactElement): ReactTestRenderer {
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = TestRenderer.create(<UiRuntimeContext.Provider value={runtime()}>{element}</UiRuntimeContext.Provider>);
  });
  return renderer!;
}

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root.findAll((node) => (node.type as unknown) === "Text").flatMap((node) =>
    node.children.filter((child): child is string => typeof child === "string"),
  );
}

function pressable(renderer: ReactTestRenderer, label: string, index = 0): ReactTestInstance {
  const matches = renderer.root.findAll(
    (node) => (node.type as unknown) === "Pressable" && node.findAll((child) => child.children.includes(label)).length > 0,
  );
  const match = matches[index];
  if (!match) throw new Error(`no pressable "${label}"`);
  return match;
}

function press(renderer: ReactTestRenderer, label: string, index = 0): void {
  act(() => {
    (pressable(renderer, label, index).props.onPress as () => void)();
  });
}

function comment(renderer: ReactTestRenderer, index: number, value: string): void {
  press(renderer, "Comment", index);
  act(() => {
    (renderer.root.find((node) => (node.type as unknown) === "TextInput").props.onChangeText as (text: string) => void)(value);
  });
  press(renderer, "Save");
}

beforeEach(() => {
  blockCount += 1;
  blockKey = `block${blockCount}`;
  queued.clear();
});

describe("Tabs", () => {
  const firstItems = [{ title: "Link to comment" }, { title: "Filter" }];
  const secondItems = [{ title: "Guides" }, { title: "Frame as PNG" }];
  const spec = `Tabs(["Comments", "Player"], [
  List(${JSON.stringify(firstItems)}, comments: true),
  List(${JSON.stringify(secondItems)}, comments: true)
])`;

  function tabs(): React.ReactElement {
    const { program } = compile(spec);
    const { roots } = evaluate(program!, initialState(program!));
    return <RenderNode node={roots[0]!} />;
  }

  it("keeps a comment in one tab's List out of another tab's List", () => {
    const renderer = render(tabs());
    comment(renderer, 0, "Only in the first tab");
    expect(texts(renderer)).toContain("Only in the first tab");

    press(renderer, "Player");
    expect(texts(renderer)).toContain("Guides");
    expect(texts(renderer)).not.toContain("Only in the first tab");

    comment(renderer, 1, "Only in the second tab");
    const secondNotes = JSON.parse(readStorage(`${blockKey}:local:feedback:list:${propsKey(secondItems)}`) ?? "{}");
    expect(secondNotes).toEqual({ 1: { comment: "Only in the second tab" } });

    press(renderer, "Comments");
    expect(texts(renderer)).toContain("Only in the first tab");
    expect(texts(renderer)).not.toContain("Only in the second tab");
    const firstNotes = JSON.parse(readStorage(`${blockKey}:local:feedback:list:${propsKey(firstItems)}`) ?? "{}");
    expect(firstNotes).toEqual({ 0: { comment: "Only in the first tab" } });
  });
});

describe("Default item comments", () => {
  function nodeFrom(source: string) {
    const { program } = compile(source);
    expect(program).not.toBeNull();
    const { roots } = evaluate(program!, initialState(program!));
    expect(roots).toHaveLength(1);
    return roots[0]!;
  }

  it.each([
    ["Table", '["Item"], [["Example"]]'],
    ["Steps", '[{ title: "Example" }]'],
    ["List", '[{ title: "Example" }]'],
    ["OptionCards", '$selection, [{ value: "example", title: "Example" }]'],
    ["Findings", '[{ severity: "info", title: "Example" }]'],
    ["Plan", '[{ title: "Example" }]'],
    ["Decision", '[{ name: "Example", scores: [3] }], ["Fit"]'],
  ])("defaults comments for %s and preserves explicit values", (name, args) => {
    const source = (comments = "") => `$selection = ""
${name}(${args}${comments})`;
    const omitted = nodeFrom(source());
    const renderer = render(<RenderNode node={omitted} />);
    expect(texts(renderer)).not.toContain("Comment");

    function update(node: typeof omitted, enabled: boolean) {
      act(() => {
        renderer.update(
          <UiRuntimeContext.Provider value={runtime()}>
            <DefaultCommentsContext.Provider value={enabled}>
              <RenderNode node={node} />
            </DefaultCommentsContext.Provider>
          </UiRuntimeContext.Provider>,
        );
      });
    }

    update(omitted, true);
    expect(texts(renderer)).toContain("Comment");
    expect(omitted.props).not.toHaveProperty("comments");

    update(nodeFrom(source(", comments: false")), true);
    expect(texts(renderer)).not.toContain("Comment");

    update(nodeFrom(source(", comments: true")), false);
    expect(texts(renderer)).toContain("Comment");

    update(omitted, false);
    expect(texts(renderer)).not.toContain("Comment");
  });

  it("applies to a List nested in Tabs without passing comments to Tabs", () => {
    const node = nodeFrom('Tabs(["Items"], [List([{ title: "Example" }])])');
    const renderer = render(
      <DefaultCommentsContext.Provider value={true}>
        <RenderNode node={node} />
      </DefaultCommentsContext.Provider>,
    );

    expect(renderer.root.findByType(Tabs).props.props).not.toHaveProperty("comments");
    expect(texts(renderer)).toContain("Comment");
  });

  const decisionOptions = [{ name: "Fast", scores: [5, 0] }, { name: "Stable", scores: [0, 5] }];
  const decisionCriteria = [{ name: "Speed", weight: 1 }, { name: "Reliability", weight: 2 }];
  const decisionProps = { options: decisionOptions, criteria: decisionCriteria };
  const decisionKey = (props: typeof decisionProps & { comments?: boolean }) =>
    `${blockKey}:local:decision:${propsKey(props)}`;

  function decisionView(enabled: boolean) {
    const node = nodeFrom(`Decision(${JSON.stringify(decisionOptions)}, ${JSON.stringify(decisionCriteria)})`);
    return (
      <DefaultCommentsContext.Provider value={enabled}>
        <RenderNode node={node} />
      </DefaultCommentsContext.Provider>
    );
  }

  function decisionRanking(renderer: ReactTestRenderer) {
    return renderer.root
      .findAll((node) => (node.type as unknown) === "Text" && node.children[0] === "Go with ")
      .map((node) => node.children.join(""));
  }

  it("keeps edited Decision weights and ranking when default comments change", () => {
    const renderer = render(decisionView(false));
    expect(decisionRanking(renderer)).toEqual(["Go with Stable", "Go with Fast"]);
    press(renderer, "+");
    press(renderer, "+");
    expect(readStorage(decisionKey(decisionProps))).toBe("[3,2]");

    for (const enabled of [true, false]) {
      act(() => {
        renderer.update(
          <UiRuntimeContext.Provider value={runtime()}>{decisionView(enabled)}</UiRuntimeContext.Provider>,
        );
      });
      expect(texts(renderer).includes("Comment")).toBe(enabled);
      expect(decisionRanking(renderer)).toEqual(["Go with Fast", "Go with Stable"]);
    }
  });

  it.each([true, false])("loads weights from the old comments:%s key and saves edits under the shared key", (comments) => {
    const oldKey = decisionKey({ ...decisionProps, comments });
    const sharedKey = decisionKey(decisionProps);
    writeStorage(oldKey, "[3,2]");

    const renderer = render(decisionView(false));
    expect(decisionRanking(renderer)).toEqual(["Go with Fast", "Go with Stable"]);
    press(renderer, "+");
    expect(readStorage(sharedKey)).toBe("[4,2]");
    expect(readStorage(oldKey)).toBe("[3,2]");

    const reopened = render(decisionView(true));
    press(reopened, "+");
    expect(readStorage(sharedKey)).toBe("[5,2]");
  });
});

describe("usePersistedState", () => {
  let setStored: (next: string) => void = () => undefined;

  function Probe({ id }: { id: string }) {
    const [value, setValue] = usePersistedState<string>(id, "empty", (stored) => (typeof stored === "string" ? stored : null));
    setStored = setValue;
    return <>{value}</>;
  }

  it("reads the new key's value when its id changes and leaves that key alone", () => {
    const renderer = render(<Probe id="first" />);
    act(() => setStored("written under first"));
    expect(renderer.toJSON()).toBe("written under first");

    act(() => {
      renderer.update(
        <UiRuntimeContext.Provider value={runtime()}>
          <Probe id="second" />
        </UiRuntimeContext.Provider>,
      );
    });
    expect(renderer.toJSON()).toBe("empty");
    expect(readStorage(`${blockKey}:local:second`)).toBeNull();
  });
});
