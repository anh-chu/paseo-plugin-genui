// Image search on DeepSeek's Search API (text_to_image). Chosen as the
// primary source over Wikimedia Commons because Commons matches file titles
// all-terms: a Chinese query like "西湖日落" returns nothing (and often a
// cirrussearch-too-busy error), while DeepSeek's own search understands the
// natural-language query and returns reranked web images with temporary
// thumbnail links. Commons stays as the fallback (see lookups.ts): it is
// key-free and guarantees free licences, DeepSeek images carry no licence.
//
// Billing: 5 CNY per 1,000 successful requests with non-empty results.
// The image.url / image.thumbnail_url links are temporary (7 days, then
// HTTP 410) — callers must not cache a DeepSeek hit for longer than that.
import type { FoundImage } from "./commons";

export const DEEPSEEK_SEARCH_URL = "https://api.deepseek.com/v1/tools/search";
/** How many candidates to ask for; the best reranked ones with usable images win. */
export const DEEPSEEK_CANDIDATES = 10;
/** How many of the ranked candidates ImageSearch keeps for switching between. */
export const DEEPSEEK_MAX_IMAGES = 5;


/** The POST body for one text-to-image search. `need_content` stays off: thumbnails are enough. */
export function deepseekSearchBody(query: string, count: number = DEEPSEEK_CANDIDATES): string {
  return JSON.stringify({ type: "text_to_image", query, count });
}

/** The error message in a DeepSeek error body (OpenAI-style), or null. */
export function deepseekError(response: unknown): string | null {
  const message = record(record(response).error).message;
  return typeof message === "string" && message !== "" ? message : null;
}

function record(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function https(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The photos in a DeepSeek image-search response, best first: results
 * carrying a usable image link and a source page, ordered by rerank_score,
 * de-duplicated by image URL and capped at `limit`. The temporary thumbnail
 * link is preferred over the origin URL (hosts often hotlink-protect
 * those); DeepSeek reports no dimensions, licence or creator, so
 * width/height are 0 and creator is the site name.
 */
export function pickDeepseekImages(response: unknown, limit: number = DEEPSEEK_MAX_IMAGES): FoundImage[] {
  const results = record(response).results;
  if (!Array.isArray(results)) return [];
  const candidates = results
    .map(record)
    .flatMap((result): (FoundImage & { score: number })[] => {
      const image = record(result.image);
      const url = https(image.thumbnail_url) ?? https(image.url) ?? https(image.originurl);
      const sourceUrl = https(result.url);
      if (url === null || sourceUrl === null) return [];
      const score = Number(result.rerank_score);
      return [
        {
          score: Number.isFinite(score) ? score : 0,
          url,
          width: 0,
          height: 0,
          title: (text(result.title) || text(image.image_alt)).slice(0, 200),
          creator: text(result.site_name).slice(0, 120),
          license: "",
          licenseUrl: null,
          sourceUrl,
        },
      ];
    })
    .sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  return candidates
    .filter((candidate) => {
      if (seen.has(candidate.url)) return false;
      seen.add(candidate.url);
      return true;
    })
    .slice(0, Math.max(0, limit))
    .map(({ score: _score, ...image }) => image);
}

/** The single best photo in a DeepSeek image-search response, or null. */
export function pickDeepseekImage(response: unknown): FoundImage | null {
  return pickDeepseekImages(response, 1)[0] ?? null;
}

/** The API key from an environment map, trimmed, or null when unset/blank. */
export function deepseekKeyFromEnv(env: Readonly<Record<string, string | undefined>>): string | null {
  const value = env.DEEPSEEK_API_KEY?.trim();
  return value === undefined || value === "" ? null : value;
}

/**
 * The DeepSeek key from the environment, or null. The settings field is
 * consulted by the server wiring (index.server.ts), which passes the
 * resolved key into the lookups; the environment always wins over it.
 */
export function resolveDeepseekApiKey(): string | null {
  return deepseekKeyFromEnv(process.env);
}