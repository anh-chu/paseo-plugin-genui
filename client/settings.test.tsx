import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { useSettings } from "@getpaseo/plugin/client";
import { genuiSettings } from "../shared/settings";
import { GenUiSettingsScreen } from "./settings";

vi.mock("react-native", () => ({ View: "View" }));
vi.mock("@getpaseo/plugin/client", () => ({ useSettings: vi.fn() }));
vi.mock("@getpaseo/plugin/client/ui", () => ({
  SettingsAction: "Action", SettingsCard: "Card", SettingsInput: "Input",
  SettingsSection: "Section", SettingsSelect: "Select", SettingsSwitch: "Switch",
}));
vi.mock("./runtime", () => ({ useTypography: () => ({}) }));
vi.mock("./typography", () => ({ Text: "Text", TypographyProvider: "Provider" }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("saves Question routing with the host revision and keeps every other preference", () => {
  const values = genuiSettings.schema.parse({
    autoInstructions: false, webLookups: false, extraFolders: "~/notes",
    skipSpawnedAgents: true, autoRepair: false, sidebarItem: false, questionRouting: "native",
  });
  const save = vi.fn();
  vi.mocked(useSettings).mockReturnValue({ status: "ready", values, revision: "r7", save } as never);
  let renderer: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <GenUiSettingsScreen theme={{} as never} layout={{ platform: "web" } as never} canSkipSpawnedAgents={false} />,
    );
  });
  try {
    const select = renderer!.root.findByProps({ label: "Question routing" });
    expect(select.type).toBe("Select");
    expect(select.props.hint).toMatch(/decisions and approvals/i);
    expect(select.props.value).toBe("native");
    expect(select.props.options).toEqual([
      { label: "GenUI first", value: "genui" },
      { label: "Native questions", value: "native" },
      { label: "Host managed", value: "host" },
    ]);
    act(() => select.props.onValueChange("host"));
    expect(save).toHaveBeenCalledExactlyOnceWith({ ...values, questionRouting: "host" }, "r7");
  } finally {
    act(() => renderer!.unmount());
  }
});
