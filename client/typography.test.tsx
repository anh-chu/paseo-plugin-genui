import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

const platform = { OS: "web" as "web" | "ios" | "android" };

vi.mock("react-native", async () => {
  const ReactModule = await import("react");
  const host = (name: string) =>
    ReactModule.forwardRef<unknown, Record<string, unknown>>(function HostComponent(props, ref) {
      return ReactModule.createElement(name, { ...props, ref }, props.children as React.ReactNode);
    });
  return {
    Text: host("Text"),
    StyleSheet: { flatten: (style: unknown) => style },
    Platform: {
      get OS() {
        return platform.OS;
      },
      select: (choices: Record<string, unknown>) => choices[platform.OS] ?? choices.default,
    },
  };
});

vi.mock("@getpaseo/plugin/client/react-native", async () => {
  const ReactModule = await import("react");
  return {
    TextInput: (props: Record<string, unknown>) => ReactModule.createElement("TextInput", props),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { NonSelectable, Text } = await import("./typography");

let renderer: TestRenderer.ReactTestRenderer | undefined;

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
});

function mount(os: "web" | "ios" | "android", element: React.ReactElement) {
  platform.OS = os;
  act(() => {
    renderer = TestRenderer.create(element);
  });
  return renderer!;
}

function findText(r: TestRenderer.ReactTestRenderer, content: string) {
  return r.root.find(
    (node) => (node.type as unknown) === "Text" && node.children.includes(content),
  );
}

describe("Text selectable defaults", () => {
  it("defaults selectable to true on web", () => {
    const r = mount("web", <Text>Copyable</Text>);
    expect(findText(r, "Copyable").props.selectable).toBe(true);
  });

  it("leaves selectable undefined on iOS and Android unless explicitly set", () => {
    for (const os of ["ios", "android"] as const) {
      const r = mount(
        os,
        <>
          <Text>Default</Text>
          <Text selectable>OptIn</Text>
          <Text selectable={false}>OptOut</Text>
        </>,
      );
      expect(findText(r, "Default").props.selectable).toBeUndefined();
      expect(findText(r, "OptIn").props.selectable).toBe(true);
      expect(findText(r, "OptOut").props.selectable).toBe(false);
    }
  });

  it("propagates selectable={false} to nested Text spans on web while allowing explicit opt-in", () => {
    const r = mount(
      "web",
      <Text selectable={false}>
        <Text>Inherited</Text>
        <Text selectable>Explicit</Text>
      </Text>,
    );
    const outer = r.root.find((node) => (node.type as unknown) === "Text");
    expect(outer.props.selectable).toBe(false);
    expect(findText(r, "Inherited").props.selectable).toBe(false);
    expect(findText(r, "Explicit").props.selectable).toBe(true);
  });

  it("disables web default selection inside NonSelectable without altering mobile defaults", () => {
    const web = mount(
      "web",
      <NonSelectable>
        <Text>Control</Text>
        <Text selectable>Override</Text>
      </NonSelectable>,
    );
    expect(findText(web, "Control").props.selectable).toBe(false);
    expect(findText(web, "Override").props.selectable).toBe(true);

    const ios = mount(
      "ios",
      <NonSelectable>
        <Text>Control</Text>
      </NonSelectable>,
    );
    expect(findText(ios, "Control").props.selectable).toBeUndefined();
  });

  it("propagates explicit selectable={true} opt-ins inside NonSelectable to nested Text spans", () => {
    const web = mount(
      "web",
      <NonSelectable>
        <Text selectable>
          <Text>Nested opt-in</Text>
          <Text selectable={false}>Nested opt-out</Text>
        </Text>
      </NonSelectable>,
    );
    expect(findText(web, "Nested opt-in").props.selectable).toBe(true);
    expect(findText(web, "Nested opt-out").props.selectable).toBe(false);

    const ios = mount(
      "ios",
      <NonSelectable>
        <Text selectable>
          <Text>Nested opt-in</Text>
        </Text>
      </NonSelectable>,
    );
    expect(findText(ios, "Nested opt-in").props.selectable).toBeUndefined();
  });
});
