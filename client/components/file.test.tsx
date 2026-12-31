// A File press must open the workspace panel without navigating the host window.
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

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
    Platform: { OS: "web", select: (choices: Record<string, unknown>) => choices.web ?? choices.default },
  };
});
vi.mock("@getpaseo/plugin/client/react-native", () => ({
  Icon: () => null,
  Modal: () => null,
  TextInput: () => null,
  copyText: () => undefined,
  useToast: () => ({ error: reportError }),
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ ExternalLink: () => null }));
const reportError = vi.fn();
vi.mock("@getpaseo/plugin/client", () => ({
  openExternalUrl: () => undefined,
  useSettings: () => ({ status: "ready", values: { workspaceImages: false } }),
  usePaseo: () => ({}),
  useAgent: () => ({ cwd: "/workspace", workspaceId: "demo" }),
}));
vi.mock("../render", () => ({ RenderNodes: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { File } = await import("./content");
const { UiRuntimeContext } = await import("../runtime");

let renderer: TestRenderer.ReactTestRenderer | undefined;

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
});

function pressFile(openFile: ((path: string, line?: number) => void) | null): Event {
  const runtime = {
    openFile,
    theme: { colors: new Proxy({}, { get: () => "#000" }) },
  } as never;
  act(() => {
    renderer = TestRenderer.create(
      <UiRuntimeContext.Provider value={runtime}>
        <File props={{ path: "/workspace/docs/guide.md", line: 12 }} />
      </UiRuntimeContext.Provider>,
    );
  });
  const pressable = renderer!.root.find((node) => (node.type as unknown) === "Pressable");
  const event = new Event("click", { bubbles: true, cancelable: true });
  // react-native-web's Pressable stops bubbling, so the wrapper anchor's
  // onClick cannot cancel the browser's default navigation for this press.
  act(() => pressable.props.onPress(event));
  return event;
}

describe("File on web and desktop", () => {
  it("cancels host navigation on the press itself and opens the workspace file", () => {
    const openFile = vi.fn();
    const event = pressFile(openFile);

    expect(event.defaultPrevented).toBe(true);
    expect(openFile).toHaveBeenCalledExactlyOnceWith("/workspace/docs/guide.md", 12);
  });

  it("still cancels host navigation when no workspace opener is available", () => {
    expect(pressFile(null).defaultPrevented).toBe(true);
  });
});

const { TimelineBlockItem } = await import("../live-ui");
const { Platform } = await import("react-native");

describe("native timeline files", () => {
  function renderChip(platform: "ios" | "android", path: string, open?: () => void) {
    const props = {
      agentId: "agent",
      item: { data: { language: "ui", messageId: "message" } },
      layout: { platform },
      workspaceLayout: open && (() => ({ open })),
    } as Parameters<typeof TimelineBlockItem>[0];
    // Exercise the timeline's opener with a real File press, without mounting the compiler.
    function Chip() {
      const { openFile } = TimelineBlockItem(props).props.children.props;
      const theme = { colors: {} };
      return (
        <UiRuntimeContext.Provider value={{ openFile, theme } as never}>
          <File props={{ path }} />
        </UiRuntimeContext.Provider>
      );
    }
    const previous = Platform.OS;
    try {
      Object.assign(Platform, { OS: platform });
      act(() => { renderer = TestRenderer.create(<Chip />); });
      const button = renderer!.root.find((node) => (node.type as unknown) === "Pressable");
      act(() => button.props.onPress({}));
    } finally {
      Object.assign(Platform, { OS: previous });
    }
  }

  it.each(["ios", "android"] as const)("opens a workspace file on %s", (platform) => {
    const open = vi.fn();
    const path = platform === "ios" ? "sample.pdf" : "clip.mp4";
    renderChip(platform, path, open);
    expect(open.mock.calls).toEqual([[{ panelId: "paseo/file", params: { path: "/workspace/" + path } }]]);
  });

  it("reports a missing native workspace API", () => {
    reportError.mockClear();
    renderChip("ios", "clip.mp4");
    expect(reportError).toHaveBeenCalledTimes(1);
  });
});
