import { describe, expect, it } from "vitest";
import { shouldSkipSpawnedAgent } from "./agent-scope";
import { genuiSettings } from "./settings";

describe("spawned-agent instruction preference", () => {
  it("defaults off for existing settings", () => {
    expect(genuiSettings.schema.parse({}).skipSpawnedAgents).toBe(false);
  });
  it("keeps existing behavior when disabled", () => {
    expect(shouldSkipSpawnedAgent(false, { "paseo.parent-agent-id": "parent" })).toBe(false);
  });
  it("skips child agents only when enabled", () => {
    expect(shouldSkipSpawnedAgent(true, { "paseo.parent-agent-id": "parent" })).toBe(true);
    expect(shouldSkipSpawnedAgent(true)).toBe(false);
    expect(shouldSkipSpawnedAgent(true, { "paseo.parent-agent-id": "" })).toBe(false);
  });
  it("keeps the reference for user-facing usage-router handoffs", () => {
    expect(shouldSkipSpawnedAgent(true, { "paseo.parent-agent-id": "parent", "usage-router": "handoff" })).toBe(false);
  });
});
