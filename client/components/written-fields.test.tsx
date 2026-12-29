// The fields an agent writes on a Plan step, a finding or a criterion are drawn, not only parsed.
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => {
  const host = (name: string) =>
    function HostComponent(props: Record<string, unknown>) {
      return React.createElement(name, props);
    };
  return {
    View: host("View"),
    Text: host("Text"),
    Pressable: host("Pressable"),
    ScrollView: host("ScrollView"),
    Image: host("Image"),
    StyleSheet: { hairlineWidth: 1, create: <T,>(styles: T) => styles, flatten: (style: unknown) => style },
    Platform: { OS: "web", select: (choices: Record<string, unknown>) => choices.web ?? choices.default },
  };
});
vi.mock("@getpaseo/plugin/client/react-native", () => ({
  Icon: () => null,
  Modal: () => null,
  TextInput: () => null,
  copyText: () => undefined,
  useToast: () => ({ show: () => undefined }),
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ ExternalLink: () => null }));
vi.mock("@getpaseo/plugin/client", () => ({ openExternalUrl: () => undefined }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { UiRuntimeContext } = await import("../runtime");
const { Findings } = await import("./dev");
const { Acceptance } = await import("./project");
const { Plan } = await import("./widgets");

type Node = TestRenderer.ReactTestInstance;
let rerender!: (element: React.ReactElement) => void;
function render(element: React.ReactElement) {
  const runtime = {
    monoFont: "mono",
    theme: { colors: new Proxy({}, { get: (_, name) => String(name) }) },
    blockKey: null,
  } as never;
  let renderer!: TestRenderer.ReactTestRenderer;
  const tree = (child: React.ReactElement) => <UiRuntimeContext.Provider value={runtime}>{child}</UiRuntimeContext.Provider>;
  act(() => {
    renderer = TestRenderer.create(tree(element));
  });
  rerender = (next) => act(() => renderer.update(tree(next)));
  return renderer.root;
}
const plain = (node: Node | string): string => (typeof node === "string" ? node : node.children.map(plain).join(""));
/** Each outermost Text as the line a reader sees. */
const lines = (root: Node) =>
  root.findAll((node) => (node.type as unknown) === "Text", { deep: false }).map(plain);
const press = (root: Node, label: string) =>
  act(() => root.findAll((node) => (node.type as unknown) === "Pressable" && plain(node) === label)[0]!.props.onPress());

describe("Plan risk", () => {
  it("names each step's risk, coloured by level, and nothing when none is given", () => {
    const root = render(
      <Plan props={{ steps: [{ title: "A", risk: "high" }, { title: "B", risk: "medium" }, { title: "C", risk: "low" }, { title: "D" }] } as never} />,
    );
    const risks = root.findAll((node) => (node.type as unknown) === "Text" && / risk$/.test(plain(node)), { deep: false });
    expect(risks.map((node) => [plain(node), node.props.style.color])).toEqual([
      ["High risk", "statusDanger"],
      ["Medium risk", "statusWarning"],
      ["Low risk", "statusSuccess"],
    ]);
  });
});

describe("Findings fix", () => {
  const PATCH = "--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-old()\n+new()";
  const findings = (item: Record<string, unknown>) => render(<Findings props={{ items: [{ severity: "high", title: "T", file: "src/a.ts", ...item }] } as never} />);

  it("shows a one-line fix as written, since it may be code", () => {
    for (const fix of ["Pass the payload too", "area = a*b*c", "rows[i](j)", "self.__init__(x)", "    return x"]) {
      const out = lines(findings({ fix }));
      expect(out).toContain(`Fix: ${fix}`);
      expect(out).not.toContain("Show fix");
    }
  });
  it("shows a review's proposal in full, line breaks included", () => {
    const root = render(<Findings props={{ items: { verdict: "fix required", findings: [{ severity: "P1", issue: "T", fix: "First, `a`\nSecond" }] } } as never} />);
    expect(lines(root).join("\n")).toContain("Proposed fix: First, a\nSecond");
  });
  it("keeps a patch closed until it is asked for, then draws the diff", () => {
    const root = findings({ fix: PATCH });
    expect(lines(root)).not.toContain("+new()");
    press(root, "Show fix");
    expect(lines(root)).toEqual(expect.arrayContaining(["-old()", "+new()", "Hide fix"]));
    press(root, "Hide fix");
    expect(lines(root)).not.toContain("+new()");
  });
  it("opens multi-line code under the file's language", () => {
    const root = findings({ fix: "if (a) {\n  b();\n}" });
    press(root, "Show fix");
    expect(lines(root)).toEqual(expect.arrayContaining(["ts", "if (a) {\n  b();\n}"]));
  });
  it("starts closed when another finding takes the same place", () => {
    const report = (title: string) => <Findings props={{ items: [{ severity: "high", title, fix: PATCH }] } as never} />;
    const root = render(report("A"));
    press(root, "Show fix");
    rerender(report("B"));
    expect(lines(root)).toEqual(expect.arrayContaining(["B", "Show fix"]));
  });
  it("shows ESLint's note when its edit can't be drawn without the source", () => {
    const fix = { range: [0, 1], text: "" };
    const report = (message: Record<string, unknown>) => [{ filePath: "/a.ts", messages: [{ ruleId: "r", severity: 2, message: "T", line: 1, column: 1, ...message }] }];
    expect(lines(render(<Findings props={{ items: report({ suggestions: [{ desc: "Remove it", fix }] }) } as never} />))).toContain("Fix: Remove it");
    const bare = lines(render(<Findings props={{ items: report({ fix }) } as never} />));
    expect(bare.filter((line) => /^(Fix: |Show fix)/.test(line))).toEqual([]);
  });
  it("adds nothing to a finding without a fix", () => {
    expect(lines(findings({})).filter((line) => /^(Fix: |Proposed fix: |Show fix)/.test(line))).toEqual([]);
  });
});

describe("Acceptance notes", () => {
  it("shows a criterion's detail and note", () => {
    const out = lines(render(<Acceptance props={{ criteria: [{ name: "Gate", status: "passed", detail: "What it covers", note: "12 of 12 `curl` runs" }] } as never} />));
    expect(out).toEqual(expect.arrayContaining(["What it covers", "12 of 12 curl runs"]));
  });
  it("says which column each cell's note belongs to", () => {
    const out = lines(
      render(
        <Acceptance
          props={{
            criteria: [{ name: "Gate", note: "Row note", cells: { Desktop: { status: "passed", note: "Checked at 1300 px" }, Phone: "blocked", Tablet: { status: "failed", note: "Header wraps" } } }],
          } as never}
        />,
      ),
    );
    expect(out.slice(-3)).toEqual(["Row note", "Desktop: Checked at 1300 px", "Tablet: Header wraps"]);
  });
  it("adds no line when nothing was noted", () => {
    expect(lines(render(<Acceptance props={{ criteria: [{ name: "Gate", status: "passed" }] } as never} />)).slice(-2)).toEqual(["Gate", "Passed"]);
  });
});
