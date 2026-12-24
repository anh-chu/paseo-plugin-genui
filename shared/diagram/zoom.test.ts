import { describe, expect, it } from "vitest";
import {
  canPanPopOut,
  clampPopOutPan,
  drawingHeight,
  fitBothScale,
  panAfterZoom,
  popOutScale,
  popOutScrollAlign,
  wheelPanDelta,
} from "./zoom";

describe("pop-out scale", () => {
  const stage = { width: 1000, height: 600 };

  it("grows a small drawing to fill the stage, past the row's 1.15 cap", () => {
    expect(popOutScale({ width: 200, height: 100 }, stage, 1, 0)).toBe(5);
  });

  it("shrinks a large drawing to fit both axes", () => {
    expect(popOutScale({ width: 2000, height: 300 }, stage, 1, 0)).toBe(0.5);
    expect(popOutScale({ width: 500, height: 1200 }, stage, 1, 0)).toBe(0.5);
  });

  it("keeps padding clear and multiplies by the zoom", () => {
    const fit = fitBothScale({ width: 400, height: 400 }, stage, 20);
    expect(fit).toBe(560 / 400);
    expect(popOutScale({ width: 400, height: 400 }, stage, 1.25, 20)).toBeCloseTo(fit * 1.25);
  });

  it("falls back to 1 before the stage is measured", () => {
    expect(popOutScale({ width: 400, height: 400 }, { width: 0, height: 0 }, 1, 16)).toBe(1);
  });
});

describe("drawingHeight", () => {
  it("prefers a measured sequence height over the layout's", () => {
    expect(drawingHeight(300, 420)).toBe(420);
  });

  it("uses the layout height until something is measured", () => {
    expect(drawingHeight(300)).toBe(300);
    expect(drawingHeight(300, 0)).toBe(300);
  });
});

describe("canPanPopOut", () => {
  const stage = { width: 1000, height: 600 };

  it("is false while the drawing and padding fit inside the stage", () => {
    expect(canPanPopOut(stage, { width: 968, height: 568 }, 16)).toBe(false);
    expect(canPanPopOut(stage, { width: 400, height: 300 }, 16)).toBe(false);
  });

  it("is true when either axis overflows with padding", () => {
    expect(canPanPopOut(stage, { width: 969, height: 300 }, 16)).toBe(true);
    expect(canPanPopOut(stage, { width: 300, height: 569 }, 16)).toBe(true);
  });

  it("is false before the stage is measured", () => {
    expect(canPanPopOut({ width: 0, height: 0 }, { width: 2000, height: 1200 }, 16)).toBe(false);
  });
});

describe("clampPopOutPan", () => {
  const stage = { width: 1000, height: 600 };

  it("keeps a fitted drawing centered at the origin", () => {
    expect(clampPopOutPan({ x: 200, y: -150 }, stage, { width: 800, height: 500 }, 16)).toEqual({ x: 0, y: 0 });
  });

  it("stops an overflowing drawing cleanly at its padded edges", () => {
    const scaled = { width: 2400, height: 1000 };
    // maxX = (2400 - 1000) / 2 + 16 = 716, maxY = (1000 - 600) / 2 + 16 = 216
    expect(clampPopOutPan({ x: 500, y: -100 }, stage, scaled, 16)).toEqual({ x: 500, y: -100 });
    expect(clampPopOutPan({ x: 2000, y: 900 }, stage, scaled, 16)).toEqual({ x: 716, y: 216 });
    expect(clampPopOutPan({ x: -2000, y: -900 }, stage, scaled, 16)).toEqual({ x: -716, y: -216 });
  });

  it("passes pan through unchanged before the stage is measured", () => {
    expect(clampPopOutPan({ x: 123, y: -45 }, { width: 0, height: 0 }, { width: 500, height: 300 }, 16)).toEqual({
      x: 123,
      y: -45,
    });
  });
});

describe("panAfterZoom", () => {
  it("scales pan around the stage centre by default", () => {
    expect(panAfterZoom({ x: 100, y: -40 }, 1, 2)).toEqual({ x: 200, y: -80 });
  });

  it("keeps the drawing point under an off-centre anchor fixed", () => {
    const anchor = { x: 120, y: -60 };
    const prev = { x: 30, y: 20 };
    const next = panAfterZoom(prev, 1.5, 3, anchor);
    expect((anchor.x - next.x) / 3).toBeCloseTo((anchor.x - prev.x) / 1.5);
    expect((anchor.y - next.y) / 3).toBeCloseTo((anchor.y - prev.y) / 1.5);
  });

  it("returns pan unchanged when either zoom is non-positive", () => {
    expect(panAfterZoom({ x: 50, y: -25 }, 0, 2)).toEqual({ x: 50, y: -25 });
    expect(panAfterZoom({ x: 50, y: -25 }, 1, 0)).toEqual({ x: 50, y: -25 });
  });
});

describe("wheelPanDelta", () => {
  it("moves content opposite to pixel scroll deltas", () => {
    expect(wheelPanDelta(40, -25)).toEqual({ x: -40, y: 25 });
    expect(wheelPanDelta(0, 0)).toEqual({ x: 0, y: 0 });
  });

  it("normalizes line and page wheel delta modes to pixels", () => {
    expect(wheelPanDelta(2, 3, 1)).toEqual({ x: -32, y: -48 });
    expect(wheelPanDelta(0, 1, 2)).toEqual({ x: 0, y: -800 });
  });

  it("maps shift + vertical wheel to horizontal panning without vertical drift", () => {
    expect(wheelPanDelta(0, 60, 0, true)).toEqual({ x: -60, y: 0 });
  });

  it("preserves native deltaX when both shiftKey and deltaX are present", () => {
    expect(wheelPanDelta(20, 60, 0, true)).toEqual({ x: -20, y: -60 });
  });
});

describe("popOutScrollAlign", () => {
  it("centers while the drawing and padding fit within the stage", () => {
    expect(popOutScrollAlign(968, 1000, 16)).toBe("center");
    expect(popOutScrollAlign(400, 1000, 16)).toBe("center");
  });

  it("aligns to flex-start once the drawing overflows so the leading edge stays reachable", () => {
    expect(popOutScrollAlign(969, 1000, 16)).toBe("flex-start");
    expect(popOutScrollAlign(1800, 1000, 16)).toBe("flex-start");
  });

  it("falls back to center before the stage is measured", () => {
    expect(popOutScrollAlign(1800, 0, 16)).toBe("center");
  });
});
