// Real request-construction path (no https mock): a DeepSeek key holding a
// newline makes node:https throw synchronously when the Authorization
// header is built. safePostJson must turn that into a sanitized failure
// value, and auto mode must fall through to Commons. Only safeGet is
// stubbed (for Commons); safePostJson is the real implementation.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Fetched } from "./net";

const safeGetMock = vi.hoisted(() => vi.fn<(url: string) => Promise<Fetched>>());

vi.mock("./net", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./net")>();
  return { ...actual, safeGet: safeGetMock };
});

import { safePostJson } from "./net";
import { createWebLookups } from "./lookups";

const SECRET = "sk-live-secret-value";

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

beforeEach(() => {
  safeGetMock.mockReset();
});

describe("safePostJson with an unbuildable request", () => {
  it("resolves to a sanitized failure instead of throwing on a newline in the key", async () => {
    const result = await safePostJson("https://api.deepseek.com/v1/tools/search", '{"type":"text_to_image"}', {
      maxBytes: 1024 * 1024,
      timeoutMs: 5_000,
      headers: { authorization: `Bearer ${SECRET}\ninjected` },
    });
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toBe("the request could not be sent");
    expect(result.ok === false && result.error).not.toContain(SECRET);
    expect(result.ok === false && result.error).not.toContain("injected");
  });
});

describe("auto mode with an unbuildable DeepSeek request", () => {
  it("falls back to Commons and never surfaces the key", async () => {
    safeGetMock.mockResolvedValue(commonsPage("Commons fallback sunset"));
    const web = createWebLookups(async () => true, () => true, async () => "auto", async () => `${SECRET}\ninjected`);
    const result = await web.search("sunset over the lake");
    expect(result.ok).toBe(true);
    expect(result.ok && result.image.title).toContain("Commons fallback");
    expect(safeGetMock).toHaveBeenCalled();
  });
});
