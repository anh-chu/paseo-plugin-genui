import { describe, expect, it, vi } from "vitest";
import contributeClient from "../index.client";
import contributeServer from "../index.server";
import { compile } from "./core";
import { findFences } from "./fallback";
import { buildFullInstructions, GENUI_MARKER, WEB_LOOKUPS_OFF } from "./instructions";
import { genuiSettings } from "./settings";

vi.mock("../client/gallery", () => ({ GalleryScreen: null, GallerySidebarItem: null, GalleryWorkspacePanel: null }));
vi.mock("../client/live-ui", () => ({ TimelineBlockItem: null, TimelineTextItem: null }));
vi.mock("../client/queue-pill", () => ({ registerQueuePills: () => () => undefined }));
vi.mock("../client/settings", () => ({ GenUiSettingsScreen: null }));

describe("question routing", () => {
  it("keeps the existing host preferences and GenUI guidance by default", () => {
    const old = {
      autoInstructions: false, skipSpawnedAgents: true, autoRepair: false,
      webLookups: false, extraFolders: "~/notes", sidebarItem: false,
    };
    expect(genuiSettings).toMatchObject({ scope: "host", id: "preferences", version: 1 });
    expect(genuiSettings.schema.parse(old)).toEqual({ ...old, questionRouting: "genui" });
    expect(genuiSettings.schema.parse({}).questionRouting).toBe("genui");
    for (const web of [true, false]) {
      const prompt = buildFullInstructions(web);
      expect(buildFullInstructions(web, [], "genui")).toBe(prompt);
      expect(prompt).toContain(web ? "Belém Tower" : WEB_LOOKUPS_OFF);
      expect(prompt).toContain("give buttons");
      expect(prompt).toContain("one Form");
      expect(prompt).toContain("never a question tool");
      expect(prompt).toContain("end with FollowUps");
      expect(prompt).toContain("you want approval");
      expect(prompt).not.toContain("earlier GenUI chat guidance");
    }
  });

  it.each(["native", "host"] as const)("keeps visuals and optional controls without forcing questions: %s", (mode) => {
    const prompt = buildFullInstructions(false, ["/notes"], mode);
    expect(prompt.startsWith(GENUI_MARKER)).toBe(true);
    expect(prompt).toContain(WEB_LOOKUPS_OFF);
    expect(prompt).not.toContain("Belém Tower");
    expect(prompt).toContain("absolute paths under: /notes.");
    expect(prompt).toContain("Diagram(");
    expect(prompt).toContain("FollowUps(");
    expect(prompt).toContain("Form(");
    expect(prompt).toContain("render_ui");
    expect(prompt).not.toMatch(/never a question tool|give buttons|one Form|end with FollowUps|make each a Button/);
    expect(prompt).not.toMatch(/you want approval|a choice between options →|text the user must approve|picture options →/);
    expect(prompt).not.toMatch(/A few questions first|Which queue\?|Use Redis|Audit log for admin actions/);
    expect(prompt).toMatch(/optional/i);
    expect(prompt).toMatch(/decisions and approvals/i);
    expect(prompt.split("\n").filter((line) => /capabilities.*not instructions to request approval/i.test(line))).toHaveLength(1);
    if (mode === "native") {
      expect(prompt).toMatch(/native question tool when available/i);
      expect(prompt).toMatch(/unavailable.*plain text/i);
    } else {
      expect(prompt).toMatch(/host.*rules/i);
      expect(prompt).not.toMatch(/question tool/i);
    }
    const examples = findFences(prompt.split("\n")).filter((f) => f.language === "ui");
    expect(examples.length).toBeGreaterThan(0);
    for (const example of examples) expect(compile(example.body).diagnostics, example.body).toEqual([]);
  });
});

it("/genui reads current host guidance even when auto instructions are off and sends only from the client", async () => {
  const values = genuiSettings.schema.parse({
    autoInstructions: false, questionRouting: "native", webLookups: false, extraFolders: " /notes,\n ~/data ",
  });
  const handlers = new Map();
  contributeServer({
    registerSettings: () => ({
      read: async () => ({ status: "ready", revision: "1", values }),
      subscribe: () => () => undefined,
    }),
    before: vi.fn(), on: vi.fn(),
    handle: (contract, handler) => handlers.set(contract, handler),
  } as any);
  const commands = new Map();
  contributeClient({
    addTimelineTransformer: vi.fn(), addTimelineRenderer: vi.fn(), addScreen: vi.fn(),
    addSidebarHeaderItem: vi.fn(), addWorkspacePanel: vi.fn(), addSettingsScreen: vi.fn(),
    addCommandCenterItem: vi.fn(), addSlashCommand: (command) => commands.set(command.name, command),
  } as any);
  const rpc = async (contract, input) => {
    expect(input).toEqual({});
    expect(contract.input.safeParse({ agentId: "other", prompt: "send" }).success).toBe(false);
    return contract.output.parse(await handlers.get(contract)(contract.input.parse(input)));
  };
  const sent: string[] = [];
  const agent = { id: "a1" };
  const paseo = { agents: { ref: (id: string) => {
    expect(id).toBe(agent.id);
    return { send: (prompt: string) => sent.push(prompt) };
  } } };
  const submit = (args: string) => commands.get("genui").onSubmit({ args, agent, paseo, rpc });
  await submit("  Show tests  ");
  expect(sent[0]).toContain(WEB_LOOKUPS_OFF);
  expect(sent[0]).toContain("absolute paths under: /notes, ~/data.");
  expect(sent[0]).toContain("native question tool");
  expect(sent[0].endsWith("\n\nShow tests")).toBe(true);
  values.questionRouting = "host";
  await submit("  ");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toMatch(/host.*rules/i);
  expect(sent[1].endsWith("\n\nAcknowledge briefly and use ```ui blocks in your replies from now on.")).toBe(true);
  for (const message of sent) {
    expect(message.startsWith(GENUI_MARKER)).toBe(true);
    const clarification = message.split("\n\n").at(-2);
    expect(clarification).toMatch(/replaces only earlier GenUI chat guidance/i);
    expect(clarification).toMatch(/does not override higher-priority instructions or host rules/i);
  }
});
