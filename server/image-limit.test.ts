import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import contribute from "../index.server";
import { galleryImageRpc, loadImageRpc, webImageRpc } from "../shared/rpc";
import { genuiSettings } from "../shared/settings";
import { agentStorageDir, loadGalleryImage, type LoadedImage } from "./data-source";
import { safeGet } from "./web/net";

vi.mock("./web/net", () => ({ safeGet: vi.fn() }));

const MiB = 1024 * 1024;

// Run the registered RPCs with a host that can change settings without restarting.
function host({ maxImageMiB, failInitialRead }: { maxImageMiB?: number; failInitialRead?: boolean } = {}) {
  const state = (limit?: number) => ({
    status: "ready" as const,
    values: genuiSettings.schema.parse({ maxImageMiB: limit }),
  });
  let current = state(maxImageMiB);
  const read = vi.fn(async () => current);
  if (failInitialRead) read.mockRejectedValueOnce(new Error("settings unavailable"));
  let notify: (next: typeof current) => void;
  type Handler = (input: Record<string, string>, context: object) => Promise<LoadedImage>;
  const handlers = new Map<string, Handler>();
  contribute({
    registerSettings: () => ({
      read,
      subscribe: (fn: typeof notify) => {
        notify = fn;
        return () => {};
      },
    }),
    handle: ({ name }: { name: string }, handler: Handler) => handlers.set(name, handler),
    before: vi.fn(),
    on: vi.fn(),
  } as any);
  const paseo = { agents: { ref: () => ({ current: () => ({ cwd: process.cwd() }) }) } };
  return {
    load: (agentId: string) =>
      handlers.get(loadImageRpc.name)!({ agentId, path: "$BB_THREAD_STORAGE/test.svg" }, { paseo }),
    gallery: () => handlers.get(galleryImageRpc.name)!({ path: "images/bell.svg" }, {}),
    web: (url: string) => handlers.get(webImageRpc.name)!({ url }, {}),
    change(limit: number) {
      current = state(limit);
      notify(current);
    },
  };
}

describe("maximum image size", () => {
  beforeEach(() => {
    vi.mocked(safeGet).mockReset();
  });

  it("keeps the default for existing hosts and accepts only whole MiB from 1 to 64", () => {
    const { schema } = genuiSettings;
    expect(schema.parse({ webLookups: false }).maxImageMiB).toBe(5);
    for (const maxImageMiB of [1, 8, 64]) expect(schema.safeParse({ maxImageMiB }).success).toBe(true);
    for (const maxImageMiB of [0, -1, 1.5, 65, "8"]) expect(schema.safeParse({ maxImageMiB }).success).toBe(false);
  });

  it("applies the saved limit on the first read and respects the exact byte boundary after changes", async () => {
    const agentId = randomUUID();
    const dir = agentStorageDir(agentId);
    await mkdir(dir, { recursive: true });
    try {
      const rpc = host({ maxImageMiB: 6 });
      await writeFile(path.join(dir, "test.svg"), "<svg/>".padEnd(6 * MiB));
      expect((await rpc.load(agentId)).ok).toBe(true);
      rpc.change(5);
      expect(await rpc.load(agentId)).toMatchObject({ ok: false, error: expect.stringContaining("5242880-byte") });
      rpc.change(8);
      expect((await rpc.load(agentId)).ok).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("uses the default after a failed initial settings read and picks up later updates", async () => {
    const rpc = host({ failInitialRead: true });
    const url = "https://example.org/image.svg";
    const get = vi.mocked(safeGet).mockResolvedValue({ ok: false, error: "offline" });
    expect((await rpc.gallery()).ok).toBe(true);
    await rpc.web(url);
    expect(get).toHaveBeenLastCalledWith(url, expect.objectContaining({ maxBytes: 5 * MiB }));
    rpc.change(8);
    await rpc.web(url);
    expect(get).toHaveBeenLastCalledWith(url, expect.objectContaining({ maxBytes: 8 * MiB }));
  });

  it("enforces the same byte limit for gallery images", async () => {
    expect((await loadGalleryImage("images/bell.svg", 1)).ok).toBe(false);
    expect((await loadGalleryImage("images/bell.svg", MiB)).ok).toBe(true);
  });

  it("checks cached web images against a lower limit, even if the new request fails", async () => {
    const rpc = host();
    const url = "https://example.org/image.svg";
    const get = vi.mocked(safeGet);
    get.mockResolvedValueOnce({
      ok: true,
      url,
      status: 200,
      headers: { "content-type": "image/svg+xml" },
      body: Buffer.from("<svg/>".padEnd(MiB + 1)),
    }).mockResolvedValueOnce({ ok: false, error: "too large" });
    expect((await rpc.web(url)).ok).toBe(true);
    expect(get).toHaveBeenCalledWith(url, expect.objectContaining({ maxBytes: 5 * MiB }));
    rpc.change(2);
    expect((await rpc.web(url)).ok).toBe(true);
    expect(get).toHaveBeenCalledTimes(1);
    rpc.change(1);
    expect(await rpc.web(url)).toEqual({ ok: false, error: "too large" });
    expect(get).toHaveBeenLastCalledWith(url, expect.objectContaining({ maxBytes: MiB }));
  });
});
