import { describe, expect, it, vi } from "vitest";
import { composerDraftHandlers } from "./queue-pill";
import { draftQueuedReply, queueOf, setQueued } from "./reply-queue";
import { readStorage } from "./web";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("@getpaseo/plugin/client/react-native", () => ({}));

const fail = async () => { throw new Error("nope"); };

describe("draftQueuedReply", () => {
  it("inserts the combined feedback, clears it, then focuses", async () => {
    setQueued("chat", "choice", " Option A ");
    setQueued("chat", "comment", "Keep the title");
    const events: string[] = [];
    await draftQueuedReply("chat", {
      async onDraft(text) {
        await Promise.resolve();
        events.push(text);
      },
      async onFocusInput() {
        events.push("focus");
        expect(queueOf("chat")).toHaveLength(0);
      },
    });
    expect(events).toEqual(["Option A\n\nKeep the title", "focus"]);
  });

  it("keeps feedback when the insert fails", async () => {
    setQueued("draft", "comment", "Keep this");
    await expect(draftQueuedReply("draft", { onDraft: fail })).rejects.toThrow("nope");
    expect(queueOf("draft")).toEqual([{ id: "comment", text: "Keep this" }]);
  });

  it("does not insert twice when only the focus fails", async () => {
    setQueued("focus", "comment", "Once");
    const onDraft = vi.fn();
    await expect(draftQueuedReply("focus", { onDraft, onFocusInput: fail })).rejects.toThrow("nope");
    expect(queueOf("focus")).toHaveLength(0);
    await expect(draftQueuedReply("focus", { onDraft })).resolves.toBe(false);
    expect(onDraft).toHaveBeenCalledOnce();
  });

  it("keeps entries added or replaced while the insert is pending", async () => {
    setQueued("during", "inserted", "Goes to the input");
    setQueued("during", "edited", "Before");
    await draftQueuedReply("during", {
      async onDraft() {
        await Promise.resolve();
        setQueued("during", "edited", "After");
        setQueued("during", "added", "New");
      },
    });
    const left = [{ id: "edited", text: "After" }, { id: "added", text: "New" }];
    expect(queueOf("during")).toEqual(left);
    expect(JSON.parse(readStorage("genui:queue:during")!)).toEqual(left);
  });

  it("runs one transfer per chat at a time and unlocks after success or failure", async () => {
    setQueued("busy", "a", "One");
    let release!: () => void;
    const onDraft = vi.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    const first = draftQueuedReply("busy", { onDraft });
    await expect(draftQueuedReply("busy", { onDraft })).resolves.toBe(false);
    expect(onDraft).toHaveBeenCalledOnce();
    release();
    await expect(first).resolves.toBe(true);

    setQueued("busy", "b", "Two");
    await expect(draftQueuedReply("busy", { onDraft: fail })).rejects.toThrow("nope");
    await expect(draftQueuedReply("busy", { onDraft: () => {} })).resolves.toBe(true);
  });
});

it("appends the QueuePopover reply to the existing Paseo prompt and focuses it", async () => {
  const composer = { prompt: "Started typing", setPrompt: vi.fn(), focus: vi.fn(async () => {}) };
  setQueued("paseo", "edit", "Change step 2");
  await draftQueuedReply("paseo", composerDraftHandlers(composer));
  expect(composer.setPrompt).toHaveBeenCalledWith("Started typing\n\nChange step 2");
  expect(composer.focus).toHaveBeenCalledOnce();
});
