import { describe, expect, it, vi } from "vitest";
import contribute from "../index.server";
import { repairTimelineMessage } from "./segment";
import { genuiSettings } from "./settings";

const broken = '```ui\nGallery(["photo.jpg"], caption: "photos")\n```';
const user = (text: string, clientMessageId?: string) => ({ type: "user_message", text, clientMessageId });
const reply = { type: "assistant_message", text: broken };

// Use the real turn-end hook and the same clientMessageId that Paseo projects for send().
async function run(items: { type: string; text: string }[], { autoRepair = true, stale = false } = {}) {
  const hooks = new Map<string, Function>();
  const values = genuiSettings.schema.parse({ autoRepair });
  contribute({
    registerSettings: () => ({
      read: async () => ({ status: "ready", values }),
      subscribe: () => () => undefined,
    }),
    before: () => undefined,
    on: (name: string, hook: Function) => hooks.set(name, hook),
    handle: () => undefined,
  } as never);
  const entries = items.map((item, seqStart) => ({ item, seqStart }));
  const refetch = vi.fn(({ limit, cursor }) => {
    if (cursor && stale) return { staleCursor: true };
    const end = cursor?.seq ?? entries.length;
    const start = Math.max(0, end - limit);
    return { entries: entries.slice(start, end), hasOlder: start > 0, epoch: "e", startCursor: { epoch: "e", seq: start } };
  });
  const send = vi.fn((text: string, options: { messageId: string }) => user(text, options.messageId));
  const paseo = { agents: { ref: () => ({ timeline: { refetch }, send }) } };
  await hooks.get("agent.turn_ended")!({ agent: { id: "a" }, outcome: { kind: "completed" } }, { paseo });
  return { refetch, sent: send.mock.results.map((result) => result.value) };
}

describe("automatic repair", () => {
  it("marks its own requests and leaves pasted prompts and ordinary user messages alone", async () => {
    const { sent } = await run([user("[genui] show my photos"), reply]);
    expect(sent).toHaveLength(1);
    const [request] = sent;
    expect(request.text).toContain("Automatic repair request from Generative UI");
    expect(request.text).toContain("`Gallery` has no parameter `caption`");
    expect(repairTimelineMessage(request)?.items).toEqual([
      { type: "plugin", kind: "genui-repair", version: 1, data: { text: request.text } },
    ]);
    expect(repairTimelineMessage(user(request.text, "human"))).toBeUndefined();
    expect(repairTimelineMessage(user(request.text))).toBeUndefined();
    expect(repairTimelineMessage(user("hello", request.clientMessageId))).toBeUndefined();
    const pasted = await run([user(request.text, "human"), reply]);
    expect(pasted.sent[0].clientMessageId).not.toBe(request.clientMessageId);
  });

  it("stops after one attempt even if the repair is outside the last 40 entries", async () => {
    const { sent: [request] } = await run([user("photos"), reply]);
    const tools = Array(85).fill({ type: "tool_call" });
    expect((await run([request, reply])).sent).toEqual([]);
    expect((await run([user(request.text), reply])).sent).toEqual([]);
    expect((await run([request, ...tools, reply])).sent).toEqual([]);
    expect((await run([request, user("try again"), ...tools, reply])).sent).toHaveLength(1);
    expect((await run([request, ...tools, { type: "assistant_message", text: "ok" }])).refetch).toHaveBeenCalledTimes(1);
  });

  it("does not send if the timeline changes while looking up the last input", async () => {
    const tools = Array(40).fill({ type: "tool_call" });
    expect((await run([user("photos"), ...tools, reply], { stale: true })).sent).toEqual([]);
  });

  it("respects the repair opt-out", async () => {
    expect((await run([user("photos"), reply], { autoRepair: false })).sent).toEqual([]);
  });
});
