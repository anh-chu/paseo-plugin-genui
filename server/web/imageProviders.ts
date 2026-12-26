// Image-search providers for ImageSearch. Each driver knows how to answer a
// photo query on one service and reports the same shape: whether the service
// actually answered, the photos worth switching between, the last failure,
// and how long a hit may be cached. lookups.ts walks the chain the settings
// select (auto = configured paid drivers first, then the free keyless one)
// and falls through on misses and failures.
//
// Adding a provider: write a driver here (or its own module), register it in
// IMAGE_SEARCH_DRIVERS, add its id to the ImageSearchProvider setting and a
// label in the settings screen. No other code needs to change.
import { commonsError, pickImage, searchUrl, searchVariants, type FoundImage } from "./commons";
import { DEEPSEEK_SEARCH_URL, deepseekError, deepseekSearchBody, pickDeepseekImages } from "./deepseek";
import { safePostJson, type Fetched } from "./net";
import type { ImageSearchProvider } from "../../shared/settings";

const DAY_MS = 86_400_000;
/** How long a Commons hit is trusted: its URLs are permanent. */
export const COMMONS_SEARCH_TTL_MS = 30 * DAY_MS;
/** DeepSeek image links are temporary (7 days, then HTTP 410), so a DeepSeek hit is cached for less than that. */
export const DEEPSEEK_SEARCH_TTL_MS = 5 * DAY_MS;

export interface DriverFailure {
  readonly ok: false;
  readonly error: string;
}

export interface DriverResult {
  /** True when the service responded with an answer (even an empty one). */
  readonly answered: boolean;
  /** Photos worth switching between, best first; empty when none qualified. */
  readonly founds: FoundImage[];
  /** The last failure when nothing was found, for surfacing if no driver answered. */
  readonly failure: DriverFailure | null;
  /** Cache lifetime for a hit from this driver. */
  readonly ttlMs: number;
}

/** The shared plumbing drivers run on: rate-limited fetching and backoff. */
export interface ImageSearchContext {
  /** GET JSON through the API limiter, with transient-failure retry. */
  apiGet(url: string): Promise<Fetched>;
  /** Runs one API call through the shared limiter (DeepSeek POSTs). */
  throughApiLimiter<T>(task: () => Promise<T>): Promise<T>;
  /** The DeepSeek API key from settings/environment, or null when unconfigured. */
  resolveDeepseekKey(): Promise<string | null>;
  sleep(ms: number): Promise<void>;
  parseJson(body: Buffer): unknown;
}

export interface ImageSearchDriver {
  readonly id: Exclude<ImageSearchProvider, "auto">;
  /** Maximum age on refresh failure. Permanent links have no deadline. */
  readonly maxAgeMs: number | null;
  readonly label: string;
  /** Whether this driver can run at all (DeepSeek needs an API key). */
  isConfigured(ctx: ImageSearchContext): Promise<boolean>;
  /** Searches one query on this service. Expected failures are values, never throws. */
  search(query: string, ctx: ImageSearchContext): Promise<DriverResult>;
}

/** Whether a fetch failure is worth retrying: timeouts and 408/429/5xx from Commons (incl. maxlag) or DeepSeek. */
export function isTransient(error: string): boolean {
  return (
    error === "the request timed out" ||
    error.includes("stopped responding") ||
    /the server answered (408|429|500|502|503|504)\b/.test(error)
  );
}

function failure(error: string): DriverFailure {
  return { ok: false, error };
}

/**
 * DeepSeek text-to-image search. Understands natural-language and Chinese
 * queries Commons cannot match, and returns several ranked photos. Needs an
 * API key (settings field or DEEPSEEK_API_KEY); billed per successful
 * non-empty request, so the candidate count does not change the price.
 */
export const deepseekDriver: ImageSearchDriver = {
  id: "deepseek",
  maxAgeMs: 7 * DAY_MS,
  label: "DeepSeek",
  async isConfigured(ctx) {
    return (await ctx.resolveDeepseekKey()) !== null;
  },
  async search(query, ctx) {
    const apiKey = await ctx.resolveDeepseekKey();
    if (apiKey === null) {
      return { answered: false, founds: [], failure: failure("no DeepSeek API key available"), ttlMs: DEEPSEEK_SEARCH_TTL_MS };
    }
    let lastFailure: DriverFailure | null = null;
    for (const waitMs of [0, 1_500, 3_500]) {
      if (waitMs > 0) await ctx.sleep(waitMs);
      // The key rides in a header on a POST that never follows redirects, and is never logged.
      const posted = await ctx.throughApiLimiter(() =>
        safePostJson(DEEPSEEK_SEARCH_URL, deepseekSearchBody(query), {
          maxBytes: 2 * 1024 * 1024,
          timeoutMs: 20_000,
          headers: { authorization: `Bearer ${apiKey}` },
        }),
      );
      if (!posted.ok) {
        lastFailure = failure(posted.error);
      } else {
        const parsed = ctx.parseJson(posted.body);
        const apiError = deepseekError(parsed);
        if (apiError !== null) {
          lastFailure = failure(`search failed (${apiError})`);
        } else {
          const results = typeof parsed === "object" && parsed !== null ? (parsed as { results?: unknown }).results : undefined;
          if (!Array.isArray(results)) {
            lastFailure = failure("search failed (invalid response)");
          } else {
            return { answered: true, founds: pickDeepseekImages(parsed), failure: null, ttlMs: DEEPSEEK_SEARCH_TTL_MS };
          }
        }
      }
      if (lastFailure === null || !isTransient(lastFailure.error)) break;
    }
    return { answered: false, founds: [], failure: lastFailure, ttlMs: DEEPSEEK_SEARCH_TTL_MS };
  },
};

/**
 * Wikimedia Commons search: keyless and free-licence-only, but matching is
 * effectively all-terms over file titles, so prompts are retried in
 * progressively simpler variants (see searchVariants in commons.ts).
 */
export const commonsDriver: ImageSearchDriver = {
  id: "commons",
  maxAgeMs: null,
  label: "Wikimedia Commons",
  async isConfigured() {
    return true;
  },
  async search(query, ctx) {
    for (const variant of searchVariants(query)) {
      let busyFailure: DriverFailure | null = null;
      // A Commons `error` body under HTTP 200 (e.g. cirrussearch-too-busy)
      // is not an answer: back off and retry the same variant.
      for (const waitMs of [0, 1_500, 3_500, 7_000]) {
        if (waitMs > 0) await ctx.sleep(waitMs);
        const fetched = await ctx.apiGet(searchUrl(variant));
        if (!fetched.ok) {
          // apiGet already retried transient failures; trying simpler
          // variants against the same broken service only multiplies wasted
          // requests (and limiter time). Report the failure instead — an
          // earlier variant's empty answer must not turn this into a miss.
          return { answered: false, founds: [], failure: failure(fetched.error), ttlMs: COMMONS_SEARCH_TTL_MS };
        }
        const parsed = ctx.parseJson(fetched.body);
        const apiError = commonsError(parsed);
        if (apiError !== null) {
          busyFailure = failure(`search is busy (${apiError})`);
          continue;
        }
        const picked = pickImage(parsed);
        if (picked !== null) return { answered: true, founds: [picked], failure: null, ttlMs: COMMONS_SEARCH_TTL_MS };
        busyFailure = null;
        break;
      }
      // Exhausted busy retries: other variants would hit the same wall.
      // Report unanswered even if an earlier variant answered empty, so the
      // caller preserves any remembered photo instead of caching a miss.
      if (busyFailure !== null) return { answered: false, founds: [], failure: busyFailure, ttlMs: COMMONS_SEARCH_TTL_MS };
    }
    // Every variant answered and none had a qualifying photo.
    return { answered: true, founds: [], failure: null, ttlMs: COMMONS_SEARCH_TTL_MS };
  },
};

/** Every registered driver, in auto-fallback order (paid/configured ones first). */
export const IMAGE_SEARCH_DRIVERS: readonly ImageSearchDriver[] = [deepseekDriver, commonsDriver];

/**
 * The chain to try for a settings value. Pinned choices run only their
 * driver (which reports its own failure when unconfigured); auto runs every
 * configured driver in registration order, so Commons is always the floor.
 */
export async function imageSearchChain(
  provider: ImageSearchProvider,
  ctx: ImageSearchContext,
  drivers: readonly ImageSearchDriver[] = IMAGE_SEARCH_DRIVERS,
): Promise<ImageSearchDriver[]> {
  if (provider !== "auto") return drivers.filter((driver) => driver.id === provider);
  const chain: ImageSearchDriver[] = [];
  for (const driver of drivers) {
    if (await driver.isConfigured(ctx)) chain.push(driver);
  }
  return chain;
}