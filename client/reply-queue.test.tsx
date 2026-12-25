// Selective queue removal on async Send, while preserving explicit Clear.
import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginButtonContentProps, PluginClientContext } from "@getpaseo/plugin/client";
import React from "react";
import TestRenderer, { act, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
    StyleSheet: { hairlineWidth: 1, create: <T,>(styles: T) => styles, flatten: (style: unknown) => style },
    Platform: { OS: "web", select: (choices: Record<string, unknown>) => choices.web ?? choices.default },
  };
});
vi.mock("@getpaseo/plugin/client", () => ({
  openExternalUrl: vi.fn(),
  useAgent: vi.fn(),
  usePaseo: vi.fn(),
  useRpc: vi.fn(),
}));
vi.mock("@getpaseo/plugin/client/react-native", () => ({
  Icon: () => null,
  TextInput: () => null,
  copyText: vi.fn(),
  useRevealedText: (text: string) => text,
  useToast: () => ({ show: vi.fn(), error: vi.fn() }),
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ Markdown: () => null }));

let capturedRuntime: import("./runtime").UiRuntime | null = null;

vi.mock("./render", async () => {
  const { useUiRuntime } = await import("./runtime");
  return {
    RenderNodes: () => {
      capturedRuntime = useUiRuntime();
      return null;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { compile } = await import("../shared/core");
const { LiveUi } = await import("./live-ui");
const { registerQueuePills } = await import("./queue-pill");
const { clearQueue, queueOf, removeQueued, setQueued, subscribeQueues } = await import("./reply-queue");
const { readStorage } = await import("./web");

const saved = new Map<string, string>();
const setItem = vi.fn((key: string, value: string) => {
  saved.set(key, value);
});

const theme = { colors: new Proxy({}, { get: () => "#000" }) } as unknown as PluginTheme;

let agentCounter = 0;
const nextAgent = () => `agent-queue-test-${++agentCounter}`;

const cleanups: Array<() => void> = [];
let renderer: ReactTestRenderer | undefined;

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function storedQueue(agentId: string): unknown {
  const raw = readStorage(`genui:queue:${agentId}`);
  return raw === null ? null : JSON.parse(raw);
}

function pressButton(tree: ReactTestRenderer, label: string): void {
  const match: ReactTestInstance | undefined = tree.root.findAll(
    (node) => (node.type as unknown) === "Pressable" && node.findAll((child) => child.children.includes(label)).length > 0,
  )[0];
  if (!match) throw new Error(`no pressable "${label}"`);
  act(() => {
    (match.props.onPress as () => void)();
  });
}

beforeEach(() => {
  saved.clear();
  setItem.mockClear();
  capturedRuntime = null;
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem,
  });
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  while (cleanups.length > 0) cleanups.pop()?.();
  vi.unstubAllGlobals();
});

describe("removeQueued", () => {
  it("removes only the sent snapshot and preserves entries added or replaced in flight in memory and storage", () => {
    const agentId = nextAgent();
    setQueued(agentId, "a", "Original A");
    setQueued(agentId, "b", "Original B");

    const sent = queueOf(agentId);

    // Mutate queue while send is in flight: replace "a" (same id) and add "c".
    setQueued(agentId, "a", "Updated A");
    setQueued(agentId, "c", "Added C");

    removeQueued(agentId, sent);

    const expected = [
      { id: "a", text: "Updated A" },
      { id: "c", text: "Added C" },
    ];
    expect(queueOf(agentId)).toEqual(expected);
    expect(storedQueue(agentId)).toEqual(expected);
    expect(JSON.parse(saved.get(`genui:queue:${agentId}`)!)).toEqual(expected);
  });

  it("does not write storage or notify listeners for an empty snapshot or already-removed entries", () => {
    const agentId = nextAgent();
    setQueued(agentId, "a", "Queued A");
    const sent = queueOf(agentId);

    const listener = vi.fn();
    cleanups.push(subscribeQueues(listener));

    setItem.mockClear();
    listener.mockClear();

    removeQueued(agentId, []);
    expect(setItem).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
    expect(queueOf(agentId)).toEqual([{ id: "a", text: "Queued A" }]);

    // Replace "a" so `sent` no longer matches any current entry by reference.
    setQueued(agentId, "a", "Replaced A");
    setItem.mockClear();
    listener.mockClear();

    removeQueued(agentId, sent);
    expect(setItem).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
    expect(queueOf(agentId)).toEqual([{ id: "a", text: "Replaced A" }]);

    // Clearing the queue makes `sent` target an already-empty queue.
    clearQueue(agentId);
    setItem.mockClear();
    listener.mockClear();

    removeQueued(agentId, sent);
    expect(setItem).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("QueuePopover (Send now / Clear)", () => {
  function setupPill(agentId: string, sendImpl: (text: string, opts?: unknown) => Promise<void>) {
    const update = vi.fn();
    const remove = vi.fn();
    let Content: React.ComponentType<PluginButtonContentProps> | undefined;

    const client = {
      paseo: {
        agents: {
          ref: () => ({
            workspaceId: "ws-1",
            refresh: vi.fn(),
            send: sendImpl,
          }),
        },
      },
      addComposerPill: (spec: { button: { behavior: { kind: "popover"; Content: React.ComponentType<PluginButtonContentProps> } } }) => {
        Content = spec.button.behavior.Content;
        return { update, remove };
      },
    } as unknown as PluginClientContext;

    cleanups.push(registerQueuePills(client));
    if (!Content) throw new Error("expected composer pill popover Content to be registered");

    const close = vi.fn();
    act(() => {
      renderer = TestRenderer.create(
        <Content
          theme={theme}
          layout={{ platform: "web", compact: false } as PluginButtonContentProps["layout"]}
          close={close}
          context="agent"
          agentId={agentId}
        />,
      );
    });
    return { close, update, remove, tree: renderer! };
  }

  it("preserves entries added or replaced while Send now is in flight", async () => {
    const agentId = nextAgent();
    setQueued(agentId, "a", "First");
    setQueued(agentId, "b", "Second");

    const pending = deferred();
    const send = vi.fn(() => pending.promise);
    const { close, update, remove, tree } = setupPill(agentId, send);

    pressButton(tree, "Send now");

    expect(send).toHaveBeenCalledExactlyOnceWith("First\n\nSecond", { activeTurnBehavior: "steer" });
    expect(close).toHaveBeenCalledTimes(1);

    // Mutate queue before the async send settles.
    act(() => {
      setQueued(agentId, "a", "First (edited)");
      setQueued(agentId, "c", "Third");
    });

    await act(async () => {
      pending.resolve();
      await Promise.resolve();
    });

    const expected = [
      { id: "a", text: "First (edited)" },
      { id: "c", text: "Third" },
    ];
    expect(queueOf(agentId)).toEqual(expected);
    expect(storedQueue(agentId)).toEqual(expected);
    expect(remove).not.toHaveBeenCalled();
    expect(update).toHaveBeenLastCalledWith({ label: "2 queued" });
  });

  it("clears the entire queue when Clear is pressed", () => {
    const agentId = nextAgent();
    setQueued(agentId, "a", "First");
    setQueued(agentId, "b", "Second");

    const send = vi.fn(async () => undefined);
    const { close, remove, tree } = setupPill(agentId, send);

    pressButton(tree, "Clear");

    expect(send).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
    expect(queueOf(agentId)).toEqual([]);
    expect(storedQueue(agentId)).toEqual([]);
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe("LiveUi Send action", () => {
  it("preserves entries added or replaced while a card Send action is in flight", async () => {
    const agentId = nextAgent();
    setQueued(agentId, "a", "First note");
    setQueued(agentId, "b", "Second note");

    const pending = deferred();
    const send = vi.fn(() => pending.promise);
    const { program } = compile('Text("ready")');

    act(() => {
      renderer = TestRenderer.create(
        <LiveUi
          program={program!}
          compileDiagnostics={[]}
          source='Text("ready")'
          stateKey={`test:live-ui:${agentId}`}
          send={send}
          openFile={null}
          loadImage={null}
          readText={null}
          loadAudio={null}
          playAudio={null}
          agentId={agentId}
          blockKey={`block:${agentId}`}
          theme={theme}
          compact={false}
          platform="web"
        />,
      );
    });

    expect(capturedRuntime).not.toBeNull();
    let runPromise!: Promise<void>;
    act(() => {
      runPromise = capturedRuntime!.run([{ kind: "action", type: "send", text: "Approved" }]);
    });

    expect(send).toHaveBeenCalledExactlyOnceWith("First note\n\nSecond note\n\nApproved");

    // Mutate queue before the async send settles.
    act(() => {
      setQueued(agentId, "a", "Revised note");
      setQueued(agentId, "c", "Third note");
    });

    await act(async () => {
      pending.resolve();
      await runPromise;
    });

    const expected = [
      { id: "a", text: "Revised note" },
      { id: "c", text: "Third note" },
    ];
    expect(queueOf(agentId)).toEqual(expected);
    expect(storedQueue(agentId)).toEqual(expected);
  });
});
