// Pop-out panning on web and non-clipping nested ScrollViews on mobile.
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

const platform = { OS: "web" as "web" | "ios" };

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
    ScrollView: host("NativeScrollView"),
    Modal: (props: Record<string, unknown>) =>
      props.visible ? ReactModule.createElement("Modal", props, props.children as React.ReactNode) : null,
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
  const host = (name: string) => (props: Record<string, unknown>) =>
    ReactModule.createElement(name, props, props.children as React.ReactNode);
  return {
    Icon: host("Icon"),
    Modal: Object.assign(host("HostModal"), { Content: host("HostModalContent") }),
    TextInput: host("TextInput"),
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
    Markdown: host("Markdown"),
    ScrollView: host("HostScrollView"),
  };
});

vi.mock("@getpaseo/plugin/client", () => ({ openExternalUrl: () => undefined }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { POP_OUT_KEY_PAN } = await import("../../shared/diagram/zoom");
const { UiRuntimeContext } = await import("../runtime");
const { Diagram } = await import("./diagram");

type Listener = (event: Record<string, unknown>) => void;

function makeTarget(rect = { left: 0, top: 0, width: 800, height: 600 }) {
  const listeners = new Map<string, Set<Listener>>();
  return {
    addEventListener(type: string, listener: Listener) {
      const set = listeners.get(type) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener);
    },
    getBoundingClientRect: () => rect,
    emit(type: string, event: Record<string, unknown>) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
}

let renderer: TestRenderer.ReactTestRenderer | undefined;
const previousWindow = (globalThis as { window?: unknown }).window;

afterEach(() => {
  vi.useRealTimers();
  act(() => renderer?.unmount());
  renderer = undefined;
  if (previousWindow === undefined) {
    delete (globalThis as { window?: unknown }).window;
  } else {
    (globalThis as { window?: unknown }).window = previousWindow;
  }
});

const props = {
  mermaid: "flowchart LR\n  A[Start] --> B[Middle]\n  B --> C[End]",
  details: { A: "First node detail" },
} as never;

function mount(os: "web" | "ios", stageTarget = makeTarget()) {
  platform.OS = os;
  const runtime = {
    theme: { colors: new Proxy({}, { get: () => "#000" }) },
    monoFont: "mono",
    compact: false,
  } as never;
  act(() => {
    renderer = TestRenderer.create(
      <UiRuntimeContext.Provider value={runtime}>
        <Diagram props={props} />
      </UiRuntimeContext.Provider>,
      {
        createNodeMock: () => stageTarget,
      },
    );
  });
  return renderer!;
}

function openPopOut(r: TestRenderer.ReactTestRenderer) {
  const button = r.root.find(
    (n) =>
      (n.type as unknown) === "Pressable" &&
      n.findAll((c) => (c.type as unknown) === "Icon" && c.props.name === "Maximize2").length > 0,
  );
  act(() => button.props.onPress());
}

function measureStage(r: TestRenderer.ReactTestRenderer, width = 800, height = 600) {
  const modal = r.root.find((n) => (n.type as unknown) === "Modal");
  const stage = modal.findAll((n) => (n.type as unknown) === "View" && typeof n.props.onLayout === "function")[0]!;
  act(() => stage.props.onLayout({ nativeEvent: { layout: { width, height } } }));
}

function positionOfDrawing(r: TestRenderer.ReactTestRenderer): { left: number; top: number } {
  const modal = r.root.find((n) => (n.type as unknown) === "Modal");
  const positioned = modal.find(
    (n) => (n.type as unknown) === "View" && n.props.style?.position === "absolute" && typeof n.props.style?.left === "number",
  );
  return { left: positioned.props.style.left, top: positioned.props.style.top };
}

function texts(root: TestRenderer.ReactTestInstance) {
  return root
    .findAll((n) => (n.type as unknown) === "Text")
    .map((n) => n.children.filter((c): c is string => typeof c === "string").join(""));
}

describe("Diagram PopOut", () => {
  it("bounds the inner horizontal ScrollView and switches to flex-start on overflow on mobile", () => {
    const r = mount("ios");
    openPopOut(r);
    measureStage(r, 800, 600);

    const modal = r.root.find((n) => (n.type as unknown) === "Modal");
    const zoomIn = modal.findByProps({ accessibilityLabel: "Zoom in" });
    act(() => zoomIn.props.onPress());
    act(() => zoomIn.props.onPress());

    const scrolls = modal.findAll((n) => (n.type as unknown) === "HostScrollView");
    const vertical = scrolls.find((n) => !n.props.horizontal)!;
    const horizontal = scrolls.find((n) => n.props.horizontal === true)!;

    expect(vertical.props.style.flex).toBe(1);
    expect(horizontal.props.style.width).toBe("100%");
    expect(horizontal.props.contentContainerStyle.justifyContent).toBe("flex-start");
  });

  it("supports wheel pan, drag pan without triggering details, node click, and reset on web", () => {
    const win = makeTarget();
    const stageTarget = makeTarget({ left: 0, top: 0, width: 800, height: 600 });
    (globalThis as { window?: unknown }).window = win;

    const r = mount("web", stageTarget);
    openPopOut(r);
    measureStage(r, 800, 600);

    const modal = r.root.find((n) => (n.type as unknown) === "Modal");
    const zoomIn = modal.findByProps({ accessibilityLabel: "Zoom in" });
    const reset = modal.findByProps({ accessibilityLabel: "Fit to window" });

    act(() => zoomIn.props.onPress());
    expect(texts(modal)).toContain("125%");
    const centered = positionOfDrawing(r);

    const preventDefault = vi.fn();
    act(() => stageTarget.emit("wheel", { ctrlKey: false, metaKey: false, deltaX: 40, deltaY: 20, deltaMode: 0, preventDefault }));
    expect(preventDefault).toHaveBeenCalledTimes(1);
    const afterWheel = positionOfDrawing(r);
    expect(afterWheel.left).toBe(centered.left - 40);
    expect(afterWheel.top).toBeLessThanOrEqual(centered.top);

    // Dragging shifts the drawing and suppresses node detail selection on release.
    act(() => stageTarget.emit("pointerdown", { button: 0, clientX: 200, clientY: 200 }));
    act(() => win.emit("pointermove", { button: 0, clientX: 250, clientY: 230 }));
    act(() => win.emit("pointerup", {}));
    const afterDrag = positionOfDrawing(r);
    expect(afterDrag.left).toBe(afterWheel.left + 50);

    const nodeWithDetail = modal.findAll((n) => (n.type as unknown) === "Pressable" && !n.props.accessibilityLabel)[0]!;
    act(() => nodeWithDetail.props.onPress());
    expect(texts(modal)).not.toContain("First node detail");

    // A plain click (pointerdown without movement) still opens the detail panel.
    act(() => stageTarget.emit("pointerdown", { button: 0, clientX: 200, clientY: 200 }));
    act(() => win.emit("pointerup", {}));
    act(() => nodeWithDetail.props.onPress());
    expect(texts(modal)).toContain("First node detail");

    // Fit to window resets both zoom and pan.
    act(() => reset.props.onPress());
    expect(texts(modal)).toContain("100%");
    const afterReset = positionOfDrawing(r);
    expect(afterReset.left).toBe(16);
  });

  it("ignores view shortcuts when focus is in an editable control or a modifier is held", () => {
    const win = makeTarget();
    const stageTarget = makeTarget({ left: 0, top: 0, width: 800, height: 600 });
    (globalThis as { window?: unknown }).window = win;

    const r = mount("web", stageTarget);
    openPopOut(r);
    measureStage(r, 800, 600);

    const modal = r.root.find((n) => (n.type as unknown) === "Modal");
    const zoomIn = modal.findByProps({ accessibilityLabel: "Zoom in" });
    act(() => zoomIn.props.onPress());
    expect(texts(modal)).toContain("125%");
    const before = positionOfDrawing(r);

    const preventDefault = vi.fn();
    act(() => {
      win.emit("keydown", { key: "0", target: { tagName: "INPUT" }, preventDefault });
      win.emit("keydown", { key: "ArrowRight", target: { tagName: "TEXTAREA" }, preventDefault });
      win.emit("keydown", { key: "ArrowDown", target: { tagName: "select" }, preventDefault });
      win.emit("keydown", { key: "ArrowLeft", target: { isContentEditable: true }, preventDefault });
      win.emit("keydown", { key: "0", metaKey: true, preventDefault });
    });
    expect(preventDefault).not.toHaveBeenCalled();
    expect(texts(modal)).toContain("125%");
    expect(positionOfDrawing(r)).toEqual(before);

    act(() => win.emit("keydown", { key: "ArrowRight", preventDefault }));
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(positionOfDrawing(r).left).toBe(before.left - POP_OUT_KEY_PAN);

    act(() => win.emit("keydown", { key: "0", preventDefault }));
    expect(texts(modal)).toContain("100%");
  });

  it("clears drag click suppression after pointer release so keyboard activation still works", () => {
    vi.useFakeTimers();
    const win = makeTarget();
    const stageTarget = makeTarget({ left: 0, top: 0, width: 800, height: 600 });
    (globalThis as { window?: unknown }).window = win;

    const r = mount("web", stageTarget);
    openPopOut(r);
    measureStage(r, 800, 600);

    const modal = r.root.find((n) => (n.type as unknown) === "Modal");
    const zoomIn = modal.findByProps({ accessibilityLabel: "Zoom in" });
    act(() => zoomIn.props.onPress());

    const nodeWithDetail = modal.findAll((n) => (n.type as unknown) === "Pressable" && !n.props.accessibilityLabel)[0]!;

    // Immediate synthetic click right after drag release stays suppressed.
    act(() => stageTarget.emit("pointerdown", { button: 0, clientX: 200, clientY: 200 }));
    act(() => win.emit("pointermove", { button: 0, clientX: 250, clientY: 230 }));
    act(() => win.emit("pointerup", {}));
    act(() => nodeWithDetail.props.onPress());
    expect(texts(modal)).not.toContain("First node detail");

    // Drag over empty space (no click), let the release turn finish, then activate via keyboard (no pointerdown).
    act(() => stageTarget.emit("pointerdown", { button: 0, clientX: 200, clientY: 200 }));
    act(() => win.emit("pointermove", { button: 0, clientX: 250, clientY: 230 }));
    act(() => win.emit("pointerup", {}));
    act(() => {
      vi.runAllTimers();
    });
    act(() => nodeWithDetail.props.onPress());
    expect(texts(modal)).toContain("First node detail");
  });

  it("preserves detail clicks when pointer jitter happens while unpannable", () => {
    const win = makeTarget();
    const stageTarget = makeTarget({ left: 0, top: 0, width: 800, height: 600 });
    (globalThis as { window?: unknown }).window = win;

    const r = mount("web", stageTarget);
    openPopOut(r);
    measureStage(r, 800, 600);

    const modal = r.root.find((n) => (n.type as unknown) === "Modal");
    const nodeWithDetail = modal.findAll((n) => (n.type as unknown) === "Pressable" && !n.props.accessibilityLabel)[0]!;

    // Fitted diagram cannot pan (100% zoom), so moving >=4px must not swallow the node click.
    act(() => stageTarget.emit("pointerdown", { pointerId: 1, button: 0, clientX: 200, clientY: 200 }));
    act(() => win.emit("pointermove", { pointerId: 1, button: 0, clientX: 212, clientY: 208 }));
    act(() => win.emit("pointerup", { pointerId: 1 }));
    act(() => nodeWithDetail.props.onPress());
    expect(texts(modal)).toContain("First node detail");
  });

  it("binds panning to the initiating pointerId and ignores secondary pointers", () => {
    const win = makeTarget();
    const stageTarget = makeTarget({ left: 0, top: 0, width: 800, height: 600 });
    (globalThis as { window?: unknown }).window = win;

    const r = mount("web", stageTarget);
    openPopOut(r);
    measureStage(r, 800, 600);

    const modal = r.root.find((n) => (n.type as unknown) === "Modal");
    const zoomIn = modal.findByProps({ accessibilityLabel: "Zoom in" });
    act(() => zoomIn.props.onPress());

    act(() => stageTarget.emit("pointerdown", { pointerId: 1, button: 0, clientX: 200, clientY: 200 }));
    act(() => win.emit("pointermove", { pointerId: 1, button: 0, clientX: 250, clientY: 200 }));
    const afterFirstMove = positionOfDrawing(r);

    // Secondary pointerdown, pointermove, and pointerup must not hijack or end pointer 1's drag.
    act(() => stageTarget.emit("pointerdown", { pointerId: 2, button: 0, clientX: 400, clientY: 200 }));
    act(() => win.emit("pointermove", { pointerId: 2, button: 0, clientX: 460, clientY: 200 }));
    act(() => win.emit("pointerup", { pointerId: 2 }));
    expect(positionOfDrawing(r)).toEqual(afterFirstMove);

    // Original pointer still drags relative to its own origin.
    act(() => win.emit("pointermove", { pointerId: 1, button: 0, clientX: 270, clientY: 200 }));
    expect(positionOfDrawing(r).left).toBe(afterFirstMove.left + 20);

    // Releasing pointer 1 ends the drag; later moves are ignored.
    const afterRelease = positionOfDrawing(r);
    act(() => win.emit("pointerup", { pointerId: 1 }));
    act(() => win.emit("pointermove", { pointerId: 1, button: 0, clientX: 300, clientY: 200 }));
    expect(positionOfDrawing(r)).toEqual(afterRelease);
  });

  it("preserves detail clicks when jitter occurs solely along an unpannable axis", () => {
    const win = makeTarget();
    const stageTarget = makeTarget({ left: 0, top: 0, width: 800, height: 600 });
    (globalThis as { window?: unknown }).window = win;

    const r = mount("web", stageTarget);
    openPopOut(r);
    measureStage(r, 800, 600);

    const modal = r.root.find((n) => (n.type as unknown) === "Modal");
    const zoomIn = modal.findByProps({ accessibilityLabel: "Zoom in" });
    act(() => zoomIn.props.onPress());
    const before = positionOfDrawing(r);
    const nodeWithDetail = modal.findAll((n) => (n.type as unknown) === "Pressable" && !n.props.accessibilityLabel)[0]!;

    // At 125% zoom on the horizontal flowchart, X overflows while Y stays pinned.
    // A 24px vertical jitter produces zero clamped displacement, so the click must survive.
    act(() => stageTarget.emit("pointerdown", { pointerId: 1, button: 0, clientX: 200, clientY: 200 }));
    act(() => win.emit("pointermove", { pointerId: 1, button: 0, clientX: 200, clientY: 224 }));
    act(() => win.emit("pointerup", { pointerId: 1 }));
    expect(positionOfDrawing(r)).toEqual(before);

    act(() => nodeWithDetail.props.onPress());
    expect(texts(modal)).toContain("First node detail");
  });
});
