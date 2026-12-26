// A Gallery search tile must open the photo it is showing, even if the
// provider/settings change after the thumbnail loaded.
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchResult } from "../loaders";

const webSearch = vi.hoisted(() => vi.fn<() => Promise<SearchResult>>());
const loadImage = vi.hoisted(() =>
  vi.fn(async (src: string) => ({ ok: true as const, url: src, width: 800, height: 600 })),
);

vi.mock("react-native", () => {
  const host = (name: string) =>
    function HostComponent(props: Record<string, unknown>) {
      return React.createElement(name, props);
    };
  const ImageHost = Object.assign(host("Image"), { getSize: () => undefined });
  return {
    View: host("View"),
    Text: host("Text"),
    Pressable: host("Pressable"),
    ScrollView: host("ScrollView"),
    Modal: host("Modal"),
    SafeAreaView: host("SafeAreaView"),
    Image: ImageHost,
    StyleSheet: {
      hairlineWidth: 1,
      create: <T,>(styles: T) => styles,
      flatten: (style: unknown) => style,
      absoluteFill: {},
    },
    Platform: { OS: "ios", select: (choices: Record<string, unknown>) => choices.ios ?? choices.default },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    useWindowDimensions: () => ({ width: 1000, height: 800 }),
  };
});
vi.mock("@getpaseo/plugin/client/react-native", () => ({
  Icon: () => null,
  Modal: (props: Record<string, unknown>) => React.createElement("PaseoModal", props),
  TextInput: (props: Record<string, unknown>) => React.createElement("TextInput", props),
  copyText: () => undefined,
  useToast: () => ({ show: () => undefined }),
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({
  ExternalLink: (props: Record<string, unknown>) => React.createElement("ExternalLink", props),
}));
vi.mock("@getpaseo/plugin/client", () => ({ useRpc: () => webSearch, openExternalUrl: () => undefined }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { Gallery } = await import("./media");
const { UiRuntimeContext } = await import("../runtime");

function hit(url: string, title: string): SearchResult {
  const image = {
    url,
    width: 800,
    height: 600,
    title,
    creator: "Example",
    license: "",
    licenseUrl: null,
    sourceUrl: "https://example.com/source",
  };
  return { ok: true, image, images: [image] };
}

const urlA = "https://img.example.com/a.jpg";
const urlB = "https://img.example.com/b.jpg";

let renderer: TestRenderer.ReactTestRenderer | undefined;

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  webSearch.mockReset();
  loadImage.mockClear();
});

function runtime() {
  return {
    setValue: () => undefined,
    run: async () => undefined,
    openFile: null,
    loadImage,
    readText: null,
    loadAudio: null,
    playAudio: null,
    answer: null,
    dismiss: () => undefined,
    queue: [],
    setQueued: () => undefined,
    queued: () => null,
    superseded: false,
    agentId: null,
    blockKey: null,
    theme: { colors: new Proxy({}, { get: () => "#000" }) },
    monoFont: null,
    compact: false,
    platform: "ios" as const,
  } as never;
}

function imageUris(): string[] {
  return renderer!.root
    .findAll((node) => node.type === "Image")
    .map((node) => (node.props.source as { uri?: string } | undefined)?.uri ?? "");
}

function tilePressable(): TestRenderer.ReactTestInstance {
  const found = renderer!.root.findAll((node) => node.type === "Pressable");
  if (found.length !== 1) throw new Error(`expected one tile pressable, got ${found.length}`);
  return found[0]!;
}

describe("Gallery search tiles", () => {
  it("opens the displayed photo without a new search, and cannot open one before it loads", async () => {
    let resolveSearch!: (result: SearchResult) => void;
    webSearch.mockReturnValue(new Promise<SearchResult>((done) => { resolveSearch = done; }));
    await act(async () => {
      renderer = TestRenderer.create(
        <UiRuntimeContext.Provider value={runtime()}>
          <Gallery props={{ images: [{ query: "sunset", caption: "Sunset caption" }] }} />
        </UiRuntimeContext.Provider>,
      );
    });
    expect(webSearch).toHaveBeenCalledTimes(1);

    expect(renderer!.root.findAll((node) => node.type === "Pressable")).toHaveLength(0);
    expect(imageUris()).not.toContain(urlA);
    expect(webSearch).toHaveBeenCalledTimes(1);

    await act(async () => resolveSearch(hit(urlA, "Photo A")));
    expect(imageUris()).toEqual([urlA]);
    expect(JSON.stringify(renderer!.toJSON())).toContain("Sunset caption");
    expect(renderer!.root.findByType("ExternalLink" as never).props.href).toBe("https://example.com/source");

    // A settings/provider change would now answer a different photo.
    webSearch.mockResolvedValue(hit(urlB, "Photo B"));
    act(() => { (tilePressable().props.onPress as () => void)(); });

    expect(webSearch).toHaveBeenCalledTimes(1);
    expect(imageUris()).toEqual([urlA, urlA]);
    expect(loadImage).toHaveBeenCalledTimes(1);
  });

  it("still opens direct source tiles without searching", async () => {
    await act(async () => {
      renderer = TestRenderer.create(
        <UiRuntimeContext.Provider value={runtime()}>
          <Gallery props={{ images: [urlB] }} />
        </UiRuntimeContext.Provider>,
      );
    });
    await act(async () => { tilePressable().props.onPress(); });
    expect(imageUris()).toEqual([urlB, urlB]);
    expect(webSearch).not.toHaveBeenCalled();
  });
});
