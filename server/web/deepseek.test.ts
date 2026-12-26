import { describe, expect, it } from "vitest";
import { deepseekError, deepseekKeyFromEnv, deepseekSearchBody, pickDeepseekImage, pickDeepseekImages } from "./deepseek";

const RESULT = {
  image: {
    originurl: "https://img.example.com/poster.png",
    image_alt: "西湖日落海报",
    url: "https://cdn.example.com/image/abc",
    thumbnail_url: "https://cdn.example.com/image/abc?thumb=1",
  },
  rerank_score: 2.1,
  title: "DeepSeek V4 发布海报",
  url: "https://example.com/deepseek-v4",
  snippet: "海报",
  summary: "海报",
  content: [],
  site_name: "Example News",
  site_icon: null,
  date: null,
  authority: 2,
};

describe("deepseekSearchBody", () => {
  it("asks for text_to_image with the query and candidate count", () => {
    expect(JSON.parse(deepseekSearchBody("西湖日落"))).toEqual({
      type: "text_to_image",
      query: "西湖日落",
      count: 10,
    });
  });
});

describe("pickDeepseekImage", () => {
  it("maps the best result to a FoundImage, preferring the thumbnail link", () => {
    const found = pickDeepseekImage({ type: "text_to_image", results: [RESULT] });
    expect(found).toEqual({
      url: "https://cdn.example.com/image/abc?thumb=1",
      width: 0,
      height: 0,
      title: "DeepSeek V4 发布海报",
      creator: "Example News",
      license: "",
      licenseUrl: null,
      sourceUrl: "https://example.com/deepseek-v4",
    });
  });

  it("picks the highest rerank_score, skipping results without a usable image", () => {
    const low = { ...RESULT, rerank_score: 1.0, title: "low" };
    const noImage = { ...RESULT, rerank_score: 3.0, image: { originurl: "http://insecure.example.com/x.png" } };
    const high = { ...RESULT, rerank_score: 2.9, title: "high" };
    expect(pickDeepseekImage({ results: [low, noImage, high] })?.title).toBe("high");
  });

  it("falls back to the signed image URL, then the origin URL", () => {
    const noThumb = { ...RESULT, image: { ...RESULT.image, thumbnail_url: null } };
    expect(pickDeepseekImage({ results: [noThumb] })?.url).toBe("https://cdn.example.com/image/abc");
    const originOnly = { ...RESULT, image: { originurl: "https://img.example.com/poster.png" } };
    expect(pickDeepseekImage({ results: [originOnly] })?.url).toBe("https://img.example.com/poster.png");
  });

  it("uses the image alt when the result has no title, and returns null for junk", () => {
    const untitled = { ...RESULT, title: "" };
    expect(pickDeepseekImage({ results: [untitled] })?.title).toBe("西湖日落海报");
    expect(pickDeepseekImage({ results: [] })).toBeNull();
    expect(pickDeepseekImage({ results: "nope" })).toBeNull();
    expect(pickDeepseekImage(undefined)).toBeNull();
    expect(pickDeepseekImage({ error: { message: "boom" } })).toBeNull();
  });
});

describe("pickDeepseekImages", () => {
  const variant = (score: number, title: string, thumb = `https://cdn.example.com/${title}`) => ({
    ...RESULT,
    rerank_score: score,
    title,
    image: { ...RESULT.image, thumbnail_url: thumb },
  });

  it("returns candidates best-first, de-duplicated by image URL and capped", () => {
    const found = pickDeepseekImages({ results: [variant(1.2, "low"), variant(3.0, "best"), variant(2.0, "mid"), variant(2.9, "dup", "https://cdn.example.com/best")] });
    // "dup" (2.9) shares best's image URL, so de-duplication drops it.
    expect(found.map((image) => image.title)).toEqual(["best", "mid", "low"]);
    expect(pickDeepseekImages({ results: [variant(3, "a"), variant(2, "b"), variant(1, "c")] }, 2).map((i) => i.title)).toEqual(["a", "b"]);
  });

  it("de-duplicates identical image URLs keeping the higher score", () => {
    const found = pickDeepseekImages({ results: [variant(1.0, "same-low", "https://cdn.example.com/same"), variant(2.5, "same-high", "https://cdn.example.com/same")] });
    expect(found).toHaveLength(1);
    expect(found[0].title).toBe("same-high");
  });

  it("returns an empty list for junk and caps at five by default", () => {
    expect(pickDeepseekImages(undefined)).toEqual([]);
    const many = { results: Array.from({ length: 8 }, (_, i) => variant(3 - i / 10, `t${i}`)) };
    expect(pickDeepseekImages(many)).toHaveLength(5);
  });
});

describe("deepseekError", () => {
  it("surfaces the OpenAI-style error message", () => {
    expect(deepseekError({ error: { message: "'count' must be between 1 and 50", code: "invalid_request_error" } })).toBe(
      "'count' must be between 1 and 50",
    );
    expect(deepseekError({ results: [] })).toBeNull();
    expect(deepseekError(undefined)).toBeNull();
  });
});

describe("deepseekKeyFromEnv", () => {
  it("trims the key and treats blank as unset", () => {
    expect(deepseekKeyFromEnv({ DEEPSEEK_API_KEY: " sk-123 " })).toBe("sk-123");
    expect(deepseekKeyFromEnv({ DEEPSEEK_API_KEY: "  " })).toBeNull();
    expect(deepseekKeyFromEnv({})).toBeNull();
  });
});
