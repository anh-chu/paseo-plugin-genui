import { afterEach, expect, it, vi } from "vitest";
import { openWorkspaceFile } from "./web";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));

afterEach(() => vi.unstubAllGlobals());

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
