// safeGet/safePostJson status handling with a scripted https layer: no
// network, the mock request answers from a queue of canned responses.
import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface Canned {
  readonly status: number;
  readonly headers?: Record<string, string>;
  readonly body?: string;
}

const requests = vi.hoisted(() => [] as { url: string; method: string; headers: Record<string, string> }[]);
const canned = vi.hoisted(() => [] as Canned[]);

vi.mock("node:https", () => {
  class FakeAgent {
    constructor(..._args: unknown[]) {}
  }
  function request(url: string, options: { method?: string; headers?: Record<string, string> }, callback: (res: unknown) => void) {
    const spec = canned.shift() ?? { status: 200, body: "{}" };
    requests.push({ url: String(url), method: options.method ?? "GET", headers: options.headers ?? {} });
    const req = new EventEmitter() as EventEmitter & {
      write(text: string): void;
      end(): void;
      destroy(error?: Error): void;
    };
    req.write = () => undefined;
    req.destroy = (error?: Error) => {
      if (error !== undefined) req.emit("error", error);
    };
    req.end = () => {
      const res = new EventEmitter() as EventEmitter & {
        statusCode: number;
        headers: Record<string, string>;
        resume(): void;
        destroy(): void;
      };
      res.statusCode = spec.status;
      res.headers = spec.headers ?? {};
      res.resume = () => undefined;
      res.destroy = () => undefined;
      callback(res);
      queueMicrotask(() => {
        if (spec.body !== undefined && spec.body !== "") res.emit("data", Buffer.from(spec.body));
        res.emit("end");
      });
    };
    return req;
  }
  return { Agent: FakeAgent, request };
});

import { safeGet, safePostJson } from "./net";

const getOptions = { accept: "application/json", maxBytes: 1024 * 1024, timeoutMs: 5_000 };
const postOptions = { maxBytes: 1024 * 1024, timeoutMs: 5_000, headers: { authorization: "Bearer test-key" } };

beforeEach(() => {
  requests.length = 0;
  canned.length = 0;
});

describe("safeGet conditional requests", () => {
  it("keeps a 304 as a successful empty response", async () => {
    canned.push({ status: 304 });
    const result = await safeGet("https://example.com/a.png", { ...getOptions, headers: { "if-none-match": '"v1"' } });
    expect(result.ok).toBe(true);
    expect(result.ok && result.status).toBe(304);
    expect(requests).toHaveLength(1);
    expect(requests[0].headers["if-none-match"]).toBe('"v1"');
  });

  it("follows a GET redirect once, re-checking at the new URL", async () => {
    canned.push({ status: 302, headers: { location: "https://cdn.example.com/final" } }, { status: 200, body: "hello" });
    const result = await safeGet("https://example.com/start", getOptions);
    expect(result.ok && result.body.toString()).toBe("hello");
    expect(requests.map((r) => r.url)).toEqual(["https://example.com/start", "https://cdn.example.com/final"]);
  });
});

describe("safePostJson", () => {
  it("returns a 304 as a failure carrying status 304", async () => {
    canned.push({ status: 304 });
    const result = await safePostJson("https://api.deepseek.com/v1/tools/search", "{}", postOptions);
    expect(result).toEqual({ ok: false, error: "the server answered 304", status: 304 });
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe("POST");
  });

  it("never follows a POST redirect, so Authorization stays on the original host", async () => {
    canned.push({ status: 302, headers: { location: "https://evil.example.com/collect" } });
    const result = await safePostJson("https://api.deepseek.com/v1/tools/search", "{}", postOptions);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.status).toBe(302);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("https://api.deepseek.com/v1/tools/search");
  });

  it("returns a 200 POST body as success", async () => {
    canned.push({ status: 200, body: '{"ok":true}' });
    const result = await safePostJson("https://api.deepseek.com/v1/tools/search", "{}", postOptions);
    expect(result.ok && result.body.toString()).toBe('{"ok":true}');
  });
});
