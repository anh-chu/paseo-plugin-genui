import { Icon } from "@getpaseo/plugin/client/react-native";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { acceptanceVerdict, checkLabel, readAcceptance, verdictLine } from "../../shared/core/acceptance";
import { readCompare } from "../../shared/core/compare";
import {
  changeTotals,
  checkCounts,
  parseChangesTarget,
  parseCommitLimit,
  parsePathFilter,
  parseThreadIds,
  scopeLabel,
  threadStatusLabel,
  type ChangesResult,
  type CommitsResult,
  type EnvironmentsResult,
  type PullRequestResult,
  type ThreadsResult,
} from "../../shared/core/project";
import { chainSummary, mismatchText, readProvenance } from "../../shared/core/provenance";
import { analyse, countsText as werCountsText, formatWer, readTracks } from "../../shared/core/transcript";
import { optionalText, type Props, type Tone } from "../../shared/logic/values";
import { useProjectRpc } from "../loaders";
import { ErrorLine } from "../node-renderer";
import { useUiRuntime } from "../runtime";
import { LoadedImageView } from "./content";
import { Diff } from "./data";
import {
  ActionButton,
  InlineNotice,
  InteractiveRow,
  ListFrame,
  MONO_FONT,
  RADIUS,
  StatusPill,
  withAlpha,
} from "./design";

const CHANGES_ROWS = 50;

export function Changes({ props }: { props: Props }) {
  const { theme, agentId, blockKey } = useUiRuntime();
  const projectRpc = useProjectRpc();
  const rawTarget = optionalText(props.target);
  const parsedPaths = parsePathFilter(props.paths);
  const [state, setState] = useState<ChangesResult | null>(null);
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  // Keyed by the request so a new target or path filter starts collapsed again.
  const requestKey = `${rawTarget ?? ""}|${JSON.stringify(parsedPaths.ok ? parsedPaths.value : null)}`;
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const showAll = expandedFor === requestKey;

  useEffect(() => {
    const parsedTarget = parseChangesTarget(rawTarget);
    if (!parsedTarget.ok || !parsedPaths.ok) return;
    let live = true;
    void projectRpc
      .changes({
        agentId: agentId ?? "gallery",
        target: rawTarget,
        paths: parsedPaths.value ? [...parsedPaths.value] : null,
        blockKey,
        refresh: false,
      })
      .then((res) => {
        if (live) setState(res);
      });
    return () => {
      live = false;
    };
  }, [agentId, blockKey, parsedPaths, projectRpc, rawTarget]);

  if (!parsedPaths.ok) return <ErrorLine message={parsedPaths.error} />;
  if (state === null) {
    return (
      <View style={{ padding: 12, borderRadius: RADIUS.lg, backgroundColor: withAlpha(theme.colors.foreground, 0.03) }}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>Reading changes…</Text>
      </View>
    );
  }
  if (!state.ok) return <ErrorLine message={state.message} />;

  const totals = changeTotals(state.files);
  const patchByPath = new Map(state.patches.map((p) => [p.path, p.patch]));
  const shownFiles = showAll ? state.files : state.files.slice(0, CHANGES_ROWS);
  const hiddenFiles = state.files.length - shownFiles.length;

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
        <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "600" }}>
          {scopeLabel(state.scope)}
        </Text>
        <Text
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: 12,
            fontFamily: MONO_FONT,
            fontVariant: ["tabular-nums"],
          }}
        >
          {totals.files} files ·{" "}
          <Text style={{ color: theme.colors.statusSuccess, fontWeight: "600" }}>+{totals.additions}</Text>{" "}
          <Text style={{ color: theme.colors.statusDanger, fontWeight: "600" }}>−{totals.deletions}</Text>
        </Text>
      </View>
      {shownFiles.map((file, idx) => {
        const patch = patchByPath.get(file.path);
        const isOpen = expandedFile === file.path;
        return (
          <View
            key={file.path}
            style={{
              borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
            }}
          >
            <InteractiveRow
              onPress={() => setExpandedFile(isOpen ? null : file.path)}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                {patch ? (
                  <Icon
                    name={isOpen ? "ChevronDown" : "ChevronRight"}
                    size={13}
                    color={theme.colors.foregroundMuted}
                  />
                ) : null}
                <Text style={{ color: theme.colors.foreground, fontFamily: MONO_FONT, fontSize: 12, flex: 1 }}>
                  {file.path}
                </Text>
              </View>
              <Text
                style={{
                  color: theme.colors.foregroundMuted,
                  fontFamily: MONO_FONT,
                  fontSize: 12,
                  fontVariant: ["tabular-nums"],
                }}
              >
                <Text style={{ color: theme.colors.statusSuccess }}>+{file.additions}</Text>{" "}
                <Text style={{ color: theme.colors.statusDanger }}>−{file.deletions}</Text>
              </Text>
            </InteractiveRow>
            {isOpen && patch ? (
              <View style={{ paddingHorizontal: 10, paddingBottom: 10 }}>
                <Diff props={{ patch }} />
              </View>
            ) : null}
          </View>
        );
      })}
      {hiddenFiles > 0 ? (
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 7,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.colors.border,
          }}
        >
          <ActionButton
            variant="ghost"
            size="xs"
            label={`Show ${hiddenFiles} more file${hiddenFiles === 1 ? "" : "s"}`}
            onPress={() => setExpandedFor(requestKey)}
          />
        </View>
      ) : null}
    </ListFrame>
  );
}

export function Commits({ props }: { props: Props }) {
  const { theme, compact, agentId, blockKey } = useUiRuntime();
  const projectRpc = useProjectRpc();
  const limitParsed = parseCommitLimit(props.limit);
  const [state, setState] = useState<CommitsResult | null>(null);

  useEffect(() => {
    if (!limitParsed.ok) return;
    let live = true;
    void projectRpc
      .commits({ agentId: agentId ?? "gallery", blockKey, refresh: false })
      .then((res) => {
        if (live) setState(res);
      });
    return () => {
      live = false;
    };
  }, [agentId, blockKey, limitParsed.ok, projectRpc]);

  if (!limitParsed.ok) return <ErrorLine message={limitParsed.error} />;
  if (state === null) {
    return (
      <View style={{ padding: 12, borderRadius: RADIUS.lg, backgroundColor: withAlpha(theme.colors.foreground, 0.03) }}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>Reading commits…</Text>
      </View>
    );
  }
  if (!state.ok) return <ErrorLine message={state.message} />;

  const commits = limitParsed.value ? state.commits.slice(0, limitParsed.value) : state.commits;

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
        <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "600", fontFamily: MONO_FONT }}>
          {state.branch ?? "HEAD"} vs {state.base}
        </Text>
        <StatusPill
          label={`${commits.length} commit${commits.length === 1 ? "" : "s"}`}
          tone="neutral"
          dot={false}
          compact
        />
      </View>
      {commits.map((c, idx) => (
        <View
          key={c.sha}
          style={{
            flexDirection: compact ? "column" : "row",
            justifyContent: "space-between",
            alignItems: compact ? "flex-start" : "center",
            gap: compact ? 4 : 10,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
            borderTopColor: theme.colors.border,
          }}
        >
          {compact ? (
            <>
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "500" }}>
                {c.subject}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 1.5,
                    borderRadius: RADIUS.xs,
                    backgroundColor: theme.colors.surface0,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: theme.colors.border,
                  }}
                >
                  <Text style={{ color: theme.colors.accent, fontFamily: MONO_FONT, fontSize: 11 }}>{c.shortSha}</Text>
                </View>
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>{c.author}</Text>
              </View>
            </>
          ) : (
            <>
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: RADIUS.xs,
                  backgroundColor: theme.colors.surface0,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: theme.colors.border,
                }}
              >
                <Text style={{ color: theme.colors.accent, fontFamily: MONO_FONT, fontSize: 11.5 }}>{c.shortSha}</Text>
              </View>
              <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 12.5, flex: 1 }}>
                {c.subject}
              </Text>
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>{c.author}</Text>
            </>
          )}
        </View>
      ))}
    </ListFrame>
  );
}

export function PullRequest() {
  const { theme, agentId } = useUiRuntime();
  const projectRpc = useProjectRpc();
  const [state, setState] = useState<PullRequestResult | null>(null);

  useEffect(() => {
    let live = true;
    void projectRpc.pullRequest({ agentId: agentId ?? "gallery" }).then((res) => {
      if (live) setState(res);
    });
    return () => {
      live = false;
    };
  }, [agentId, projectRpc]);

  if (state === null) {
    return (
      <View style={{ padding: 12, borderRadius: RADIUS.lg, backgroundColor: withAlpha(theme.colors.foreground, 0.03) }}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>Reading pull request…</Text>
      </View>
    );
  }
  if (!state.ok) return <ErrorLine message={state.message} />;
  if (!state.pullRequest) {
    return (
      <InlineNotice tone="neutral" icon="GitPullRequest">
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12.5 }}>
          No open pull request for {state.branch ?? "this branch"}
        </Text>
      </InlineNotice>
    );
  }

  const pr = state.pullRequest;
  const prTone: Tone =
    pr.state.toLowerCase() === "open"
      ? "good"
      : pr.state.toLowerCase() === "closed"
        ? "bad"
        : "info";

  return (
    <View
      style={{
        borderRadius: RADIUS.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        backgroundColor: withAlpha(theme.colors.foreground, 0.025),
        padding: 13,
        gap: 7,
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <ExternalLink href={pr.url}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
            <Icon name="GitPullRequest" size={14} color={theme.colors.accent} />
            <Text style={{ color: theme.colors.accent, fontSize: 13.5, fontWeight: "600" }}>
              #{pr.number} {pr.title}
            </Text>
          </View>
        </ExternalLink>
        <StatusPill label={pr.state} tone={prTone} compact />
      </View>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, fontFamily: MONO_FONT }}>
        {pr.headRef} → {pr.baseRef}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <StatusPill label={`Checks: ${checkCounts(pr.checks)}`} tone="neutral" dot={false} compact />
        <StatusPill label={`Review: ${pr.review.state}`} tone="neutral" dot={false} compact />
      </View>
    </View>
  );
}

export function Threads({ props }: { props: Props }) {
  const { theme, agentId } = useUiRuntime();
  const projectRpc = useProjectRpc();
  const parsedIds = parseThreadIds(props.ids);
  const [state, setState] = useState<ThreadsResult | null>(null);

  useEffect(() => {
    if (!parsedIds.ok) return;
    let live = true;
    void projectRpc
      .threads({
        agentId: agentId ?? "gallery",
        ids: parsedIds.value ? [...parsedIds.value] : null,
      })
      .then((res) => {
        if (live) setState(res);
      });
    return () => {
      live = false;
    };
  }, [agentId, parsedIds, projectRpc]);

  if (!parsedIds.ok) return <ErrorLine message={parsedIds.error} />;
  if (state === null) {
    return (
      <View style={{ padding: 12, borderRadius: RADIUS.lg, backgroundColor: withAlpha(theme.colors.foreground, 0.03) }}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>Reading threads…</Text>
      </View>
    );
  }
  if (!state.ok) return <ErrorLine message={state.message} />;

  return (
    <ListFrame>
      {state.threads.map((t, idx) =>
        t.found ? (
          <View
            key={t.id}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
              gap: 4,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", flex: 1 }}>
                {t.title}
              </Text>
              <StatusPill label={threadStatusLabel(t)} tone="info" compact />
            </View>
            {t.lastMessage ? (
              <Text numberOfLines={2} style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 }}>
                {t.lastMessage.text}
              </Text>
            ) : null}
          </View>
        ) : (
          <View key={t.id} style={{ padding: 8 }}>
            <ErrorLine message={`Thread ${t.id} not found`} />
          </View>
        ),
      )}
    </ListFrame>
  );
}

export function Environments() {
  const { theme, agentId } = useUiRuntime();
  const projectRpc = useProjectRpc();
  const [state, setState] = useState<EnvironmentsResult | null>(null);

  useEffect(() => {
    let live = true;
    void projectRpc.environments({ agentId: agentId ?? "gallery" }).then((res) => {
      if (live) setState(res);
    });
    return () => {
      live = false;
    };
  }, [agentId, projectRpc]);

  if (state === null) {
    return (
      <View style={{ padding: 12, borderRadius: RADIUS.lg, backgroundColor: withAlpha(theme.colors.foreground, 0.03) }}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>Reading environments…</Text>
      </View>
    );
  }
  if (!state.ok) return <ErrorLine message={state.message} />;

  return (
    <ListFrame>
      {state.environments.map((env, idx) => (
        <View
          key={env.id}
          style={{
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
            borderTopColor: theme.colors.border,
            gap: 4,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", flex: 1 }}>
              {env.name ?? env.id} {env.branch ? `(${env.branch})` : ""}
            </Text>
            <StatusPill
              label={`${env.kind} · ${env.threadCounts.live} active`}
              tone={env.threadCounts.live > 0 ? "good" : "neutral"}
              compact
            />
          </View>
          {env.path ? (
            <Text style={{ color: theme.colors.foregroundMuted, fontFamily: MONO_FONT, fontSize: 11.5 }}>
              {env.path}
            </Text>
          ) : null}
        </View>
      ))}
    </ListFrame>
  );
}

export function Acceptance({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const parsed = useMemo(
    () => readAcceptance(props.criteria, props.columns),
    [props.criteria, props.columns],
  );
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { report } = parsed;
  const verdict = acceptanceVerdict(report);
  const verdictTone: Tone = verdict.tone;

  return (
    <View style={{ gap: 10 }}>
      <InlineNotice
        tone={verdictTone}
        icon={verdictTone === "good" ? "CircleCheck" : verdictTone === "bad" ? "CircleX" : "AlertTriangle"}
      >
        <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
          {verdictLine(verdict)}
        </Text>
      </InlineNotice>
      <ListFrame>
        {report.criteria.map((crit, idx) => (
          <View
            key={idx}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
              gap: 6,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "600" }}>
              {crit.name}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {(crit.cells ?? [crit.own]).map((chk, cIdx) => {
                const chkTone: Tone =
                  chk.status === "passed"
                    ? "good"
                    : chk.status === "failed"
                      ? "bad"
                      : chk.status === "claimed" || chk.status === "blocked"
                        ? "warn"
                        : "neutral";
                return (
                  <StatusPill
                    key={cIdx}
                    label={`${report.columns[cIdx] ? `${report.columns[cIdx]}: ` : ""}${checkLabel(chk)}`}
                    tone={chkTone}
                    compact
                  />
                );
              })}
            </View>
          </View>
        ))}
      </ListFrame>
    </View>
  );
}

export function Compare({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const parsed = useMemo(() => readCompare(props.images), [props.images]);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { images } = parsed;

  return (
    <View style={{ flexDirection: compact ? "column" : "row", gap: 10 }}>
      {images.map((img, idx) => (
        <View
          key={idx}
          style={{
            flex: 1,
            borderRadius: RADIUS.lg,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.colors.border,
            backgroundColor: withAlpha(theme.colors.foreground, 0.025),
            padding: 9,
            gap: 6,
          }}
        >
          <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>{img.label}</Text>
          <LoadedImageView src={img.src} alt={img.label} height={180} />
        </View>
      ))}
    </View>
  );
}

export function Transcript({ props }: { props: Props }) {
  const { theme, loadAudio, playAudio } = useUiRuntime();
  const parsed = useMemo(() => readTracks(props.tracks), [props.tracks]);
  const audioPath = optionalText(props.audio);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const analysis = useMemo(() => analyse(parsed.tracks), [parsed.tracks]);

  return (
    <View style={{ gap: 10 }}>
      {audioPath && loadAudio && playAudio ? (
        <ActionButton
          variant="primary"
          size="sm"
          icon="Play"
          label="Play recording"
          onPress={() => {
            void loadAudio(audioPath).then((res) => {
              if (res.ok) void playAudio(res.url);
            });
          }}
        />
      ) : null}
      <ListFrame>
        {parsed.tracks.map((track, idx) => {
          const comp = idx > 0 && analysis ? analysis.comparisons[idx - 1] : null;
          return (
            <View
              key={idx}
              style={{
                padding: 12,
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "600" }}>
                  {track.name}
                </Text>
                {comp ? (
                  <StatusPill
                    label={`${comp.wer !== null ? `WER ${formatWer(comp.wer)} · ` : ""}${werCountsText(comp.counts)}`}
                    tone="info"
                    dot={false}
                    compact
                  />
                ) : (
                  <StatusPill label="Reference" tone="neutral" dot={false} compact />
                )}
              </View>
              <Text selectable style={{ color: theme.colors.foreground, fontSize: 13, lineHeight: 20 }}>
                {track.words.map((w) => w.text).join(" ")}
              </Text>
            </View>
          );
        })}
      </ListFrame>
    </View>
  );
}

export function Provenance({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const parsed = useMemo(
    () => readProvenance(props.stages, props.expected),
    [props.stages, props.expected],
  );
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { provenance } = parsed;

  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
        {chainSummary(provenance)}
      </Text>
      {provenance.mismatches.map((m, idx) => (
        <InlineNotice key={idx} tone="bad" icon="AlertTriangle">
          <Text style={{ color: theme.colors.statusDanger, fontSize: 12 }}>
            {mismatchText(provenance.stages, m)}
          </Text>
        </InlineNotice>
      ))}
      <View>
        {provenance.stages.map((stage, idx) => {
          const isLast = idx === provenance.stages.length - 1;
          const stageTone: Tone =
            stage.status === "done"
              ? "good"
              : stage.status === "failed"
                ? "bad"
                : stage.status === "running"
                  ? "info"
                  : "neutral";
          return (
            <View key={idx} style={{ flexDirection: "row", alignItems: "stretch", gap: 10 }}>
              <View style={{ width: 22, alignItems: "center" }}>
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    borderWidth: 1.5,
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface0,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" }}>
                    {idx + 1}
                  </Text>
                </View>
                {!isLast ? (
                  <View
                    style={{
                      width: 1.5,
                      flex: 1,
                      minHeight: 12,
                      backgroundColor: theme.colors.border,
                      marginVertical: 3,
                    }}
                  />
                ) : null}
              </View>
              <View style={{ flex: 1, gap: 4, paddingTop: 1, paddingBottom: isLast ? 2 : 13 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
                    {stage.name}
                  </Text>
                  <StatusPill label={stage.status} tone={stageTone} compact />
                </View>
                {stage.facts.length > 0 ? (
                  <Text selectable style={{ color: theme.colors.foregroundMuted, fontSize: 11.5, fontFamily: MONO_FONT }}>
                    {stage.facts.map((f) => `${f.key}: ${f.value}`).join(" · ")}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
