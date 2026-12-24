import { describe, expect, it } from "vitest";
import { WebCache } from "./cache";

describe("web cache admission", () => {
  const budget = 1024;
  const meta = JSON.stringify({ mime: "image/png" });

  it("skips oversized entries without evicting other keys or replacing the old value", () => {
    const cache = new WebCache(budget, () => 0);
    const original = Buffer.from("small");
    cache.put("existing", original, meta, 1000);
    const used = cache.size();
    // The body alone fits. Metadata and per-entry overhead put it over budget.
    const overhead = used - original.length;
    const oversized = Buffer.alloc(budget - overhead + 1);
    cache.put("new", oversized, meta, 1000);
    expect(cache.get("new")).toBeNull();
    expect(cache.get("existing")?.body).toBe(original);
    cache.put("existing", oversized, meta, 1000);
    expect(cache.get("existing")?.body).toBe(original);
    expect(cache.size()).toBe(used);
  });

  it("keeps an entry that fits exactly after evicting older entries", () => {
    const cache = new WebCache(budget, () => 0);
    cache.put("old", Buffer.alloc(0), meta, 1000);
    const exact = Buffer.alloc(budget - cache.size());
    cache.put("image", exact, meta, 1000);
    expect(cache.get("old")).toBeNull();
    expect(cache.get("image")?.body).toBe(exact);
    expect(cache.size()).toBe(budget);
  });

  it("accounts for UTF-8 metadata when renewing an entry", () => {
    let now = 0;
    const cache = new WebCache(budget, () => now);
    const body = Buffer.from("image");
    cache.put("image", body, "", 10);
    const used = cache.size();
    now = 10;
    cache.renew("image", "图", 10);
    expect(cache.size()).toBe(used + Buffer.byteLength("图"));
    expect(cache.get("image")).toEqual({ body, meta: "图", expired: false });
    cache.renew("image", "x".repeat(budget), 100);
    now = 20;
    expect(cache.get("image")).toEqual({ body, meta: "图", expired: true });
  });
});
