// The plugin's one way onto the network: GET over https to public addresses
// only. Every hop of a redirect is checked again, and the address check runs
// inside the connection's own DNS lookup, so the address that was checked is
// the address connected to (no DNS-rebinding window). Bodies are capped and
// requests time out; failures are values with a short reason, never throws.
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import type { IncomingHttpHeaders } from "node:http";
import { Agent, request } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { isPublicAddress } from "./address";

/** Names this plugin to every service, as their usage policies require. */
export const USER_AGENT = "bb-plugin-genui/0.1 (Generative UI plugin for bb; https://getbb.app)";

const MAX_REDIRECTS = 5;
/** A connection that goes quiet this long is dropped, whatever the overall deadline. */
const IDLE_MS = 8_000;

export interface GetOptions {
  /** The Accept header. */
  readonly accept: string;
  readonly maxBytes: number;
  /** Deadline for the whole request, redirects included. */
  readonly timeoutMs: number;
  /** Extra request headers (conditional-request validators). */
  readonly headers?: Readonly<Record<string, string>>;
}

export interface PostJsonOptions {
  readonly maxBytes: number;
  /** Deadline for the whole request. */
  readonly timeoutMs: number;
  /** Extra request headers (Authorization for the one fixed API host). */
  readonly headers?: Readonly<Record<string, string>>;
}

/** A POST failure keeps the HTTP status when the server answered, so callers can tell 401 from 429. */
export type Posted =
  | { readonly ok: true; readonly status: 200; readonly url: string; readonly headers: IncomingHttpHeaders; readonly body: Buffer }
  | { readonly ok: false; readonly error: string; readonly status?: number };

export type Fetched =
  | {
      readonly ok: true;
      /** 200, or 304 when validators were sent and still hold (empty body). */
      readonly status: 200 | 304;
      /** The final URL after redirects. */
      readonly url: string;
      readonly headers: IncomingHttpHeaders;
      readonly body: Buffer;
    }
  | { readonly ok: false; readonly error: string };

class Refused extends Error {}

/** Resolves like dns.lookup, but fails unless every address is public. */
const publicLookup = ((hostname: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
  dnsLookup(hostname, { all: true, verbatim: true }, (error, addresses: LookupAddress[]) => {
    if (error) {
      callback(error);
      return;
    }
    if (addresses.length === 0 || addresses.some((entry) => !isPublicAddress(entry.address))) {
      callback(new Refused(`${hostname} is not on the public internet`));
      return;
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
}) as unknown as LookupFunction;

const agent = new Agent({ keepAlive: true, maxSockets: 6, lookup: publicLookup });

/** Why `url` may not be fetched, or null when it may. */
export function refusal(url: URL): string | null {
  if (url.protocol !== "https:") return "only https links can be fetched";
  if (url.username !== "" || url.password !== "") return "links with credentials can't be fetched";
  if (url.port !== "") return "only the standard https port is allowed";
  const host = url.hostname.startsWith("[") ? url.hostname.slice(1, -1) : url.hostname;
  if (host === "") return "the link has no host";
  if (isIP(host) !== 0 && !isPublicAddress(host)) return `${host} is not on the public internet`;
  return null;
}

type Hop =
  | { readonly kind: "redirect"; readonly location: string | undefined }
  | { readonly kind: "done"; readonly status: 200 | 304; readonly headers: IncomingHttpHeaders; readonly body: Buffer }
  | { readonly kind: "failed"; readonly error: string; readonly status?: number };

function failure(cause: unknown, deadline: AbortSignal): string {
  if (deadline.aborted) return "the request timed out";
  if (cause instanceof Refused) return cause.message;
  const code = typeof cause === "object" && cause !== null && "code" in cause ? String(cause.code) : "";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "the host could not be found";
  if (code === "ECONNREFUSED" || code === "ECONNRESET" || code === "EHOSTUNREACH") return "the host could not be reached";
  if (code.startsWith("ERR_TLS") || code.includes("CERT")) return "the host's certificate was not accepted";
  return cause instanceof Error ? cause.message : String(cause);
}

/** Undoes a Content-Encoding a server applied despite `Accept-Encoding: identity`, within the size cap. */
function decode(body: Buffer, encoding: string | undefined, maxBytes: number): Buffer {
  const options = { maxOutputLength: maxBytes };
  switch ((encoding ?? "identity").trim().toLowerCase()) {
    case "identity":
    case "":
      return body;
    case "gzip":
    case "x-gzip":
      return gunzipSync(body, options);
    case "deflate":
      return inflateSync(body, options);
    case "br":
      return brotliDecompressSync(body, options);
    default:
      throw new Error(`unsupported content encoding ${encoding}`);
  }
}

function hop(url: URL, options: GetOptions, deadline: AbortSignal, postBody?: string): Promise<Hop> {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (result: Hop) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };
    const req = request(
      url.href,
      {
        method: postBody === undefined ? "GET" : "POST",
        agent,
        lookup: publicLookup,
        signal: deadline,
        timeout: IDLE_MS,
        headers: {
          "user-agent": USER_AGENT,
          accept: options.accept,
          "accept-encoding": "identity",
          ...(postBody === undefined ? {} : { "content-type": "application/json" }),
          ...options.headers,
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && status !== 304) {
          res.resume();
          // A POST is never re-aimed: following a redirect could carry the
          // Authorization header to a host the caller did not pick.
          if (postBody !== undefined) settle({ kind: "failed", error: `the server answered ${status}`, status });
          else settle({ kind: "redirect", location: res.headers.location });
          return;
        }
        if (status !== 200 && status !== 304) {
          res.resume();
          settle({ kind: "failed", error: `the server answered ${status}`, status });
          return;
        }
        const declared = Number(res.headers["content-length"]);
        const tooLarge = `the response is over the ${Math.round(options.maxBytes / 1024 / 1024)} MB limit`;
        if (Number.isFinite(declared) && declared > options.maxBytes) {
          res.destroy();
          settle({ kind: "failed", error: tooLarge });
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > options.maxBytes) {
            res.destroy();
            settle({ kind: "failed", error: tooLarge });
          } else {
            chunks.push(chunk);
          }
        });
        res.on("end", () => {
          try {
            const body = decode(Buffer.concat(chunks), res.headers["content-encoding"], options.maxBytes);
            settle({ kind: "done", status: status === 304 ? 304 : 200, headers: res.headers, body });
          } catch (cause) {
            settle({ kind: "failed", error: failure(cause, deadline) });
          }
        });
        res.on("error", (cause) => settle({ kind: "failed", error: failure(cause, deadline) }));
        res.on("close", () => settle({ kind: "failed", error: "the connection closed early" }));
      },
    );
    req.on("timeout", () => req.destroy(new Error("the host stopped responding")));
    req.on("error", (cause) => settle({ kind: "failed", error: failure(cause, deadline) }));
    if (postBody !== undefined) req.write(postBody);
    req.end();
  });
}

/** GETs `input` under the rules above. */
export async function safeGet(input: string, options: GetOptions): Promise<Fetched> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, error: "the link is not a valid URL" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  const deadline = controller.signal;
  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      const refused = refusal(url);
      if (refused !== null) return { ok: false, error: refused };
      const result = await hop(url, options, deadline);
      if (result.kind === "failed") return { ok: false, error: result.error };
      if (result.kind === "done") {
        return { ok: true, status: result.status, url: url.href, headers: result.headers, body: result.body };
      }
      if (result.location === undefined) return { ok: false, error: "a redirect had no destination" };
      try {
        url = new URL(result.location, url);
      } catch {
        return { ok: false, error: "a redirect pointed at an invalid URL" };
      }
    }
    return { ok: false, error: "too many redirects" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * POSTs one JSON body under the same rules as safeGet (public addresses only,
 * checked inside the connection's own DNS lookup), for the fixed search-API
 * host. Unlike safeGet it never follows a redirect, so an Authorization
 * header in `options.headers` cannot be carried to another host.
 */
export async function safePostJson(input: string, body: string, options: PostJsonOptions): Promise<Posted> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, error: "the link is not a valid URL" };
  }
  const refused = refusal(url);
  if (refused !== null) return { ok: false, error: refused };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  try {
    const result = await hop(url, { accept: "application/json", maxBytes: options.maxBytes, timeoutMs: options.timeoutMs, headers: options.headers }, controller.signal, body);
    if (result.kind === "failed") return { ok: false, error: result.error, ...(result.status === undefined ? {} : { status: result.status }) };
    if (result.kind === "redirect") return { ok: false, error: "the server answered 302", status: 302 };
    // A POST never has validators to revalidate: 304 is a failure, not a hit.
    if (result.status === 304) return { ok: false, error: "the server answered 304", status: 304 };
    return { ok: true, status: 200, url: url.href, headers: result.headers, body: result.body };
  } catch {
    // Failures are values here (see hop): a caller walking a provider chain
    // must be able to fall through to the next driver, never catch a throw.
    return { ok: false, error: "the request could not be sent" };
  } finally {
    clearTimeout(timer);
  }
}
