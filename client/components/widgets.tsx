import { ExternalLink } from "@getpaseo/plugin/client/ui";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { hasOwnNumber } from "../../shared/logic/reply";
import {
  decisionMessage,
  estimateTask,
  estimateTotals,
  estimateUnit,
  formatQuantity,
  formatWithUnit,
  initialChecks,
  nudgeWeight,
  planMessage,
  planTotal,
  rankOptions,
  readDecision,
  readEstimate,
  readPlan,
  round,
  weightMax,
  weightStep,
} from "../../shared/core/decisions";
import {
  axisShare,
  formatDay,
  formatRange,
  HEALTH_LABEL,
  localDay,
  readBoard,
  readRoadmap,
  readStatus,
  ROADMAP_STATUS_LABEL,
} from "../../shared/core/tracking";
import { parseSteps } from "../../shared/logic/explain-logic";
import { finiteNumber, optionalText, type Props, type Tone } from "../../shared/logic/values";
import {
  countdownSeconds,
  elapsedMs,
  formatClock,
  parseCards,
  parseQuestions,
  pauseClock,
  quizScore,
  remainingMs,
  startClock,
  STOPPED,
  type Clock,
} from "../../shared/logic/widget-logic";
import { InlineMarkdown, MarkdownText } from "../markdown";
import { ErrorLine } from "../node-renderer";
import { propsKey, usePersistedState, useUiRuntime } from "../runtime";
import {
  ActionButton,
  CodeWell,
  HighlightedCodeText,
  InteractiveRow,
  ListFrame,
  MONO_FONT,
  RADIUS,
  SectionLabel,
  SegmentedToggle,
  StatusPill,
  controlBorder,
  hoverFill,
  isHovered,
  pressFill,
  tintBorder,
  tintSurface,
  withAlpha,
} from "./design";
import { useItemFeedback } from "./feedback";
import { CheckBox } from "./inputs";

export function Timer({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const totalSeconds = finiteNumber(props.seconds);
  const label = optionalText(props.label) ?? (totalSeconds !== null ? "Timer" : "Stopwatch");
  const [clock, setClock] = useState<Clock>(STOPPED);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (clock.startedAt === null) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [clock.startedAt]);

  const running = clock.startedAt !== null;
  const shownSeconds =
    totalSeconds !== null
      ? countdownSeconds(remainingMs(clock, totalSeconds * 1000, now))
      : Math.floor(elapsedMs(clock, now) / 1000);

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        padding: 14,
        borderRadius: RADIUS.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        backgroundColor: withAlpha(theme.colors.foreground, 0.03),
      }}
    >
      <View style={{ gap: 2 }}>
        <SectionLabel>{label}</SectionLabel>
        <Text
          style={{
            color: theme.colors.foreground,
            fontSize: 24,
            fontWeight: "700",
            fontFamily: MONO_FONT,
            fontVariant: ["tabular-nums"],
          }}
        >
          {formatClock(shownSeconds)}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <ActionButton
          variant="primary"
          size="sm"
          icon={running ? "Pause" : "Play"}
          label={running ? "Pause" : "Start"}
          onPress={() => {
            const t = Date.now();
            setNow(t);
            setClock((c) => (c.startedAt === null ? startClock(c, t) : pauseClock(c, t)));
          }}
        />
        <ActionButton variant="outline" size="sm" icon="RotateCcw" label="Reset" onPress={() => setClock(STOPPED)} />
      </View>
    </View>
  );
}

export function Quiz({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const { questions } = parseQuestions(props.questions);
  const [picks, setPicks] = usePersistedState<(number | null)[]>(
    `quiz:${propsKey(props.questions)}`,
    questions.map(() => null),
    (v) => (Array.isArray(v) ? v.map((x) => (typeof x === "number" ? x : null)) : null),
  );
  if (questions.length === 0) return <ErrorLine message="Quiz has no valid questions" />;
  const answered = picks.filter((p) => p !== null).length;
  const score = quizScore(questions, picks);

  return (
    <View style={{ gap: 12 }}>
      {questions.map((q, qIdx) => {
        const picked = picks[qIdx] ?? null;
        return (
          <View
            key={qIdx}
            style={{
              borderRadius: RADIUS.lg,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: theme.colors.border,
              backgroundColor: withAlpha(theme.colors.foreground, 0.025),
              padding: 13,
              gap: 9,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 13.5, fontWeight: "600" }}>
              {qIdx + 1}. {q.q}
            </Text>
            <View style={{ gap: 6 }}>
              {q.options.map((opt, oIdx) => {
                const isPicked = picked === oIdx;
                const isCorrect = q.answer === oIdx;
                const showCorrect = picked !== null && isCorrect;
                const showWrong = isPicked && !isCorrect;
                const borderColor = showCorrect
                  ? tintBorder(theme.colors.statusSuccess, 0.65)
                  : showWrong
                    ? tintBorder(theme.colors.statusDanger, 0.65)
                    : controlBorder(theme);
                const bg = showCorrect
                  ? tintSurface(theme.colors.statusSuccess, 0.1)
                  : showWrong
                    ? tintSurface(theme.colors.statusDanger, 0.1)
                    : "transparent";
                return (
                  <Pressable
                    key={oIdx}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isPicked }}
                    onPress={() =>
                      setPicks((prev) => {
                        const copy = [...prev];
                        copy[qIdx] = oIdx;
                        return copy;
                      })
                    }
                    style={(state) => ({
                      paddingHorizontal: 11,
                      paddingVertical: 8,
                      borderRadius: RADIUS.md,
                      borderWidth: showCorrect || showWrong ? 1.5 : 1,
                      borderColor,
                      backgroundColor:
                        showCorrect || showWrong
                          ? bg
                          : state.pressed
                            ? pressFill(theme)
                            : isHovered(state)
                              ? hoverFill(theme)
                              : "transparent",
                    })}
                  >
                    <Text style={{ color: theme.colors.foreground, fontSize: 12.5 }}>{opt}</Text>
                  </Pressable>
                );
              })}
            </View>
            {picked !== null && q.why ? (
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17.5 }}>{q.why}</Text>
            ) : null}
          </View>
        );
      })}
      {answered > 0 ? (
        <StatusPill
          label={`Score: ${score} / ${questions.length}`}
          tone={score === questions.length ? "good" : "info"}
        />
      ) : null}
    </View>
  );
}

export function Flashcards({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const cards = parseCards(props.cards);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  if (cards.length === 0) return <ErrorLine message="Flashcards has no valid cards" />;
  const card = cards[Math.min(index, cards.length - 1)]!;

  return (
    <View style={{ gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        onPress={() => setFlipped((f) => !f)}
        style={(state) => ({
          minHeight: 120,
          borderRadius: RADIUS.lg,
          borderWidth: 1,
          borderColor: isHovered(state) ? withAlpha(theme.colors.accent, 0.5) : controlBorder(theme),
          backgroundColor: flipped
            ? tintSurface(theme.colors.accent, 0.06)
            : state.pressed
              ? pressFill(theme)
              : isHovered(state)
                ? hoverFill(theme)
                : withAlpha(theme.colors.foreground, 0.025),
          padding: 18,
          justifyContent: "center",
          alignItems: "center",
          gap: 8,
        })}
      >
        <StatusPill
          label={`${flipped ? "Answer" : "Prompt"} · ${index + 1} / ${cards.length}`}
          tone={flipped ? "info" : "neutral"}
          dot={false}
          compact
        />
        <Text style={{ color: theme.colors.foreground, fontSize: 14.5, fontWeight: "600", textAlign: "center" }}>
          {flipped ? card.back : card.front}
        </Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>Tap card to flip</Text>
      </Pressable>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <ActionButton
          variant="outline"
          size="sm"
          icon="ChevronLeft"
          label="Previous"
          onPress={() => {
            setFlipped(false);
            setIndex((i) => (i > 0 ? i - 1 : cards.length - 1));
          }}
        />
        <ActionButton
          variant="outline"
          size="sm"
          trailingIcon="ChevronRight"
          label="Next"
          onPress={() => {
            setFlipped(false);
            setIndex((i) => (i + 1) % cards.length);
          }}
        />
      </View>
    </View>
  );
}

export function Walkthrough({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const { steps } = parseSteps(props.steps);
  const [stepIdx, setStepIdx] = useState(0);
  if (steps.length === 0) return <ErrorLine message="Walkthrough has no steps" />;
  const current = steps[Math.min(stepIdx, steps.length - 1)]!;

  return (
    <View
      style={{
        borderRadius: RADIUS.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        backgroundColor: withAlpha(theme.colors.foreground, 0.025),
        padding: 14,
        gap: 11,
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600", flex: 1 }}>
          {current.title || `Step ${stepIdx + 1}`}
        </Text>
        <StatusPill label={`${stepIdx + 1} / ${steps.length}`} tone="info" dot={false} compact />
      </View>
      {current.body ? <MarkdownText text={current.body} theme={theme} compact={compact} /> : null}
      {current.code ? (
        <CodeWell title={current.language ?? "code"} copyValue={current.code} theme={theme}>
          <ScrollView horizontal>
            <View style={{ padding: 11 }}>
              <HighlightedCodeText code={current.code} theme={theme} />
            </View>
          </ScrollView>
        </CodeWell>
      ) : null}
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 2 }}>
        <ActionButton
          variant="outline"
          size="sm"
          icon="ChevronLeft"
          label="Back"
          disabled={stepIdx === 0}
          onPress={() => setStepIdx((i) => Math.max(0, i - 1))}
        />
        <ActionButton
          variant="primary"
          size="sm"
          trailingIcon="ChevronRight"
          label="Next"
          disabled={stepIdx >= steps.length - 1}
          onPress={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
        />
      </View>
    </View>
  );
}

export function Plan({ props }: { props: Props }) {
  const { theme, run, answer } = useUiRuntime();
  const { steps, error } = readPlan(props.steps);
  const submitLabel = optionalText(props.submit) ?? "Approve plan";
  const [checked, setChecked] = usePersistedState<boolean[]>(
    `plan:${propsKey(props.steps)}`,
    initialChecks(steps),
    (v) => (Array.isArray(v) ? v.map(Boolean) : null),
  );
  const feedback = useItemFeedback(`plan:${propsKey(props.steps)}`, {
    comments: props.comments === true,
    editable: props.editable === true,
  });
  if (error) return <ErrorLine message={error} />;
  const total = planTotal(steps, checked);

  return (
    <View style={{ gap: 10 }}>
      <ListFrame>
        {steps.map((step, idx) => {
          const isOn = checked[idx] !== false;
          const original = { title: step.title, detail: step.detail ?? "" };
          const shown = feedback.fields(idx, original);
          const toggle = () =>
            setChecked((prev) => {
              const next = [...prev];
              next[idx] = !isOn;
              return next;
            });
          const riskTone: Tone | null =
            step.risk === "high" ? "bad" : step.risk === "medium" ? "warn" : step.risk === "low" ? "good" : null;
          return (
            <View
              key={idx}
              style={{
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
              }}
            >
              <InteractiveRow
                accessibilityRole="checkbox"
                selected={isOn}
                onPress={toggle}
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}
              >
                <View style={{ paddingTop: 1 }}>
                  <CheckBox checked={isOn} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <Text
                      style={{
                        color: isOn ? theme.colors.foreground : theme.colors.foregroundMuted,
                        fontSize: 13,
                        fontWeight: "600",
                        flex: 1,
                      }}
                    >
                      {hasOwnNumber(shown.title) ? shown.title : `${idx + 1}. ${shown.title}`}
                    </Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {riskTone && step.risk ? (
                        <StatusPill label={`${step.risk} risk`} tone={riskTone} dot={false} compact />
                      ) : null}
                      {step.estimate ? (
                        <StatusPill label={step.estimate} tone="neutral" dot={false} compact />
                      ) : null}
                    </View>
                  </View>
                  {shown.detail ? (
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17.5 }}>
                      <InlineMarkdown text={shown.detail} theme={theme} />
                    </Text>
                  ) : null}
                  {step.files.length > 0 ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 2 }}>
                      {step.files.map((f, fIdx) => (
                        <View
                          key={fIdx}
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: RADIUS.xs,
                            backgroundColor: theme.colors.surface0,
                            borderWidth: StyleSheet.hairlineWidth,
                            borderColor: theme.colors.border,
                          }}
                        >
                          <Text style={{ color: theme.colors.foregroundMuted, fontFamily: MONO_FONT, fontSize: 11 }}>
                            {f.line === null ? f.path : `${f.path}:${f.line}`}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              </InteractiveRow>
              {props.comments === true || props.editable === true ? (
                <View style={{ paddingLeft: 39, paddingRight: 12, paddingBottom: 9 }}>
                  {feedback.controls(
                    idx,
                    hasOwnNumber(step.title) ? `step "${step.title}"` : `step ${idx + 1} (${step.title})`,
                    original,
                  )}
                </View>
              ) : null}
            </View>
          );
        })}
      </ListFrame>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
          {total.total
            ? `Estimated total: ${formatQuantity(total.total)}`
            : `${checked.filter(Boolean).length} of ${steps.length} steps selected`}
        </Text>
        {answer ? (
          <StatusPill label="Approved" tone="good" icon="CircleCheck" />
        ) : (
          <ActionButton
            variant="primary"
            size="md"
            label={submitLabel}
            onPress={() => {
              const msg = planMessage(steps, checked, "");
              if (msg) void run([{ kind: "action", type: "send", text: msg }]);
            }}
          />
        )}
      </View>
    </View>
  );
}

export function Decision({ props }: { props: Props }) {
  const { theme, run } = useUiRuntime();
  const feedback = useItemFeedback(`decision:${propsKey(props.options)}`, {
    comments: props.comments === true,
    editable: false,
  });
  const parsed = readDecision(props.options, props.criteria);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const { model } = parsed;
  const [weights, setWeights] = usePersistedState<number[]>(
    `decision:${propsKey(props)}`,
    model.criteria.map((c) => c.weight),
    (v) => (Array.isArray(v) && v.length === model.criteria.length ? v.map((n) => Number(n) || 0) : null),
  );

  const ranked = rankOptions(model, weights);
  const step = weightStep(weights);
  const maxW = weightMax(weights);

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 7 }}>
        <SectionLabel>Criteria weights</SectionLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {model.criteria.map((c, cIdx) => {
            const w = weights[cIdx] ?? c.weight;
            return (
              <View
                key={cIdx}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 9,
                  paddingVertical: 4,
                  borderRadius: RADIUS.pill,
                  backgroundColor: theme.colors.surface0,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: theme.colors.border,
                }}
              >
                <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "500" }}>{c.name}</Text>
                <ActionButton
                  variant="ghost"
                  size="xs"
                  icon="Minus"
                  accessibilityLabel={`Decrease ${c.name}`}
                  onPress={() =>
                    setWeights((prev) =>
                      prev.map((val, i) => (i === cIdx ? nudgeWeight(val, -1, step, maxW) : val)),
                    )
                  }
                />
                <Text
                  style={{
                    color: theme.colors.accent,
                    fontSize: 12,
                    fontWeight: "600",
                    fontFamily: MONO_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {round(w, 2)}
                </Text>
                <ActionButton
                  variant="ghost"
                  size="xs"
                  icon="Plus"
                  accessibilityLabel={`Increase ${c.name}`}
                  onPress={() =>
                    setWeights((prev) =>
                      prev.map((val, i) => (i === cIdx ? nudgeWeight(val, 1, step, maxW) : val)),
                    )
                  }
                />
              </View>
            );
          })}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        {ranked.map((entry, rIdx) => {
          const opt = model.options[entry.index]!;
          const isLeader = rIdx === 0;
          return (
            <View
              key={entry.index}
              style={{
                borderRadius: RADIUS.lg,
                borderWidth: isLeader ? 1 : StyleSheet.hairlineWidth,
                borderColor: isLeader ? tintBorder(theme.colors.accent, 0.45) : theme.colors.border,
                backgroundColor: isLeader
                  ? tintSurface(theme.colors.accent, 0.06)
                  : withAlpha(theme.colors.foreground, 0.025),
                padding: 12,
                gap: 7,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}>
                  <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
                    {opt.name}
                  </Text>
                  {isLeader ? <StatusPill label="Top pick" tone="info" dot={false} compact /> : null}
                </View>
                <Text
                  style={{
                    color: isLeader ? theme.colors.accent : theme.colors.foreground,
                    fontSize: 13,
                    fontFamily: MONO_FONT,
                    fontWeight: isLeader ? "700" : "500",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {round(entry.total, 2)} / {model.scale}
                </Text>
              </View>
              {opt.pros.length > 0 ? (
                <Text style={{ color: theme.colors.statusSuccess, fontSize: 12, lineHeight: 17 }}>
                  + {opt.pros.join(" · ")}
                </Text>
              ) : null}
              {opt.cons.length > 0 ? (
                <Text style={{ color: theme.colors.statusWarning, fontSize: 12, lineHeight: 17 }}>
                  − {opt.cons.join(" · ")}
                </Text>
              ) : null}
              <View style={{ paddingTop: 2 }}>
                <ActionButton
                  variant={isLeader ? "primary" : "outline"}
                  size="sm"
                  label={`Go with ${opt.name}`}
                  onPress={() => {
                    const msg = decisionMessage(model, entry.index, weights);
                    void run([{ kind: "action", type: "send", text: msg }]);
                  }}
                />
              </View>
              {feedback.controls(entry.index, `option "${opt.name}"`, {})}
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function Estimate({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const { tasks, error } = readEstimate(props.tasks);
  if (error) return <ErrorLine message={error} />;
  const unit = estimateUnit(props.unit);
  const estimates = tasks.map(estimateTask);
  const totals = estimateTotals(estimates);

  const statTile = (label: string, value: string, color: string) => (
    <View
      style={{
        flex: 1,
        minWidth: compact ? 92 : 110,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: RADIUS.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: withAlpha(theme.colors.border, 0.8),
        backgroundColor: withAlpha(theme.colors.foreground, 0.03),
        gap: 2,
      }}
    >
      <SectionLabel>{label}</SectionLabel>
      <Text style={{ color, fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{value}</Text>
    </View>
  );

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {statTile("P50 Expected", formatWithUnit(totals.p50, unit), theme.colors.foreground)}
        {statTile("P80", formatWithUnit(totals.p80, unit), theme.colors.accent)}
        {statTile("P90 Safe", formatWithUnit(totals.p90, unit), theme.colors.statusWarning)}
      </View>
      <ListFrame>
        {estimates.map((est, idx) => (
          <View
            key={idx}
            style={{
              flexDirection: compact ? "column" : "row",
              justifyContent: "space-between",
              alignItems: compact ? "flex-start" : "center",
              gap: compact ? 3 : 10,
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: compact ? "500" : "400", flex: compact ? undefined : 1 }}>
              {est.task.title}
            </Text>
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: 12,
                fontFamily: MONO_FONT,
                fontVariant: ["tabular-nums"],
              }}
            >
              {est.error ? est.error : `${est.task.low} / ${round(est.likely, 1)} / ${est.task.high} ${unit}`}
            </Text>
          </View>
        ))}
      </ListFrame>
    </View>
  );
}

export function Board({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const parsed = readBoard(props.items, props.columns);
  const [activeColIdx, setActiveColIdx] = useState(0);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const board = parsed.value;

  const renderColumnCard = (card: (typeof board.columns)[number]["cards"][number]) => (
    <View
      key={card.id}
      style={{
        borderRadius: RADIUS.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        padding: 10,
        gap: 5,
      }}
    >
      {card.key || card.priority ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          {card.key ? (
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontFamily: MONO_FONT }}>
              {card.key}
            </Text>
          ) : (
            <View />
          )}
          {card.priority ? <StatusPill label={card.priority} tone="info" dot={false} compact /> : null}
        </View>
      ) : null}
      {card.url ? (
        <ExternalLink href={card.url}>
          <Text style={{ color: theme.colors.accent, fontSize: 12.5, fontWeight: "500" }}>{card.title}</Text>
        </ExternalLink>
      ) : (
        <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "500" }}>
          {card.title}
        </Text>
      )}
      {card.owners.length > 0 ? (
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>{card.owners.join(", ")}</Text>
      ) : null}
    </View>
  );

  // On compact/mobile, show one full-width column at a time with a pill tab strip instead of sideways kanban scroll.
  if (compact && board.columns.length > 1) {
    const safeIdx = Math.min(Math.max(0, activeColIdx), board.columns.length - 1);
    const activeCol = board.columns[safeIdx]!;
    return (
      <View style={{ gap: 9 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <SegmentedToggle
            value={String(safeIdx)}
            options={board.columns.map((col, idx) => ({
              value: String(idx),
              label: `${col.label} (${col.cards.length})`,
            }))}
            onChange={(val) => setActiveColIdx(Number(val))}
          />
        </ScrollView>
        <View
          style={{
            borderRadius: RADIUS.lg,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface0,
            padding: 9,
            gap: 7,
          }}
        >
          {activeCol.cards.length > 0 ? (
            activeCol.cards.map(renderColumnCard)
          ) : (
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, padding: 6 }}>
              No items in {activeCol.label}
            </Text>
          )}
        </View>
      </View>
    );
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={true}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {board.columns.map((col) => (
          <View
            key={col.status}
            style={{
              width: 236,
              borderRadius: RADIUS.lg,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface0,
              padding: 9,
              gap: 7,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 2 }}>
              <SectionLabel>{col.label}</SectionLabel>
              <StatusPill label={String(col.cards.length)} tone="neutral" dot={false} compact />
            </View>
            {col.cards.map(renderColumnCard)}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

export function Roadmap({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const today = useMemo(() => localDay(new Date()), []);
  const parsed = readRoadmap(props.items, today);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const roadmap = parsed.value;

  return (
    <View style={{ gap: 10 }}>
      {roadmap.lanes.map((lane, lIdx) => (
        <View
          key={lIdx}
          style={{
            borderRadius: RADIUS.lg,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.colors.border,
            backgroundColor: withAlpha(theme.colors.foreground, 0.025),
            padding: 12,
            gap: 10,
          }}
        >
          {lane.name ? <SectionLabel>{lane.name}</SectionLabel> : null}
          {lane.items.map((item) => {
            const leftPct = Math.max(0, Math.min(95, axisShare(item.start, roadmap) * 100));
            const rightPct = Math.max(leftPct + 3, Math.min(100, axisShare(item.end + 1, roadmap) * 100));
            const widthPct = Math.max(3, rightPct - leftPct);
            const itemTone: Tone =
              item.status === "done"
                ? "good"
                : item.status === "blocked" || item.status === "at-risk"
                  ? "warn"
                  : "info";
            const barColor =
              item.status === "done"
                ? theme.colors.statusSuccess
                : item.status === "blocked" || item.status === "at-risk"
                  ? theme.colors.statusWarning
                  : theme.colors.accent;
            return (
              <View key={item.index} style={{ gap: 5 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "500", flex: 1 }}>
                    {item.title}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontFamily: MONO_FONT }}>
                      {formatRange(item.start, item.end, today)}
                    </Text>
                    <StatusPill label={ROADMAP_STATUS_LABEL[item.status]} tone={itemTone} dot={false} compact />
                  </View>
                </View>
                <View style={{ height: 7, borderRadius: RADIUS.pill, backgroundColor: theme.colors.surface0, overflow: "hidden" }}>
                  <View
                    style={{
                      marginLeft: `${leftPct}%`,
                      width: `${widthPct}%`,
                      height: "100%",
                      borderRadius: RADIUS.pill,
                      backgroundColor: barColor,
                    }}
                  />
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function Status({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const today = useMemo(() => localDay(new Date()), []);
  const parsed = readStatus(props.items, today);
  if (!parsed.ok) return <ErrorLine message={parsed.error} />;
  const report = parsed.value;

  return (
    <ListFrame>
      {report.items.map((item, idx) => {
        const itemTone: Tone =
          item.status === "on-track" || item.status === "done"
            ? "good"
            : item.status === "at-risk"
              ? "warn"
              : item.status === "off-track" || item.status === "blocked"
                ? "bad"
                : "neutral";
        const statusLabel = `${item.status ? HEALTH_LABEL[item.status] : item.given ?? "Unknown"}${
          item.progress !== null ? ` · ${Math.round(item.progress)}%` : ""
        }`;
        return (
          <View
            key={item.index}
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
                {item.name}
              </Text>
              <StatusPill label={statusLabel} tone={itemTone} compact />
            </View>
            {item.note || item.owner || item.due !== null ? (
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 }}>
                {[item.owner, item.due !== null ? `Due ${formatDay(item.due, today)}` : null, item.note]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            ) : null}
          </View>
        );
      })}
    </ListFrame>
  );
}
