import { describe, expect, it } from "vitest";
import { commonsError, searchVariants } from "./commons";

describe("commonsError", () => {
  it("surfaces the API error code hidden in a 200 body", () => {
    expect(commonsError({ error: { code: "cirrussearch-too-busy-error", info: "busy" } })).toBe(
      "cirrussearch-too-busy-error",
    );
  });

  it("returns null for a normal response or junk", () => {
    expect(commonsError({ query: { pages: [] } })).toBeNull();
    expect(commonsError(undefined)).toBeNull();
    expect(commonsError({ error: { code: "" } })).toBeNull();
  });
});

describe("searchVariants", () => {
  it("keeps a short query as the only variant", () => {
    expect(searchVariants("Lisbon tram 28")).toEqual(["Lisbon tram 28"]);
  });

  it("drops descriptors, then truncates from the front-loaded simplified query", () => {
    expect(
      searchVariants(
        "modern brutalist concrete cafe facade minimalist typography warm wooden windows storefront",
      ),
    ).toEqual([
      "modern brutalist concrete cafe facade minimalist typography warm wooden windows storefront",
      "concrete cafe facade typography wooden windows storefront",
      "concrete cafe facade typography",
      "concrete cafe facade",
    ]);
  });

  it("reduces a prompt-style cafe query to searchable terms", () => {
    const variants = searchVariants(
      "contemporary Japanese cafe exterior vertical natural light timber cladding small storefront minimalist",
    );
    expect(variants[0]).toContain("contemporary");
    expect(variants).toContain("cafe exterior timber");
  });

  it("never returns empty or duplicate variants", () => {
    expect(searchVariants("  modern   modern cafe  ")).toEqual(["modern modern cafe", "cafe"]);
    expect(searchVariants("")).toEqual([]);
  });
});
