import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Fetched, Posted } from "./net";

const safeGetMock = vi.hoisted(() => vi.fn<(url: string) => Promise<Fetched>>());
const safePostJsonMock = vi.hoisted(() => vi.fn<typeof import("./net").safePostJson>());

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

describe("DeepSeek key snapshot", () => {
  const authOf = (call: number) => safePostJsonMock.mock.calls[call]?.[2].headers?.authorization;

  it("reads the key once per auto search and reuses it across bucket, chain and retries, never in the cache key", async () => {
    const resolveKey = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce("secret-A")
      .mockResolvedValue("secret-B");
    safePostJsonMock
      .mockResolvedValueOnce({ ok: false, error: "the server answered 503", status: 503 })
      .mockResolvedValue(deepseekHit("DeepSeek sunset"));
    const web = autoLookups(resolveKey);
    const first = await web.search("sunset over the lake");
    expect(first.ok && first.image.title).toBe("DeepSeek sunset");
    expect(resolveKey).toHaveBeenCalledTimes(1);
    expect(authOf(0)).toBe("Bearer secret-A");
    expect(authOf(1)).toBe("Bearer secret-A");
    expect(JSON.stringify(first)).not.toContain("secret-A");
    expect(JSON.stringify(first)).not.toContain("secret-B");
    // A rotated key is the same bucket (availability only), so the second
    // search is served from cache with no new POST.
    const second = await web.search("sunset over the lake");
    expect(second.ok && second.image.title).toBe("DeepSeek sunset");
    expect(resolveKey).toHaveBeenCalledTimes(2);
    expect(safePostJsonMock).toHaveBeenCalledTimes(2);
  });

  it("uses a null snapshot for bucket and chain even if a key appears right after", async () => {
    const resolveKey = vi.fn<() => Promise<string | null>>().mockResolvedValueOnce(null).mockResolvedValue("secret-A");
    safeGetMock.mockResolvedValue(commonsPage("Commons sunset"));
    const web = autoLookups(resolveKey);
    const first = await web.search("sunset over the lake");
    expect(first.ok && first.image.title).toContain("Commons");
    expect(resolveKey).toHaveBeenCalledTimes(1);
    expect(safePostJsonMock).not.toHaveBeenCalled();
  });

  it("never reads the key for Commons-only or when lookups are off", async () => {
    const resolveKey = vi.fn<() => Promise<string | null>>().mockResolvedValue("secret-A");
    safeGetMock.mockResolvedValue(commonsPage("Commons sunset"));
    const commons = createWebLookups(async () => true, () => true, async () => "commons", resolveKey);
    expect((await commons.search("sunset")).ok).toBe(true);
    const off = createWebLookups(async () => false, () => false, async () => "auto", resolveKey);
    expect(await off.search("sunset")).toMatchObject({ ok: false, off: true });
    expect(resolveKey).not.toHaveBeenCalled();
  });
});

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

const DAY_MS = 86_400_000;
const T0 = 1_700_000_000_000;
const deepseekDown: Posted = { ok: false, error: "the server answered 403", status: 403 };
const commonsDown: Fetched = { ok: false, error: "the server answered 403" };

describe("stale remembered photos", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function pinned(provider: "deepseek" | "commons" | "auto", resolveKey: () => Promise<string | null> = async () => "test-key") {
    return createWebLookups(async () => true, () => true, async () => provider, resolveKey);
  }

  it("refreshes a DeepSeek hit at 5 days and serves the new photo", async () => {
    safePostJsonMock.mockResolvedValueOnce(deepseekHit("DeepSeek day zero"));
    safePostJsonMock.mockResolvedValueOnce(deepseekHit("DeepSeek day five"));
    const web = pinned("deepseek");
    expect((await web.search("sunset")).ok).toBe(true);
    vi.setSystemTime(T0 + 4 * DAY_MS);
    const day4 = await web.search("sunset");
    expect(day4.ok && day4.image.title).toBe("DeepSeek day zero");
    expect(safePostJsonMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(T0 + 5 * DAY_MS);
    const day5 = await web.search("sunset");
    expect(day5.ok && day5.image.title).toBe("DeepSeek day five");
    expect(safePostJsonMock).toHaveBeenCalledTimes(2);
  });

  it("serves a remembered DeepSeek photo when refresh fails before day 7, and never at or after day 7", async () => {
    safePostJsonMock.mockResolvedValue(deepseekHit("DeepSeek sunset"));
    safeGetMock.mockResolvedValue(commonsDown);
    const web = pinned("auto");
    const seeded = await web.search("sunset over the lake");
    expect(seeded.ok && seeded.image.title).toBe("DeepSeek sunset");

    safePostJsonMock.mockResolvedValue(deepseekDown);
    vi.setSystemTime(T0 + 6 * DAY_MS);
    const day6 = await web.search("sunset over the lake");
    expect(day6.ok && day6.image.title).toBe("DeepSeek sunset");

    vi.setSystemTime(T0 + 7 * DAY_MS - 1);
    expect((await web.search("sunset over the lake")).ok).toBe(true);

    vi.setSystemTime(T0 + 7 * DAY_MS);
    expect((await web.search("sunset over the lake")).ok).toBe(false);
    vi.setSystemTime(T0 + 30 * DAY_MS);
    expect((await web.search("sunset over the lake")).ok).toBe(false);
  });

  it("recovers with a fresh photo after the stale window once a provider answers again", async () => {
    safePostJsonMock.mockResolvedValue(deepseekHit("DeepSeek old"));
    safeGetMock.mockResolvedValue(commonsDown);
    const web = pinned("deepseek");
    await web.search("sunset");
    safePostJsonMock.mockResolvedValue(deepseekDown);
    vi.setSystemTime(T0 + 8 * DAY_MS);
    expect((await web.search("sunset")).ok).toBe(false);

    safePostJsonMock.mockResolvedValue(deepseekHit("DeepSeek recovered"));
    const recovered = await web.search("sunset");
    expect(recovered.ok && recovered.image.title).toBe("DeepSeek recovered");
    const postCalls = safePostJsonMock.mock.calls.length;
    const cached = await web.search("sunset");
    expect(cached.ok && cached.image.title).toBe("DeepSeek recovered");
    expect(safePostJsonMock.mock.calls.length).toBe(postCalls);
  });

  it("serves an expired Commons photo when Commons is down, however old", async () => {
    safeGetMock.mockResolvedValue(commonsPage("Commons sunset"));
    const web = pinned("commons");
    const seeded = await web.search("sunset");
    expect(seeded.ok && seeded.image.title).toContain("Commons");

    safeGetMock.mockResolvedValue(commonsDown);
    vi.setSystemTime(T0 + 31 * DAY_MS);
    const stale = await web.search("sunset");
    expect(stale.ok && stale.image.title).toContain("Commons");
    vi.setSystemTime(T0 + 365 * DAY_MS);
    expect((await web.search("sunset")).ok).toBe(true);
  });

  it("auto judges a remembered photo by the provider that found it, not by the bucket", async () => {
    // Key present, so the bucket is auto-deepseek; but DeepSeek is down and
    // Commons is the provider that actually found this photo.
    safePostJsonMock.mockResolvedValue(deepseekDown);
    safeGetMock.mockResolvedValue(commonsPage("Commons via auto"));
    const web = pinned("auto");
    const seeded = await web.search("sunset over the lake");
    expect(seeded.ok && seeded.image.title).toContain("Commons via auto");

    safeGetMock.mockResolvedValue(commonsDown);
    vi.setSystemTime(T0 + 31 * DAY_MS);
    const stale = await web.search("sunset over the lake");
    expect(stale.ok && stale.image.title).toContain("Commons via auto");
  });

  it("auto prefers a live Commons answer over a stale DeepSeek photo", async () => {
    safePostJsonMock.mockResolvedValue(deepseekHit("DeepSeek sunset"));
    const web = pinned("auto");
    await web.search("sunset over the lake");

    safePostJsonMock.mockResolvedValue(deepseekDown);
    safeGetMock.mockResolvedValue(commonsPage("Commons fresh"));
    vi.setSystemTime(T0 + 6 * DAY_MS);
    const refreshed = await web.search("sunset over the lake");
    expect(refreshed.ok && refreshed.image.title).toContain("Commons fresh");
  });

  it("checks expiry after the refresh finishes", async () => {
    safePostJsonMock.mockResolvedValueOnce(deepseekHit("DeepSeek sunset")).mockImplementationOnce(async () => {
      vi.setSystemTime(T0 + 7 * DAY_MS);
      return deepseekDown;
    });
    const web = pinned("deepseek");
    await web.search("sunset");
    vi.setSystemTime(T0 + 7 * DAY_MS - 1);
    expect((await web.search("sunset")).ok).toBe(false);
  });

  it("caches a successful empty refresh instead of returning the old photo", async () => {
    safePostJsonMock.mockResolvedValue(deepseekHit("DeepSeek sunset"));
    const web = pinned("deepseek");
    await web.search("sunset");

    safePostJsonMock.mockResolvedValue(deepseekResult("none", []));
    vi.setSystemTime(T0 + 6 * DAY_MS);
    expect((await web.search("sunset")).ok).toBe(false);
    expect((await web.search("sunset")).ok).toBe(false);
    expect(safePostJsonMock).toHaveBeenCalledTimes(2);
  });
});
