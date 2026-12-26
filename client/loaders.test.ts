import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useImageSearch, type SearchResult } from "./loaders";

const webSearch = vi.hoisted(() => vi.fn<() => Promise<SearchResult>>());
vi.mock("@getpaseo/plugin/client", () => ({ useRpc: () => webSearch }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function hit(title: string): SearchResult {
  const image = {
    url: "https://img.example.com/a.jpg", width: 800, height: 600, title,
    creator: "Example", license: "", licenseUrl: null, sourceUrl: "https://example.com/a",
  };
  return { ok: true, image, images: [image] };
}

function Search({ report }: { report: (result: SearchResult | null) => void }) {
  report(useImageSearch("sunset"));
  return null;
}

const renderers: TestRenderer.ReactTestRenderer[] = [];
async function mount() {
  const report = vi.fn();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => { renderer = TestRenderer.create(React.createElement(Search, { report })); });
  renderers.push(renderer);
  return { renderer, report };
}

afterEach(() => {
  for (const renderer of renderers.splice(0)) act(() => renderer.unmount());
  webSearch.mockReset();
});

describe("useImageSearch", () => {
  it("shares pending requests, keeps mounted results stable and refreshes on remount", async () => {
    let resolve!: (result: SearchResult) => void;
    webSearch.mockReturnValue(new Promise<SearchResult>((done) => { resolve = done; }));
    const { renderer, report } = await mount();
    const second = await mount();
    expect(webSearch).toHaveBeenCalledTimes(1);
    await act(async () => resolve(hit("First")));
    expect(report).toHaveBeenLastCalledWith(hit("First"));
    expect(second.report).toHaveBeenLastCalledWith(hit("First"));
    await act(async () => renderer.update(React.createElement(Search, { report })));
    expect(webSearch).toHaveBeenCalledTimes(1);
    webSearch.mockResolvedValue(hit("Changed provider"));
    expect((await mount()).report).toHaveBeenLastCalledWith(hit("Changed provider"));
    expect(webSearch).toHaveBeenCalledTimes(2);
  });

  it("releases a failed search so a later mount can recover", async () => {
    webSearch.mockRejectedValueOnce(new Error("rpc down")).mockResolvedValue(hit("Recovered"));
    expect((await mount()).report).toHaveBeenLastCalledWith({ ok: false, error: "rpc down" });
    expect((await mount()).report).toHaveBeenLastCalledWith(hit("Recovered"));
  });
});
