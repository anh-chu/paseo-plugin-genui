// Searched-image credit labels: only wikimedia.org itself (or a dot
// subdomain of it) may be credited as Wikimedia Commons.
import { describe, expect, it } from "vitest";
import { compile, evaluate, initialState, toMarkdownWithImages, type SearchedImage } from "./index";

function markdownFor(sourceUrl: string): string {
  const { program } = compile('ImageSearch("sunset", alt: "Sunset")');
  if (program === null) throw new Error("fixture spec did not compile");
  const roots = evaluate(program, initialState(program), undefined).roots;
  const found: SearchedImage = {
    url: "https://img.example.com/sunset.jpg",
    creator: "Some Photographer",
    license: "CC BY-SA 4.0",
    sourceUrl,
  };
  return toMarkdownWithImages(roots, new Map([["sunset", found]]));
}

describe("searched image source labels", () => {
  it.each([
    "https://commons.wikimedia.org/wiki/File:Sunset.jpg",
    "https://upload.wikimedia.org/wikipedia/commons/sunset.jpg",
    "https://wikimedia.org/wiki/Sunset",
  ])("credits %s as Wikimedia Commons", (sourceUrl) => {
    expect(markdownFor(sourceUrl)).toContain("[Wikimedia Commons]");
  });

  it.each([
    "https://notwikimedia.org/wiki/File:Sunset.jpg",
    "https://evilwikimedia.org/wiki/File:Sunset.jpg",
    "https://wikimedia.org.evil.example.com/wiki/File:Sunset.jpg",
    "https://example.com/sunset",
  ])("credits %s only as a source page", (sourceUrl) => {
    const markdown = markdownFor(sourceUrl);
    expect(markdown).toContain("[source page]");
    expect(markdown).not.toContain("Wikimedia Commons");
  });
});
