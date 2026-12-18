// readStorage and writeStorage on web, with a localStorage that can run full.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));

const { readStorage, writeStorage } = await import("./web");

const saved = new Map<string, string>();
let full = false;

beforeEach(() => {
  saved.clear();
  full = false;
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new Error("QuotaExceededError");
      saved.set(key, value);
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("storage when localStorage is full", () => {
  it("reads back a value whose write failed instead of the stale saved one", () => {
    writeStorage("quota:stale", "old");
    full = true;
    writeStorage("quota:stale", "new");
    expect(saved.get("quota:stale")).toBe("old");
    expect(readStorage("quota:stale")).toBe("new");
  });

  it("reads back a value whose first write failed", () => {
    full = true;
    writeStorage("quota:first", "comment");
    expect(readStorage("quota:first")).toBe("comment");
  });

  it("reads localStorage again once a later write succeeds", () => {
    full = true;
    writeStorage("quota:recovered", "in memory");
    full = false;
    writeStorage("quota:recovered", "saved");
    saved.set("quota:recovered", "changed elsewhere");
    expect(readStorage("quota:recovered")).toBe("changed elsewhere");
  });
});
