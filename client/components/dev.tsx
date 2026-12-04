import { Icon, TextInput } from "@getpaseo/plugin/client/react-native";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import { InlineMarkdown } from "../markdown";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { formatRatio, readBenchmark } from "../../shared/core/benchmark";
import {
  coverageTone,
  formatPercent as formatCovPercent,
  headline,
  percent as covPercent,
  rangeLabel,
  readCoverage,
} from "../../shared/core/coverage";
import { groupOutdated, readDependencies } from "../../shared/core/dependencies";
import {
  findingLocation,
  fixAllMessage,
  fixThisMessage,
  hasLifecycle,
  needsFix,
  readFindings,
  severityLabel,
  sortFindings,
  statusCounts,
  verdictHeadline,
  type Finding,
  type FindingStatus,
} from "../../shared/core/findings";
import { readLogs, type LogLevel } from "../../shared/core/logs";
import { formatAmount, formatMs, formatPercent as formatPerfPercent } from "../../shared/core/perf-units";
import { formatElapsed, jobCountsText, readPipeline } from "../../shared/core/pipeline";
import { readTrace, sourcePath } from "../../shared/core/stack-trace";
import { countsText, formatDuration, readTestRun } from "../../shared/core/test-results";
import { findNode, readTreemap, trail, visibleChildren } from "../../shared/core/treemap";
import { readWaterfall } from "../../shared/core/waterfall";
import {
  CHILD_PAGE,
  copyText as formatJsonCopy,
  defaultOpen,
  sizeText,
  visibleRows as visibleJsonRows,
} from "../../shared/logic/json-logic";
import { finiteNumber, optionalText, text, type Props, type Tone } from "../../shared/logic/values";
import { ErrorLine } from "../node-renderer";
import { propsKey, toneColor, usePersistedState, useUiRuntime } from "../runtime";
import {
  ActionButton,
  CodeWell,
  InteractiveRow,
  ListFrame,
  MONO_FONT,
  RADIUS,
  SectionLabel,
  SegmentedToggle,
  StatusPill,
  tintBorder,
  tintSurface,
  withAlpha,
} from "./design";
import { useItemFeedback } from "./feedback";

export function Logs({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const parsed = useMemo(() => readLogs(props.output), [props.output]);
  const command = optionalText(props.command);
  const exit = finiteNumber(props.exit);
  const [query, setQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<LogLevel | "all">("all");
  const [wrapOverride, setWrapOverride] = useState<boolean | null>(null);
  const wrap = wrapOverride ?? compact;

  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { output } = parsed;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return output.lines.filter((line) => {
      if (levelFilter !== "all" && line.level !== levelFilter) return false;
      if (q && !line.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [output.lines, levelFilter, query]);

  const shown = filtered.slice(-150);
  const rawText = useMemo(() => output.lines.map((l) => l.text).join("\n"), [output.lines]);

  const logBody = (
    <View style={{ paddingVertical: 8, width: wrap ? "100%" : undefined, minWidth: "100%" }}>
      {shown.map((line) => {
        const isErr = line.level === "error" || line.level === "fatal";
        const isWarn = line.level === "warn";
        const color = isErr
          ? theme.colors.statusDanger
          : isWarn
            ? theme.colors.statusWarning
            : theme.colors.foreground;
        const rowBg = isErr
          ? tintSurface(theme.colors.statusDanger, 0.09)
          : isWarn
            ? tintSurface(theme.colors.statusWarning, 0.08)
            : "transparent";
        return (
          <View
            key={line.number}
            style={{ flexDirection: "row", paddingRight: 12, paddingVertical: 1, backgroundColor: rowBg }}
          >
            <View
              style={{
                width: 42,
                paddingRight: 9,
                marginRight: 9,
                borderRightWidth: StyleSheet.hairlineWidth,
                borderRightColor: theme.colors.border,
                alignItems: "flex-end",
              }}
            >
              <Text
                style={{
                  color: withAlpha(theme.colors.foregroundMuted, 0.65),
                  fontFamily: MONO_FONT,
                  fontSize: 11,
                  lineHeight: 17.5,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {line.number}
              </Text>
            </View>
            <Text
              selectable
              style={{
                color,
                fontFamily: MONO_FONT,
                fontSize: 11.5,
                lineHeight: 17.5,
                flex: wrap ? 1 : undefined,
              }}
            >
              {line.text}
            </Text>
          </View>
        );
      })}
    </View>
  );

  return (
    <CodeWell
      icon="Terminal"
      title={command ? `$ ${command}` : `${output.lines.length} lines`}
      copyValue={rawText}
      headerRight={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {exit !== null ? (
            <StatusPill
              label={`exit ${exit}`}
              tone={exit === 0 ? "good" : "bad"}
              dot={false}
              compact
            />
          ) : null}
          <ActionButton
            variant="ghost"
            size="xs"
            label={wrap ? "Scroll" : "Wrap"}
            onPress={() => setWrapOverride(!wrap)}
          />
        </View>
      }
      theme={theme}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 7,
          paddingHorizontal: 11,
          paddingVertical: 6,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.border,
          backgroundColor: withAlpha(theme.colors.foreground, 0.02),
        }}
      >
        <Icon name="Search" size={12.5} color={theme.colors.foregroundMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Filter logs…"
          placeholderTextColor={withAlpha(theme.colors.foregroundMuted, 0.7)}
          style={{
            flex: 1,
            minWidth: 100,
            color: theme.colors.foreground,
            fontSize: 12,
            paddingVertical: 2,
          }}
        />
        <SegmentedToggle<LogLevel | "all">
          value={levelFilter}
          options={[
            { value: "all", label: "all" },
            { value: "error", label: "error" },
            { value: "warn", label: "warn" },
            { value: "info", label: "info" },
          ]}
          onChange={setLevelFilter}
        />
      </View>
      {wrap ? (
        logBody
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={true}>
          {logBody}
        </ScrollView>
      )}
    </CodeWell>
  );
}

export function StackTrace({ props }: { props: Props }) {
  const { theme, openFile } = useUiRuntime();
  const parsed = useMemo(() => readTrace(props.trace), [props.trace]);
  const title = optionalText(props.title);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { trace } = parsed;

  return (
    <CodeWell
      icon="AlertTriangle"
      title={title ?? "Stack trace"}
      accentColor={theme.colors.statusDanger}
      theme={theme}
    >
      <View style={{ padding: 12, gap: 10 }}>
        {trace.sections.map((sec, sIdx) => (
          <View key={sIdx} style={{ gap: 6 }}>
            <Text
              selectable
              style={{
                color: theme.colors.statusDanger,
                fontSize: 12.5,
                fontWeight: "700",
                fontFamily: MONO_FONT,
                lineHeight: 18,
              }}
            >
              {sec.type ? `${sec.type}: ${sec.message}` : sec.message}
            </Text>
            <View style={{ gap: 2 }}>
              {sec.frames.slice(0, 12).map((frame, fIdx) => {
                const path = sourcePath(frame);
                const clickable = Boolean(path && openFile);
                const frameText = (
                  <Text
                    selectable
                    style={{
                      color: frame.app ? theme.colors.foreground : theme.colors.foregroundMuted,
                      fontFamily: MONO_FONT,
                      fontSize: 11.5,
                      lineHeight: 17,
                    }}
                  >
                    {frame.text}
                  </Text>
                );
                return clickable ? (
                  <InteractiveRow
                    key={fIdx}
                    onPress={() => {
                      if (path && openFile) void openFile(path, frame.location?.line ?? undefined);
                    }}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: RADIUS.xs,
                      backgroundColor: frame.app ? withAlpha(theme.colors.foreground, 0.04) : "transparent",
                    }}
                  >
                    {frameText}
                  </InteractiveRow>
                ) : (
                  <View
                    key={fIdx}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: RADIUS.xs,
                      backgroundColor: frame.app ? withAlpha(theme.colors.foreground, 0.04) : "transparent",
                    }}
                  >
                    {frameText}
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    </CodeWell>
  );
}

function findingStatusBadge(
  item: Finding,
  lifecycle: boolean,
): { readonly label: string; readonly tone: Tone; readonly icon?: string } | null {
  const status: FindingStatus | null = item.status ?? (lifecycle ? "open" : null);
  if (status === null) return null;
  switch (status) {
    case "open":
      return { label: "Open", tone: "warn" };
    case "deferred":
      return { label: item.owner ? `Deferred · ${item.owner}` : "Deferred", tone: "info" };
    case "fixed":
      return { label: item.revision ? `Fixed · ${item.revision}` : "Fixed", tone: "good", icon: "Check" };
    case "confirmed":
      return { label: item.revision ? `Confirmed · ${item.revision}` : "Confirmed", tone: "good", icon: "CircleCheck" };
    case "rejected":
      return { label: "Rejected", tone: "neutral" };
    case "wontfix":
      return { label: "Won't fix", tone: "neutral" };
  }
}

function statusSummaryTone(status: FindingStatus): Tone {
  switch (status) {
    case "open":
      return "warn";
    case "deferred":
      return "info";
    case "fixed":
    case "confirmed":
      return "good";
    case "rejected":
    case "wontfix":
      return "neutral";
  }
}

export function Findings({ props }: { props: Props }) {
  const { theme, run, openFile } = useUiRuntime();
  const parsed = useMemo(() => readFindings(props.items), [props.items]);
  const title = optionalText(props.title);
  const feedback = useItemFeedback(`findings:${propsKey(props.items)}`, {
    comments: props.comments === true,
    editable: props.editable === true,
  });
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { report } = parsed;
  const lifecycle = hasLifecycle(report.findings);
  const verdict = verdictHeadline(report);
  const counts = statusCounts(report.findings);
  const sorted = sortFindings(report.findings);
  const indexOfItem = new Map(report.findings.map((item, index) => [item, index]));
  const openFindings = sorted.filter(needsFix);
  const heading =
    title ??
    (report.review?.subject
      ? `${report.review.subject} review`
      : `${report.findings.length} finding${report.findings.length === 1 ? "" : "s"}`);

  return (
    <View style={{ gap: 10 }}>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 13.5, fontWeight: "600", flex: 1 }}>
            {heading}
          </Text>
          {openFindings.length > 1 ? (
            <ActionButton
              variant="primary"
              size="sm"
              label={openFindings.length < report.findings.length ? `Fix all ${openFindings.length} open` : "Fix all"}
              onPress={() => {
                const msg = fixAllMessage(report.findings, report.scale, undefined, report.review?.subject ?? null);
                if (msg) void run([{ kind: "action", type: "send", text: msg }]);
              }}
            />
          ) : null}
        </View>
        {verdict || counts.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            {verdict ? <StatusPill label={verdict.text} tone={verdict.tone} compact /> : null}
            {!verdict
              ? counts.map((entry) => (
                  <StatusPill
                    key={entry.status}
                    label={
                      entry.status === "fixed" && !report.review
                        ? `${entry.count} fixed`
                        : entry.text
                    }
                    tone={statusSummaryTone(entry.status)}
                    icon={entry.status === "fixed" ? "Check" : entry.status === "confirmed" ? "CircleCheck" : undefined}
                    dot={entry.status !== "fixed" && entry.status !== "confirmed"}
                    compact
                  />
                ))
              : null}
          </View>
        ) : null}
      </View>
      <View style={{ gap: 8 }}>
        {sorted.map((item, sortedIdx) => {
          const idx = indexOfItem.get(item) ?? sortedIdx;
          const loc = findingLocation(item);
          const original = { title: item.title, detail: item.detail ?? "" };
          const shown = feedback.fields(idx, original);
          const actionable = needsFix(item);
          const isFixed = item.status === "fixed" || item.status === "confirmed";
          const statusBadge = findingStatusBadge(item, lifecycle);
          const sevTone: Tone =
            item.severity === "critical" || item.severity === "high"
              ? "bad"
              : item.severity === "medium"
                ? "warn"
                : "info";
          const sevColor = toneColor(theme, sevTone);
          const accentBorderColor = isFixed
            ? theme.colors.statusSuccess
            : actionable
              ? sevColor
              : theme.colors.border;
          const fixLabel = isFixed ? "Fix applied" : actionable ? "Suggested fix" : "Proposed fix";
          return (
            <View
              key={idx}
              style={{
                borderRadius: RADIUS.lg,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: theme.colors.border,
                borderLeftWidth: 3,
                borderLeftColor: accentBorderColor,
                backgroundColor: withAlpha(theme.colors.foreground, isFixed ? 0.018 : 0.025),
                padding: 11,
                gap: 7,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", flex: 1 }}>
                  {shown.title}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {statusBadge ? (
                    <StatusPill
                      label={statusBadge.label}
                      tone={statusBadge.tone}
                      icon={statusBadge.icon}
                      dot={!statusBadge.icon}
                      compact
                    />
                  ) : null}
                  <StatusPill
                    label={severityLabel(item.severity, report.scale)}
                    tone={actionable ? sevTone : "neutral"}
                    dot={actionable}
                    compact
                  />
                </View>
              </View>
              {loc ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    if (item.file && openFile) void openFile(item.file, item.line ?? undefined);
                  }}
                  style={(s) => ({
                    alignSelf: "flex-start",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    opacity: s.pressed ? 0.7 : 1,
                  })}
                >
                  <Icon name="FileText" size={12} color={theme.colors.accent} />
                  <Text style={{ color: theme.colors.accent, fontFamily: MONO_FONT, fontSize: 11.5 }}>{loc}</Text>
                </Pressable>
              ) : null}
              {shown.detail ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12.5, lineHeight: 18 }}>
                  <InlineMarkdown text={shown.detail} theme={theme} />
                </Text>
              ) : null}
              {item.evidence ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17.5 }}>
                  <InlineMarkdown text={item.evidence} theme={theme} />
                </Text>
              ) : null}
              {item.fix ? (
                item.fix.kind === "proposal" ? (
                  <View
                    style={{
                      borderRadius: RADIUS.md,
                      paddingHorizontal: 9,
                      paddingVertical: 7,
                      backgroundColor: isFixed
                        ? tintSurface(theme.colors.statusSuccess, 0.08)
                        : withAlpha(theme.colors.foreground, 0.035),
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: isFixed
                        ? tintBorder(theme.colors.statusSuccess, 0.3)
                        : theme.colors.border,
                      gap: 2,
                    }}
                  >
                    <Text
                      style={{
                        color: isFixed ? theme.colors.statusSuccess : theme.colors.foregroundMuted,
                        fontSize: 11,
                        fontWeight: "600",
                      }}
                    >
                      {fixLabel}
                    </Text>
                    <Text style={{ color: theme.colors.foreground, fontSize: 12, lineHeight: 17.5 }}>
                      <InlineMarkdown text={item.fix.text} theme={theme} />
                    </Text>
                  </View>
                ) : item.fix.kind === "patch" || item.fix.kind === "code" ? (
                  <CodeWell
                    title={item.fix.kind === "patch" ? "Patch" : fixLabel}
                    copyValue={item.fix.kind === "patch" ? item.fix.patch : item.fix.code}
                  >
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <Text
                        selectable
                        style={{
                          padding: 10,
                          color: theme.colors.foreground,
                          fontFamily: MONO_FONT,
                          fontSize: 11.5,
                          lineHeight: 17,
                        }}
                      >
                        {item.fix.kind === "patch" ? item.fix.patch : item.fix.code}
                      </Text>
                    </ScrollView>
                  </CodeWell>
                ) : null
              ) : null}
              {item.note ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17, fontStyle: "italic" }}>
                  <InlineMarkdown text={item.note} theme={theme} />
                </Text>
              ) : null}
              {feedback.controls(
                idx,
                `finding "${item.title}"`,
                original,
                actionable ? (
                  <ActionButton
                    variant="outline"
                    size="xs"
                    label="Fix this"
                    onPress={() => {
                      const msg = fixThisMessage(item);
                      void run([{ kind: "action", type: "send", text: msg }]);
                    }}
                  />
                ) : undefined,
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function Coverage({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const parsed = useMemo(() => readCoverage(props.report), [props.report]);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { report } = parsed;
  const totalRatio = headline(report.total, report.unit);
  const totalPct = covPercent(totalRatio);

  return (
    <View style={{ gap: 9 }}>
      {totalPct !== null ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
            Total {report.unit} coverage
          </Text>
          <StatusPill
            label={`${formatCovPercent(totalPct)} (${totalRatio?.covered}/${totalRatio?.total})`}
            tone={coverageTone(totalPct)}
          />
        </View>
      ) : null}
      <ListFrame>
        {report.files.slice(0, 25).map((file, idx) => {
          const ratio = headline(file, report.unit);
          const pct = covPercent(ratio) ?? 0;
          return (
            <View
              key={file.path}
              style={{
                paddingHorizontal: 11,
                paddingVertical: 8,
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
                gap: 3,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <Text style={{ color: theme.colors.foreground, fontFamily: MONO_FONT, fontSize: 12, flex: 1 }}>
                  {file.path}
                </Text>
                <StatusPill label={formatCovPercent(pct)} tone={coverageTone(pct)} dot={false} compact />
              </View>
              {file.uncovered && file.uncovered.length > 0 ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontFamily: MONO_FONT }}>
                  Uncovered lines: {file.uncovered.slice(0, 6).map(rangeLabel).join(", ")}
                </Text>
              ) : null}
            </View>
          );
        })}
      </ListFrame>
    </View>
  );
}

export function Dependencies({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const parsed = useMemo(() => readDependencies(props.report), [props.report]);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { report } = parsed;
  const groups = groupOutdated(report.outdated);

  return (
    <View style={{ gap: 12 }}>
      {report.vulnerable.length > 0 ? (
        <View style={{ gap: 6 }}>
          <SectionLabel>Vulnerabilities ({report.vulnerable.length})</SectionLabel>
          <View style={{ gap: 6 }}>
            {report.vulnerable.map((v, idx) => (
              <View
                key={idx}
                style={{
                  padding: 10,
                  borderRadius: RADIUS.md,
                  backgroundColor: tintSurface(theme.colors.statusDanger, 0.07),
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: tintBorder(theme.colors.statusDanger, 0.32),
                  borderLeftWidth: 3,
                  borderLeftColor: theme.colors.statusDanger,
                  gap: 3,
                }}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <Text style={{ color: theme.colors.foreground, fontFamily: MONO_FONT, fontSize: 12, fontWeight: "600" }}>
                    {v.name}
                  </Text>
                  <StatusPill label={v.severity} tone="bad" compact />
                </View>
                {v.advisories[0]?.title ? (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{v.advisories[0].title}</Text>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      ) : null}
      {groups.map((group) => (
        <View key={group.key} style={{ gap: 6 }}>
          <SectionLabel>
            {group.key} updates ({group.packages.length})
          </SectionLabel>
          <ListFrame>
            {group.packages.map((pkg, idx) => (
              <View
                key={pkg.name}
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingHorizontal: 11,
                  paddingVertical: 8,
                  borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                  borderTopColor: theme.colors.border,
                }}
              >
                <Text style={{ color: theme.colors.foreground, fontFamily: MONO_FONT, fontSize: 12 }}>{pkg.name}</Text>
                <Text style={{ color: theme.colors.foregroundMuted, fontFamily: MONO_FONT, fontSize: 12 }}>
                  {pkg.current} → <Text style={{ color: theme.colors.accent, fontWeight: "600" }}>{pkg.latest}</Text>
                </Text>
              </View>
            ))}
          </ListFrame>
        </View>
      ))}
    </View>
  );
}

export function Pipeline({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const parsed = useMemo(() => readPipeline(props.run), [props.run]);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { run } = parsed;

  return (
    <ListFrame>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 12,
          paddingVertical: 9,
          backgroundColor: withAlpha(theme.colors.surface2, 0.7),
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.border,
        }}
      >
        <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", flex: 1 }}>
          {run.title ?? run.name ?? "Pipeline"}
        </Text>
        <StatusPill label={jobCountsText(run.counts)} tone="neutral" dot={false} compact />
      </View>
      {run.stages.map((stage, sIdx) => (
        <View key={sIdx}>
          {stage.name ? (
            <View
              style={{
                paddingHorizontal: 12,
                paddingTop: 9,
                paddingBottom: 4,
                borderTopWidth: sIdx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
              }}
            >
              <SectionLabel>{stage.name}</SectionLabel>
            </View>
          ) : null}
          {stage.jobs.map((job, jIdx) => {
            const jobTone: Tone =
              job.status === "success"
                ? "good"
                : job.status === "failure"
                  ? "bad"
                  : job.status === "in_progress"
                    ? "info"
                    : "neutral";
            const iconName =
              job.status === "success"
                ? "CircleCheck"
                : job.status === "failure"
                  ? "CircleX"
                  : job.status === "in_progress"
                    ? "Clock"
                    : "Circle";
            return (
              <View
                key={jIdx}
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderTopWidth: jIdx === 0 && !stage.name && sIdx === 0 ? 0 : StyleSheet.hairlineWidth,
                  borderTopColor: withAlpha(theme.colors.border, 0.7),
                  gap: 8,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                  <Icon name={iconName} size={14} color={toneColor(theme, jobTone)} />
                  {job.url ? (
                    <ExternalLink href={job.url}>
                      <Text style={{ color: theme.colors.accent, fontSize: 12.5, fontWeight: "500" }}>{job.name}</Text>
                    </ExternalLink>
                  ) : (
                    <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>{job.name}</Text>
                  )}
                </View>
                {job.ms !== null ? (
                  <Text
                    style={{
                      color: theme.colors.foregroundMuted,
                      fontSize: 11.5,
                      fontFamily: MONO_FONT,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {formatElapsed(job.ms)}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
    </ListFrame>
  );
}

export function Benchmark({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const unit = optionalText(props.unit);
  const parsed = useMemo(() => readBenchmark(props.results, unit), [props.results, unit]);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { report } = parsed;

  if (report.kind === "compare") {
    return (
      <ListFrame>
        {report.rows.map((row, idx) => {
          const verdictTone: Tone =
            row.verdict === "better" ? "good" : row.verdict === "worse" ? "bad" : "neutral";
          return (
            <View
              key={idx}
              style={{
                flexDirection: compact ? "column" : "row",
                justifyContent: "space-between",
                alignItems: compact ? "flex-start" : "center",
                gap: compact ? 4 : 10,
                paddingHorizontal: 12,
                paddingVertical: 9,
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
              }}
            >
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "500", flex: compact ? undefined : 1 }}>
                {row.name}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: 12,
                    fontFamily: MONO_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatAmount(row.before, row.unit)} → {formatAmount(row.after, row.unit)}
                </Text>
                {row.percent !== null ? (
                  <StatusPill label={formatPerfPercent(row.percent)} tone={verdictTone} dot={false} compact />
                ) : null}
              </View>
            </View>
          );
        })}
      </ListFrame>
    );
  }

  if (report.kind === "runs") {
    return (
      <View style={{ gap: 8 }}>
        {report.groups.map((group, gIdx) => (
          <ListFrame key={gIdx}>
            {group.runs.map((run, rIdx) => (
              <View
                key={rIdx}
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  borderTopWidth: rIdx === 0 ? 0 : StyleSheet.hairlineWidth,
                  borderTopColor: theme.colors.border,
                }}
              >
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "500", flex: 1 }}>
                  {run.name}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text
                    style={{
                      color: theme.colors.foregroundMuted,
                      fontSize: 12,
                      fontFamily: MONO_FONT,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {formatAmount(run.mean, report.unit)}
                  </Text>
                  <StatusPill
                    label={run.ratio > 1 ? `${formatRatio(run.ratio, run.ratioStddev)}×` : "fastest"}
                    tone={run.ratio > 1 ? "neutral" : "good"}
                    dot={false}
                    compact
                  />
                </View>
              </View>
            ))}
          </ListFrame>
        ))}
      </View>
    );
  }

  return (
    <ListFrame>
      {report.runs.map((run, idx) => (
        <View
          key={idx}
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 12,
            paddingVertical: 9,
            borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
            borderTopColor: theme.colors.border,
          }}
        >
          <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "500" }}>{run.name}</Text>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, fontFamily: MONO_FONT }}>
            {Object.entries(run.values)
              .map(([k, v]) => `${k}: ${v}`)
              .join(" · ")}
          </Text>
        </View>
      ))}
    </ListFrame>
  );
}

export function Waterfall({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const unit = optionalText(props.unit);
  const parsed = useMemo(() => readWaterfall(props.spans, unit), [props.spans, unit]);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { waterfall } = parsed;
  const total = Math.max(1, waterfall.total);

  return (
    <View style={{ gap: 7 }}>
      {waterfall.spans.slice(0, 40).map((span) => {
        const leftPct = Math.min(95, Math.max(0, (span.start / total) * 100));
        const widthPct = Math.min(100 - leftPct, Math.max(2, ((span.end - span.start) / total) * 100));
        return (
          <View key={span.index} style={{ gap: 3 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.foreground,
                  fontSize: 12,
                  paddingLeft: span.depth * 10,
                  flex: 1,
                }}
              >
                {span.name}
              </Text>
              <Text
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: 11.5,
                  fontFamily: MONO_FONT,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {formatMs(span.end - span.start)}
              </Text>
            </View>
            <View
              style={{
                height: 7,
                borderRadius: RADIUS.pill,
                backgroundColor: theme.colors.surface0,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  marginLeft: `${leftPct}%`,
                  width: `${widthPct}%`,
                  height: "100%",
                  borderRadius: RADIUS.pill,
                  backgroundColor: theme.colors.accent,
                }}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function Treemap({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const unit = optionalText(props.unit);
  const parsed = useMemo(() => readTreemap(props.items, unit), [props.items, unit]);
  const [focusPath, setFocusPath] = useState("");
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { treemap } = parsed;
  const current = findNode(treemap.root, focusPath) ?? treemap.root;
  const crumbs = trail(treemap.root, current.path);
  const { nodes } = visibleChildren(current, 16);
  const total = Math.max(1, current.value);

  return (
    <View style={{ gap: 8 }}>
      {crumbs.length > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
          {crumbs.map((c, idx) => (
            <ActionButton
              key={c.path}
              variant="ghost"
              size="xs"
              label={c.name || "root"}
              trailingIcon={idx < crumbs.length - 1 ? "ChevronRight" : undefined}
              onPress={() => setFocusPath(c.path)}
            />
          ))}
        </View>
      ) : null}
      <ListFrame>
        {nodes.map((node, idx) => {
          const pct = Math.round((node.value / total) * 100);
          const drillable = node.children.length > 0;
          const inner = (
            <View style={{ paddingHorizontal: 11, paddingVertical: 9, gap: 5 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                  <Text style={{ color: theme.colors.foreground, fontFamily: MONO_FONT, fontSize: 12 }}>
                    {node.name}
                  </Text>
                  {drillable ? (
                    <Icon name="ChevronRight" size={13} color={theme.colors.foregroundMuted} />
                  ) : null}
                </View>
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: 12,
                    fontFamily: MONO_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatAmount(node.value, treemap.unit)} ({pct}%)
                </Text>
              </View>
              <View style={{ height: 6, borderRadius: RADIUS.pill, backgroundColor: theme.colors.surface0, overflow: "hidden" }}>
                <View
                  style={{
                    width: `${Math.max(2, pct)}%`,
                    height: "100%",
                    borderRadius: RADIUS.pill,
                    backgroundColor: theme.colors.accent,
                  }}
                />
              </View>
            </View>
          );
          return (
            <View
              key={node.path}
              style={{
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
              }}
            >
              {drillable ? (
                <InteractiveRow onPress={() => setFocusPath(node.path)}>{inner}</InteractiveRow>
              ) : (
                inner
              )}
            </View>
          );
        })}
      </ListFrame>
    </View>
  );
}

export function Tests({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const parsed = useMemo(() => readTestRun(props.results), [props.results]);
  const title = optionalText(props.title);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { run } = parsed;
  const summaryTone: Tone = run.counts.failed > 0 ? "bad" : run.counts.passed > 0 ? "good" : "neutral";

  return (
    <ListFrame>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 12,
          paddingVertical: 9,
          backgroundColor: withAlpha(theme.colors.surface2, 0.7),
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.border,
        }}
      >
        <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", flex: 1 }}>
          {title ?? "Test results"}
        </Text>
        <StatusPill
          label={`${countsText(run.counts)}${run.ms !== null ? ` · ${formatDuration(run.ms)}` : ""}`}
          tone={summaryTone}
          compact
        />
      </View>
      {run.tests.slice(0, 30).map((tc, idx) => {
        const color =
          tc.status === "passed"
            ? theme.colors.statusSuccess
            : tc.status === "failed"
              ? theme.colors.statusDanger
              : theme.colors.foregroundMuted;
        return (
          <View
            key={idx}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
              backgroundColor: tc.status === "failed" ? tintSurface(theme.colors.statusDanger, 0.06) : "transparent",
              gap: 5,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}>
                <Icon
                  name={tc.status === "passed" ? "CircleCheck" : tc.status === "failed" ? "CircleX" : "Circle"}
                  size={14}
                  color={color}
                />
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5, flex: 1 }}>{tc.name}</Text>
              </View>
              {tc.ms !== null ? (
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: 11.5,
                    fontFamily: MONO_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatDuration(tc.ms)}
                </Text>
              ) : null}
            </View>
            {tc.message ? (
              <View
                style={{
                  borderRadius: RADIUS.sm,
                  backgroundColor: theme.colors.surface0,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: tintBorder(theme.colors.statusDanger, 0.3),
                  padding: 8,
                }}
              >
                <Text
                  selectable
                  style={{ color: theme.colors.statusDanger, fontFamily: MONO_FONT, fontSize: 11.5, lineHeight: 17 }}
                >
                  {tc.message}
                </Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </ListFrame>
  );
}

export function Json({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const root = props.value ?? null;
  const label = optionalText(props.label);
  const initial = useMemo(() => [...defaultOpen(root)], [root]);
  const [openIds, setOpenIds] = usePersistedState<string[]>(
    `json:${propsKey(root)}`,
    initial,
    (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null),
  );
  const openSet = useMemo(() => new Set(["$", ...openIds]), [openIds]);
  const rows = useMemo(
    () => visibleJsonRows(root, (id) => openSet.has(id), () => CHILD_PAGE),
    [root, openSet],
  );

  return (
    <CodeWell
      icon="Code"
      title={`${label ?? "JSON"} · ${sizeText(root)}`}
      copyValue={formatJsonCopy(root)}
      copyToast="Copied JSON"
      theme={theme}
    >
      <View style={{ paddingVertical: 6 }}>
        {rows.slice(0, 80).map((row) => {
          if (row.type === "more") {
            return (
              <Text
                key={row.id}
                style={{
                  paddingLeft: 12 + row.depth * 14,
                  paddingVertical: 3,
                  color: theme.colors.foregroundMuted,
                  fontSize: 11.5,
                  fontFamily: MONO_FONT,
                }}
              >
                … {row.remaining} more
              </Text>
            );
          }
          const expandable = row.children > 0;
          const isOpen = openSet.has(row.id);
          const inner = (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: 10 + row.depth * 14,
                paddingRight: 11,
                paddingVertical: 3.5,
                gap: 6,
              }}
            >
              {expandable ? (
                <Icon
                  name={isOpen ? "ChevronDown" : "ChevronRight"}
                  size={12}
                  color={theme.colors.foregroundMuted}
                />
              ) : (
                <View style={{ width: 12 }} />
              )}
              {row.key !== null ? (
                <Text style={{ color: theme.colors.accent, fontFamily: MONO_FONT, fontSize: 12 }}>
                  {String(row.key)}:
                </Text>
              ) : null}
              <Text
                selectable
                numberOfLines={1}
                style={{
                  color: expandable
                    ? theme.colors.foregroundMuted
                    : typeof row.value === "string"
                      ? theme.colors.statusSuccess
                      : typeof row.value === "number"
                        ? theme.colors.statusWarning
                        : theme.colors.foreground,
                  fontFamily: MONO_FONT,
                  fontSize: 12,
                  flex: 1,
                }}
              >
                {expandable ? sizeText(row.value) : JSON.stringify(row.value)}
              </Text>
            </View>
          );

          return expandable ? (
            <InteractiveRow
              key={row.id}
              onPress={() => {
                setOpenIds((prev) =>
                  prev.includes(row.id) ? prev.filter((x) => x !== row.id) : [...prev, row.id],
                );
              }}
            >
              {inner}
            </InteractiveRow>
          ) : (
            <View key={row.id}>{inner}</View>
          );
        })}
      </View>
    </CodeWell>
  );
}
