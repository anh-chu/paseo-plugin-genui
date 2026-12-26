import { describe, expect, it, vi } from "vitest";
import type { HostTypography } from "../shared/logic/font";

vi.mock("react", () => ({
  default: {},
  createContext: (value: unknown) => ({ Provider: "Provider", _default: value }),
  forwardRef: (fn: unknown) => fn,
  useContext: (ctx: { _default?: unknown }) => ctx?._default,
}));

vi.mock("react/jsx-runtime", () => ({
  jsx: () => null,
  jsxs: () => null,
  Fragment: "Fragment",
}));

vi.mock("react-native", () => ({
  StyleSheet: {
    flatten: (style: unknown) =>
      Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean)) : style,
  },
  Text: "RNText",
}));

vi.mock("@getpaseo/plugin/client/react-native", () => ({
  TextInput: "PaseoTextInput",
}));

const typography: HostTypography = {
  uiFont: "Inter",
  monoFont: "JetBrains Mono",
  contentFontSize: 18,
  codeFontSize: 15,
  bodyScale: 18 / 14,
  codeScale: 15 / 12,
};

describe("resolveTextStyle", () => {
  it("scales fontSize by bodyScale when allowFontScaling is not false", async () => {
    const { resolveTextStyle } = await import("./typography");
    const { style } = resolveTextStyle({ fontSize: 12 }, typography, false);
    const [, override] = style as [unknown, { fontFamily?: string; fontSize?: number }];
    expect(override.fontFamily).toBe("Inter");
    expect(override.fontSize).toBeGreaterThan(12);
  });

  it("skips font scaling while preserving uiFont when allowFontScaling is false", async () => {
    const { resolveTextStyle } = await import("./typography");
    const { style } = resolveTextStyle({ fontSize: 12 }, typography, false, false);
    const [, override] = style as [unknown, { fontFamily?: string; fontSize?: number }];
    expect(override.fontFamily).toBe("Inter");
    expect(override.fontSize).toBeUndefined();
  });

  it("returns original style unchanged when allowFontScaling is false and uiFont is null", async () => {
    const { resolveTextStyle } = await import("./typography");
    const base = { fontSize: 12 };
    const { style } = resolveTextStyle(base, { ...typography, uiFont: null }, false, false);
    expect(style).toBe(base);
  });
});
