// readStorage/writeStorage and openWorkspaceFile on web.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));

const { openWorkspaceImage, openWorkspaceFile, readStorage, writeStorage } = await import("./web");

const saved = new Map<string, string>();
let full = false;

beforeEach(() => {
  saved.clear();
  full = false;
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new Error("QuotaExceededError");
      saved.set(key, value);
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("storage when localStorage is full", () => {
  it("reads back a value whose write failed instead of the stale saved one", () => {
    writeStorage("quota:stale", "old");
    full = true;
    writeStorage("quota:stale", "new");
    expect(saved.get("quota:stale")).toBe("old");
    expect(readStorage("quota:stale")).toBe("new");
  });

  it("reads back a value whose first write failed", () => {
    full = true;
    writeStorage("quota:first", "comment");
    expect(readStorage("quota:first")).toBe("comment");
  });

  it("reads localStorage again once a later write succeeds", () => {
    full = true;
    writeStorage("quota:recovered", "in memory");
    full = false;
    writeStorage("quota:recovered", "saved");
    saved.set("quota:recovered", "changed elsewhere");
    expect(readStorage("quota:recovered")).toBe("changed elsewhere");
  });
});

describe("openWorkspaceImage", () => {
  const agent = { cwd: "F:/test", workspaceId: "w" };
  it("opens local images via the host and preserves a Windows path", () => {
    const open = vi.fn();
    for (const path of ["a.png", "F:/test/a.png"]) {
      expect(openWorkspaceImage(path, agent, () => ({ open }))).toBe(true);
      expect(open).toHaveBeenLastCalledWith({ panelId: "paseo/file", params: { path: "F:/test/a.png" } });
    }
  });

  it("keeps remote, virtual and unsupported paths in the lightbox", () => {
    const open = vi.fn();
    for (const path of ["https://example.org/a.jpg", "data:image/png,abc", "/tmp/a.png", "$BB_THREAD_STORAGE/a.png", "../a.png", "//host/a.png", "a.txt"]) {
      expect(openWorkspaceImage(path, agent, () => ({ open }))).toBe(false);
    }
    expect(open).not.toHaveBeenCalled();
    expect(openWorkspaceImage("a.png", agent)).toBe(false);
    expect(openWorkspaceImage("a.png", agent, () => { throw new Error("Unavailable"); })).toBe(false);
  });
});

describe("openWorkspaceFile", () => {
  const agent = { cwd: "/work/tree", workspaceId: "demo" };

  it("sends a fresh panel request for every click, including the same path and line", () => {
    const open = vi.fn();
    const layout = vi.fn(() => ({ open }));
    const path = "/work/tree/README.md";
    for (const file of ["README.md", "README.md", path]) {
      expect(openWorkspaceFile(file, 10, agent, layout)).toBe(true);
    }
    expect(layout).toHaveBeenCalledWith("demo");
    expect(open.mock.calls).toEqual(
      Array(3).fill([{ panelId: "paseo/file", params: { path, lineStart: 10 } }]),
    );
  });

  it.each([
    ["/work/tree/", "./docs/guide.md", "/work/tree/docs/guide.md"],
    ["/", "guide.md", "/guide.md"],
    ["/work/tree", "/other/file.ts", "/other/file.ts"],
    ["C:/repo/", "src/main.ts", "C:/repo/src/main.ts"],
    ["C:\\repo", "src/main.ts", "C:\\repo\\src\\main.ts"],
    ["C:\\repo", "D:\\docs\\guide.md", "D:\\docs\\guide.md"],
    ["\\\\server\\share", "docs\\guide.md", "\\\\server\\share\\docs\\guide.md"],
  ])("opens %s with %s without adding a source line", (cwd, file, path) => {
    const open = vi.fn();
    expect(openWorkspaceFile(file, undefined, { ...agent, cwd }, () => ({ open }))).toBe(true);
    expect(open).toHaveBeenCalledExactlyOnceWith({ panelId: "paseo/file", params: { path } });
  });

  it("omits invalid source lines instead of sending invalid panel params", () => {
    const open = vi.fn();
    for (const line of [0, -1, Infinity]) {
      expect(openWorkspaceFile("file.ts", line, agent, () => ({ open }))).toBe(true);
      expect(open).toHaveBeenLastCalledWith({ panelId: "paseo/file", params: { path: "/work/tree/file.ts" } });
    }
  });

  it("does not guess the workspace or open a URL as a file", () => {
    const layout = vi.fn();
    for (const file of ["", "../other", "https://example.org", "file:///tmp/a"]) {
      expect(openWorkspaceFile(file, undefined, agent, layout)).toBe(false);
    }
    expect(openWorkspaceFile("/work/a", 1, null, layout)).toBe(false);
    expect(openWorkspaceFile("..\\other", 1, { ...agent, cwd: "C:\\repo" }, layout)).toBe(false);
    expect(layout).not.toHaveBeenCalled();
  });

  it("keeps the legacy web route only for clients without workspaceLayout", () => {
    const pushState = vi.fn();
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", {
      location: { pathname: "/h/local/workspace/demo" },
      history: { pushState },
      dispatchEvent,
    });
    vi.stubGlobal("PopStateEvent", Event);
    const file = "docs/café.md";
    const layout = () => ({
      open: () => {
        throw new Error("Workspace unavailable");
      },
    });
    expect(() => openWorkspaceFile(file, 1, agent, layout)).toThrow("Workspace unavailable");
    expect(pushState).not.toHaveBeenCalled();
    expect(openWorkspaceFile(file, undefined, agent)).toBe(true);
    const token = Buffer.from(`${agent.cwd}/${file}`).toString("base64url");
    expect(pushState).toHaveBeenCalledExactlyOnceWith(null, "", `/h/local/workspace/demo?open=file%3A${token}`);
    expect(dispatchEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: "popstate" }));
  });
});

describe("return to the chat that opened a file", () => {
  const chat = { id: "from", panelId: "paseo/agent", paneId: "main" };
  const other = { ...chat, id: "neighbor" };
  const agent = { cwd: "/workspace", workspaceId: "w" };

  function fixture(path: string, paneId: string | null = "main") {
    const file = { id: "file", panelId: "paseo/file", paneId };
    let state = { focusedTabId: chat.id, focusedPaneId: "main", tabs: [chat, other] as (typeof file)[] };
    let listener: (() => void) | undefined;
    const focus = vi.fn();
    const layout = () => ({
      get: () => state,
      focus,
      subscribe: (fn: () => void) => {
        listener = fn;
        return () => { listener = undefined; };
      },
      open: () => {
        state = { ...state, focusedTabId: file.id, tabs: [chat, other, file] };
        return { tabId: file.id };
      },
    });
    if (path.endsWith("png")) openWorkspaceImage(path, agent, layout);
    else openWorkspaceFile(path, undefined, agent, layout);
    return {
      focus,
      change(patch: Partial<typeof state>) { state = { ...state, ...patch }; listener?.(); },
      close() { state = { ...state, focusedTabId: other.id, tabs: state.tabs.filter(t => t !== file) }; listener?.(); },
      listening: () => !!listener,
    };
  }

  it.each(["sample.pdf", "photo.png", "clip.mp4"])("restores the initiating tab after closing %s", path => {
    const f = fixture(path);
    f.change({});
    f.close();
    expect(f.focus).toHaveBeenCalledExactlyOnceWith(chat.id);
    expect(f.listening()).toBe(false);
  });

  it("handles a phone sheet and leaves an explicit tab switch alone", () => {
    const sheet = fixture("photo.png", null);
    sheet.close();
    expect(sheet.focus).toHaveBeenCalledExactlyOnceWith(chat.id);
    for (const change of [{ focusedTabId: other.id }, { focusedPaneId: "another" }, { tabs: [other] }]) {
      const f = fixture("sample.pdf");
      f.change(change);
      f.close();
      expect(f.focus).not.toHaveBeenCalled();
      expect(f.listening()).toBe(false);
    }
    expect(fixture("photo.png", "side").listening()).toBe(false);
  });
});
