// The create and session-open hooks, run against a fake host that is either older or newer.
import { describe, expect, it } from "vitest";
import contribute from "../index.server";
import { GENUI_MARKER, WEB_LOOKUPS_OFF } from "./instructions";
import { GENUI_OFF_MARKER } from "./opt-out";
import { genuiSettings } from "./settings";

type Hook = (input: { request: any }) => Promise<any>;

function setup(skipSpawnedAgents: boolean, preferences = {}) {
  const hooks = new Map<string, Hook>();
  const values = genuiSettings.schema.parse({ skipSpawnedAgents, ...preferences });
  const server: any = {
    registerSettings: () => ({
      read: async () => ({ status: "ready", revision: "1", values }),
      subscribe: () => () => undefined,
    }),
    before: (name: string, hook: Hook) => hooks.set(name, hook),
    on: () => () => undefined,
    handle: () => undefined,
  };
  contribute(server);
  return { create: hooks.get("agent.create")!, open: hooks.get("agent.session_open")!, values };
}

const config = { provider: "claude", cwd: "/tmp" };
const openBase = { agentId: "a1", tools: [], env: {}, mcpServers: {} };
const child = { "paseo.parent-agent-id": "parent" };

// What a host gives the plugin, by version: 0.14/0.15 have neither field, 0.16/0.17 have metadata,
// 0.18+ have metadata and workspaceId and honor appendSystemPrompt at open.
const olderHost = { config };
const midHost = { config, metadata: {} };
const newerHost = { config, metadata: {}, workspaceId: null };

it("uses the current route at create and deferred open, preserving other instructions and render_ui", async () => {
  const { create, open, values } = setup(true, { webLookups: false, extraFolders: "/notes, ~/data" });
  const created = await create({ request: newerHost });
  values.questionRouting = "native";
  const immediate = await create({ request: olderHost });
  const prompt = immediate.config.systemPrompt;
  expect(prompt).toContain("native question tool");
  expect(prompt).toContain(WEB_LOOKUPS_OFF);
  expect(prompt).toContain("absolute paths under: /notes, ~/data.");
  const request = { ...openBase, metadata: created.metadata, appendSystemPrompt: ["existing"] };
  const opened = await open({ request });
  expect(opened.appendSystemPrompt).toEqual(["existing", prompt]);
  expect(opened.tools.map((tool) => tool.name)).toEqual(["render_ui"]);
  values.questionRouting = "host";
  expect((await open({ request })).appendSystemPrompt[1]).toMatch(/host.*rules/i);
  expect((await open({ request: { ...request, labels: child } })).appendSystemPrompt).toEqual(["existing"]);
});

it("does not override automatic opt-outs or duplicate instructions", async () => {
  const { create, open, values } = setup(false, { questionRouting: "native" });
  const withPrompt = (systemPrompt: string) => create({ request: { config: { ...config, systemPrompt } } });
  expect(await withPrompt(GENUI_MARKER)).toBeUndefined();
  const optedOut = await withPrompt(GENUI_OFF_MARKER);
  expect(optedOut.config.systemPrompt).toBe(GENUI_OFF_MARKER);
  expect((await open({ request: { ...openBase, env: optedOut.env } })).tools).toEqual([]);
  values.autoInstructions = false;
  expect(await create({ request: olderHost })).toBeUndefined();
  expect((await open({ request: openBase })).tools).toEqual([]);
});

describe("older host (no metadata, no appendSystemPrompt)", () => {
  it("keeps create-time instructions even with the setting on", async () => {
    const { create } = setup(true);
    for (const request of [olderHost, midHost]) {
      const result = await create({ request });
      expect(result.config.systemPrompt).toContain(GENUI_MARKER);
      expect(result.metadata?.["genui.deferredInstructions"]).toBeUndefined();
    }
  });
  it("opens without metadata and without throwing, adding only the tool", async () => {
    const { open } = setup(true);
    const result = await open({ request: { ...openBase, labels: child } });
    expect(result.appendSystemPrompt).toBeUndefined();
    expect(result.tools).toHaveLength(1);
  });
});

describe("newer host", () => {
  it("defers a create-time prompt when the setting is on, and delivers it to top-level agents at open", async () => {
    const { create, open } = setup(true);
    const created = await create({ request: newerHost });
    expect(created.config.systemPrompt).toBeUndefined();
    expect(created.metadata).toEqual({ "genui.deferredInstructions": true });
    const opened = await open({ request: { ...openBase, labels: {}, metadata: created.metadata } });
    expect(opened.appendSystemPrompt?.join("\n")).toContain(GENUI_MARKER);
  });
  it("skips a child agent at open", async () => {
    const { create, open } = setup(true);
    const created = await create({ request: newerHost });
    const opened = await open({ request: { ...openBase, labels: child, metadata: created.metadata } });
    expect(opened.appendSystemPrompt).toBeUndefined();
  });
  it("keeps the reference for a usage-router handoff", async () => {
    const { create, open } = setup(true);
    const created = await create({ request: newerHost });
    const labels = { ...child, "usage-router": "handoff" };
    const opened = await open({ request: { ...openBase, labels, metadata: created.metadata } });
    expect(opened.appendSystemPrompt?.join("\n")).toContain(GENUI_MARKER);
  });
  it("behaves as before when the setting is off", async () => {
    const { create, open } = setup(false);
    const created = await create({ request: newerHost });
    expect(created.config.systemPrompt).toContain(GENUI_MARKER);
    const opened = await open({ request: { ...openBase, labels: child, metadata: created.metadata } });
    expect(opened.appendSystemPrompt).toBeUndefined();
  });
});
