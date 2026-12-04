import { describe, expect, it } from "vitest";
import { fixAllMessage, needsFix, readFindings, sortFindings } from "./findings";

describe("findings lifecycle and fix messages", () => {
  it("returns an empty Fix all message when every finding is already fixed", () => {
    const parsed = readFindings([
      {
        severity: "medium",
        title: "Xcode Cloud default 'Recommended iPhones' ran 4 simulators",
        detail: "Test – iOS ran 4 simulators simultaneously.",
        fix: "Switched both workflows to single destination: iPhone 16 Pro (75% less compute).",
        status: "fixed",
      },
      {
        severity: "medium",
        title: "ci_post_clone.sh baked BundledSecrets.json & live server URL into Test – iOS builds",
        file: "ci_scripts/ci_post_clone.sh",
        line: 48,
        detail: "FlowTests expects a clean app without BundledSecrets.json.",
        fix: "Restricted BundledSecrets.json, KALIMATI_SERVER_URL, and Datadog RUM overrides to CI_XCODEBUILD_ACTION=archive only (ef0b39f).",
        status: "fixed",
      },
    ]);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.report.findings.every((item) => !needsFix(item))).toBe(true);
    expect(parsed.report.findings.every((item) => item.fix?.kind === "proposal")).toBe(true);
    expect(fixAllMessage(parsed.report.findings, parsed.report.scale)).toBe("");
  });

  it("returns an empty Fix all message when findings are confirmed, rejected, or wontfix", () => {
    const parsed = readFindings([
      { severity: "high", title: "Already confirmed", status: "confirmed" },
      { severity: "medium", title: "False positive", status: "rejected" },
      { severity: "low", title: "Accepted risk", status: "wontfix" },
    ]);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(fixAllMessage(parsed.report.findings, parsed.report.scale)).toBe("");
  });

  it("includes only open and deferred findings in Fix all for mixed-status lists", () => {
    const parsed = readFindings([
      { severity: "critical", title: "Already fixed bug", file: "a.ts", line: 10, status: "fixed" },
      { severity: "high", title: "Confirmed bug", file: "b.ts", line: 20, status: "confirmed" },
      { severity: "medium", title: "Open bug", file: "c.ts", line: 30, status: "open" },
      { severity: "low", title: "Deferred bug", file: "d.ts", line: 40, status: "deferred", owner: "shared shell" },
      { severity: "high", title: "Rejected bug", file: "e.ts", line: 50, status: "rejected" },
    ]);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const msg = fixAllMessage(parsed.report.findings, parsed.report.scale);
    expect(msg).toBe(
      [
        "Fix all 2 open findings (1 medium, 1 low):",
        "- c.ts:30 medium: Open bug",
        "- d.ts:40 low: Deferred bug — deferred to shared shell",
      ].join("\n"),
    );

    const sorted = sortFindings(parsed.report.findings);
    expect(sorted.map((f) => f.title)).toEqual([
      "Open bug",
      "Deferred bug",
      "Already fixed bug",
      "Confirmed bug",
      "Rejected bug",
    ]);
  });

  it("keeps non-lifecycle Fix all messages free of the 'open' qualifier and handles empty lists", () => {
    const parsed = readFindings([
      { severity: "high", title: "Missing null check", file: "src/a.ts", line: 12 },
      { severity: "medium", title: "Unused variable", file: "src/b.ts", line: 4 },
    ]);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(fixAllMessage(parsed.report.findings, parsed.report.scale)).toBe(
      [
        "Fix all 2 findings (1 high, 1 medium):",
        "- src/a.ts:12 high: Missing null check",
        "- src/b.ts:4 medium: Unused variable",
      ].join("\n"),
    );
    expect(fixAllMessage([], "risk")).toBe("");
  });

  it("distinguishes prose fix proposals from code snippets and unified patches", () => {
    const parsed = readFindings([
      { severity: "high", title: "Prose fix", fix: "Pass the payload too" },
      { severity: "high", title: "Single-line code fix", fix: "return clampView({ x, y, zoom }, size);" },
      { severity: "high", title: "Multiline code fix", fix: "const x = 1\nreturn x" },
      {
        severity: "high",
        title: "Patch fix",
        fix: "--- a/a.ts\n+++ b/a.ts\n@@ -1,1 +1,1 @@\n-old\n+new",
      },
    ]);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.report.findings.map((f) => f.fix?.kind)).toEqual(["proposal", "code", "code", "patch"]);
  });
});
