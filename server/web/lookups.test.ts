import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Fetched, Posted } from "./net";

const safeGetMock = vi.hoisted(() => vi.fn<(url: string) => Promise<Fetched>>());
const safePostJsonMock = vi.hoisted(() => vi.fn<() => Promise<Posted>>());

vi.mock("./net", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./net")>();
  return { ...actual, safeGet: safeGetMock, safePostJson: safePostJsonMock };
});

import { createWebLookups } from "./lookups";

function commonsPage(title: string): Fetched {
  return {
    ok: true,
    status: 200,
    url: "https://commons.wikimedia.org/w/api.php",
    headers: {},
    body: Buffer.from(
      JSON.stringify({
        query: {
          pages: [
            {
              index: 1,
              title: `File:${title}.jpg`,
              imageinfo: [
                {
                  mime: "image/jpeg",
                  width: 1600,
                  height: 1200,
                  thumburl: "https://upload.wikimedia.org/x.jpg",
                  thumbwidth: 1280,
                  thumbheight: 960,
                  descriptionurl: "https://commons.wikimedia.org/wiki/File:X.jpg",
                  extmetadata: {},
                },
              ],
            },
          ],
        },
      }),
    ),
  };
}

const commonsEmpty: Fetched = {
  ok: true,
  status: 200,
  url: "https://commons.wikimedia.org/w/api.php",
  headers: {},
  body: Buffer.from(JSON.stringify({ query: { pages: [] } })),
};

function deepseekResult(title: string, results: unknown[]): Posted {
  return {
    ok: true,
    status: 200,
    url: "https://api.deepseek.com/v1/tools/search",
    headers: {},
    body: Buffer.from(JSON.stringify({ type: "text_to_image", results })),
  };
}

const deepseekHit = (title: string): Posted =>
  deepseekResult(title, [
    {
      image: {
        originurl: "https://img.example.com/a.png",
        image_alt: title,
        url: "https://cdn.example.com/a",
        thumbnail_url: "https://cdn.example.com/a?t=1",
      },
      rerank_score: 3,
      title,
      url: "https://example.com/a",
      site_name: "Example",
    },
  ]);

beforeEach(() => {
  safeGetMock.mockReset();
  safePostJsonMock.mockReset();
});

function autoLookups(resolveKey: () => Promise<string | null>) {
  return createWebLookups(async () => true, () => true, async () => "auto", resolveKey);
}

describe("auto cache buckets", () => {
  it("stops serving a cached Commons hit once a DeepSeek key appears", async () => {
    let key: string | null = null;
    safeGetMock.mockResolvedValue(commonsPage("Commons sunset"));
    safePostJsonMock.mockResolvedValue(deepseekHit("DeepSeek sunset"));
    const web = autoLookups(async () => key);
    const first = await web.search("sunset over the lake");
    expect(first.ok && first.image.title).toContain("Commons");
    key = "test-key";
    const second = await web.search("sunset over the lake");
    expect(second.ok && second.image.title).toBe("DeepSeek sunset");
    expect(safePostJsonMock).toHaveBeenCalled();
  });

  it("does not cache a miss when another provider failed", async () => {
    safePostJsonMock.mockResolvedValue(deepseekResult("none", []));
    safeGetMock.mockResolvedValue({ ok: false, error: "the server answered 403" });
    const web = autoLookups(async () => "test-key");
    expect((await web.search("a very specific query")).ok).toBe(false);
    const postCalls = safePostJsonMock.mock.calls.length;
    expect((await web.search("a very specific query")).ok).toBe(false);
    expect(safePostJsonMock.mock.calls.length).toBeGreaterThan(postCalls);
  });

  it("caches a miss when every provider answered empty", async () => {
    safePostJsonMock.mockResolvedValue(deepseekResult("none", []));
    safeGetMock.mockResolvedValue(commonsEmpty);
    const web = autoLookups(async () => "test-key");
    expect((await web.search("nothing matches this")).ok).toBe(false);
    const postCalls = safePostJsonMock.mock.calls.length;
    expect((await web.search("nothing matches this")).ok).toBe(false);
    expect(safePostJsonMock.mock.calls.length).toBe(postCalls);
  });
});