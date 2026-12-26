import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Fetched, Posted } from "./net";

const postJson = vi.hoisted(() =>
  vi.fn<(url: string, body: string, options?: { headers?: Record<string, string> }) => Promise<Posted>>(),
);

vi.mock("./net", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./net")>();
  return { ...actual, safePostJson: postJson };
});

import {
  commonsDriver,
  deepseekDriver,
  imageSearchChain,
  type ImageSearchContext,
} from "./imageProviders";

function deepseekBody(results: unknown[]): Buffer {
  return Buffer.from(JSON.stringify({ type: "text_to_image", results }));
}

const DS_RESULT = {
  image: { originurl: "https://img.example.com/a.png", image_alt: "西湖日落", url: "https://cdn.example.com/a", thumbnail_url: "https://cdn.example.com/a?thumb=1" },
  rerank_score: 3,
  title: "西湖日落",
  url: "https://example.com/a",
  site_name: "Example",
};

function ctx(overrides: Partial<ImageSearchContext> = {}): ImageSearchContext {
  return {
    apiGet: async () => ({ ok: true, status: 200, url: "https://commons.wikimedia.org/w/api.php", headers: {}, body: Buffer.from("{}") }) as Fetched,
    throughApiLimiter: async (task) => task(),
    resolveDeepseekKey: async () => "test-key",
    sleep: async () => undefined,
    parseJson: (body) => {
      try {
        return JSON.parse(body.toString("utf8"));
      } catch {
        return undefined;
      }
    },
    ...overrides,
  };
}

const COMMONS_PAGE = {
  query: {
    pages: [
      {
        index: 1,
        title: "File:Sunset over West Lake.jpg",
        imageinfo: [
          {
            mime: "image/jpeg",
            width: 1600,
            height: 1200,
            thumburl: "https://upload.wikimedia.org/thumb/x.jpg",
            thumbwidth: 1280,
            thumbheight: 960,
            descriptionurl: "https://commons.wikimedia.org/wiki/File:Sunset_over_West_Lake.jpg",
            extmetadata: {},
          },
        ],
      },
    ],
  },
};

beforeEach(() => postJson.mockReset());

describe("deepseekDriver", () => {
  it("returns ranked photos and sends the key as a header POST", async () => {
    let seenAuth = "";
    postJson.mockImplementation(async (_url, _body, options) => {
      seenAuth = (options?.headers?.authorization ?? "") as string;
      return { ok: true, status: 200, url: "https://api.deepseek.com/v1/tools/search", headers: {}, body: deepseekBody([DS_RESULT]) };
    });
    const result = await deepseekDriver.search("西湖日落", ctx());
    expect(result.answered).toBe(true);
    expect(result.founds).toHaveLength(1);
    expect(result.founds[0].title).toBe("西湖日落");
    expect(seenAuth).toBe("Bearer test-key");
  });

  it("retries a 429 once with backoff, then answers", async () => {
    postJson
      .mockResolvedValueOnce({ ok: false, error: "the server answered 429", status: 429 })
      .mockResolvedValueOnce({ ok: true, status: 200, url: "https://api.deepseek.com/v1/tools/search", headers: {}, body: deepseekBody([DS_RESULT]) });
    const result = await deepseekDriver.search("西湖日落", ctx());
    expect(result.founds).toHaveLength(1);
    expect(postJson).toHaveBeenCalledTimes(2);
  });

  it("reports not-configured without calling the API when there is no key", async () => {
    const result = await deepseekDriver.search("西湖日落", ctx({ resolveDeepseekKey: async () => null }));
    expect(result.answered).toBe(false);
    expect(result.failure?.error).toContain("no DeepSeek API key");
    expect(postJson).not.toHaveBeenCalled();
  });
});

describe("commonsDriver", () => {
  it("picks the first qualifying Commons photo", async () => {
    const result = await commonsDriver.search(
      "West Lake sunset",
      ctx({
        apiGet: async () => ({ ok: true, status: 200, url: "https://commons.wikimedia.org/", headers: {}, body: Buffer.from(JSON.stringify(COMMONS_PAGE)) }),
      }),
    );
    expect(result.founds).toHaveLength(1);
    expect(result.founds[0].sourceUrl).toContain("commons.wikimedia.org");
  });

  const QUERY = "modern cafe timber facade windows storefront";
  const emptyPage = { ok: true, status: 200, url: "https://commons.wikimedia.org/", headers: {}, body: Buffer.from(JSON.stringify({ query: { pages: [] } })) } as Fetched;

  it("stops after a fetch failure instead of trying simpler variants", async () => {
    const apiGet = vi
      .fn<ImageSearchContext["apiGet"]>()
      .mockResolvedValueOnce(emptyPage)
      .mockResolvedValueOnce({ ok: false, error: "the server answered 403" });
    const result = await commonsDriver.search(QUERY, ctx({ apiGet }));
    expect(result.answered).toBe(false);
    expect(result.failure?.error).toContain("403");
    expect(apiGet).toHaveBeenCalledTimes(2);
  });

  it("reports busy-exhausted as unanswered even after an earlier empty variant", async () => {
    const busy = { ok: true, status: 200, url: "https://commons.wikimedia.org/", headers: {}, body: Buffer.from(JSON.stringify({ error: { code: "cirrussearch-too-busy-error" } })) } as Fetched;
    const apiGet = vi.fn<ImageSearchContext["apiGet"]>().mockResolvedValueOnce(emptyPage).mockResolvedValue(busy);
    const result = await commonsDriver.search(QUERY, ctx({ apiGet }));
    expect(result.answered).toBe(false);
    expect(result.failure?.error).toContain("search is busy");
  });

  it("treats a Commons error body under HTTP 200 as busy, not an answer", async () => {
    const busy = { error: { code: "cirrussearch-too-busy-error" } };
    const result = await commonsDriver.search(
      "West Lake sunset",
      ctx({ apiGet: async () => ({ ok: true, status: 200, url: "https://commons.wikimedia.org/", headers: {}, body: Buffer.from(JSON.stringify(busy)) }) }),
    );
    expect(result.answered).toBe(false);
    expect(result.founds).toEqual([]);
    expect(result.failure?.error).toContain("search is busy");
  });
});

describe("imageSearchChain", () => {
  it("auto skips DeepSeek without a key, and keeps Commons as the floor", async () => {
    expect((await imageSearchChain("auto", ctx({ resolveDeepseekKey: async () => null }))).map((d) => d.id)).toEqual(["commons"]);
    expect((await imageSearchChain("auto", ctx())).map((d) => d.id)).toEqual(["deepseek", "commons"]);
  });

  it("pinned choices run exactly their driver", async () => {
    expect((await imageSearchChain("deepseek", ctx({ resolveDeepseekKey: async () => null }))).map((d) => d.id)).toEqual(["deepseek"]);
    expect((await imageSearchChain("commons", ctx())).map((d) => d.id)).toEqual(["commons"]);
  });
});