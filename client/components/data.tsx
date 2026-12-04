import { Icon } from "@getpaseo/plugin/client/react-native";
import { InlineMarkdown } from "../markdown";
import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { calendarLayout, calendarStats, dayLabel, readDays } from "../../shared/logic/calendarMath";
import { percentages, pieSlices } from "../../shared/logic/chartMath";
import { buildTree, defaultExpanded, timelineEntries, visibleRows } from "../../shared/logic/content-model";
import {
  addMonths,
  dayKey,
  initialMonth,
  localToday,
  monthKey,
  monthWeeks,
  parseEvents,
  parseMonth,
} from "../../shared/logic/explain-logic";
import {
  asRecord,
  finiteNumber,
  formatNumber,
  isNode,
  isObject,
  list,
  optionalText,
  text,
  tone,
  type Props,
  type Tone,
} from "../../shared/logic/values";
import { ErrorLine, RenderNode } from "../node-renderer";
import { InTableContext, propsKey, toneColor, usePersistedState, useUiRuntime } from "../runtime";
import { hasOwnNumber } from "../../shared/logic/reply";
import {
  ActionButton,
  CodeWell,
  HighlightedCodeText,
  InteractiveRow,
  ListFrame,
  MONO_FONT,
  RADIUS,
  SegmentedToggle,
  StatusPill,
  tintBorder,
  tintSurface,
  withAlpha,
} from "./design";
import { useItemFeedback } from "./feedback";

function estimateCellChars(cell: unknown): number {
  if (cell === null || cell === undefined) return 0;
  if (isNode(cell)) {
    if (cell.type === "Badge") return Math.max(8, text(cell.props.text).length + 4);
    if (cell.type === "Icon") return 4;
    if (cell.type === "Sparkline") return 14;
    return 24;
  }
  return text(cell).length;
}

function isShortInlineCell(cell: unknown): boolean {
  if (cell === null || cell === undefined) return true;
  if (isNode(cell)) {
    return cell.type === "Badge" || cell.type === "Icon" || cell.type === "Sparkline";
  }
  const str = text(cell);
  return str.length <= 28 && !str.includes("\n");
}

function computeColumnWidths(
  columns: readonly string[],
  normalizedRows: readonly (readonly unknown[])[],
  compact: boolean,
): number[] {
  const minW = compact ? 88 : 96;
  const maxW = compact ? 172 : 240;
  return columns.map((col, cIdx) => {
    let maxChars = col.length + 2;
    for (let r = 0; r < Math.min(normalizedRows.length, 40); r++) {
      const len = estimateCellChars(normalizedRows[r]?.[cIdx]);
      if (len > maxChars) maxChars = len;
    }
    const ideal = Math.round(maxChars * 7.6 + 24);
    return Math.max(minW, Math.min(maxW, ideal));
  });
}

export function Table({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const columns = useMemo(
    () =>
      list(props.columns).map((col) => {
        const rec = asRecord(col);
        return rec ? text(rec.label ?? rec.key) : text(col);
      }),
    [props.columns],
  );
  const rows = list(props.rows);
  const normalizedRows = useMemo(
    () =>
      rows.map((row) => {
        const rec = asRecord(row);
        return Array.isArray(row)
          ? row
          : rec
            ? columns.map((c) => rec[c] ?? null)
            : [row];
      }),
    [rows, columns],
  );
  const feedback = useItemFeedback(`table:${propsKey(props.rows)}`, {
    comments: props.comments === true,
    editable: false,
  });

  const [containerWidth, setContainerWidth] = useState(0);
  const [viewOverride, setViewOverride] = useState<"cards" | "table" | null>(null);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - containerWidth) > 4) setContainerWidth(w);
  };

  const colWidths = useMemo(
    () => computeColumnWidths(columns, normalizedRows, compact),
    [columns, normalizedRows, compact],
  );
  const totalIdealWidth = useMemo(() => colWidths.reduce((a, b) => a + b, 0), [colWidths]);

  const canStack = columns.length >= 3;
  const overflowsWidth = containerWidth > 0 && totalIdealWidth > containerWidth + 8;
  const autoCards = canStack && (compact || (containerWidth > 0 && containerWidth < columns.length * 108));
  const mode: "cards" | "table" = !canStack ? "table" : (viewOverride ?? (autoCards ? "cards" : "table"));
  const showToolbar = canStack && (compact || autoCards || overflowsWidth || viewOverride !== null);

  // Use fluid wrapping table (no horizontal ScrollView!) when it fits or has <= 2 columns.
  const needsHorizontalScroll =
    mode === "table" &&
    columns.length > 2 &&
    (compact || overflowsWidth || (containerWidth === 0 && columns.length >= 5));

  const renderCell = (cell: unknown, emphasis = false) =>
    isNode(cell) ? (
      <RenderNode node={cell} />
    ) : (
      <Text
        selectable
        style={{
          color: theme.colors.foreground,
          fontSize: emphasis ? 13.5 : 12.5,
          fontWeight: emphasis ? "600" : "400",
          lineHeight: 18,
          fontVariant: ["tabular-nums"],
        }}
      >
        {text(cell)}
      </Text>
    );

  const renderGridTable = () => {
    const tableBody = (
      <View
        style={{
          borderRadius: RADIUS.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.border,
          overflow: "hidden",
          width: needsHorizontalScroll ? Math.max(totalIdealWidth, containerWidth) : "100%",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            backgroundColor: withAlpha(theme.colors.surface2, 0.72),
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.colors.border,
          }}
        >
          {columns.map((col, idx) => (
            <View
              key={`${col}:${idx}`}
              style={
                needsHorizontalScroll
                  ? { width: colWidths[idx], paddingHorizontal: 11, paddingVertical: 8 }
                  : { flex: colWidths[idx] ?? 1, minWidth: 0, paddingHorizontal: 11, paddingVertical: 8 }
              }
            >
              <Text
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: 11,
                  fontWeight: "600",
                  letterSpacing: 0.35,
                  textTransform: "uppercase",
                }}
              >
                {col}
              </Text>
            </View>
          ))}
        </View>
        {normalizedRows.map((cells, rIdx) => {
          const first = isNode(cells[0]) ? "" : text(cells[0]);
          const controls = feedback.controls(rIdx, `row ${rIdx + 1}${first ? ` (${first})` : ""}`, {});
          return (
            <View
              key={rIdx}
              style={{
                borderTopWidth: rIdx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
                {columns.map((_, cIdx) => {
                  const cell = cells[cIdx];
                  return (
                    <View
                      key={cIdx}
                      style={
                        needsHorizontalScroll
                          ? { width: colWidths[cIdx], paddingHorizontal: 11, paddingVertical: 9 }
                          : { flex: colWidths[cIdx] ?? 1, minWidth: 0, paddingHorizontal: 11, paddingVertical: 9 }
                      }
                    >
                      {renderCell(cell, cIdx === 0)}
                    </View>
                  );
                })}
              </View>
              {controls ? <View style={{ paddingHorizontal: 11, paddingBottom: 8 }}>{controls}</View> : null}
            </View>
          );
        })}
      </View>
    );

    if (!needsHorizontalScroll) return tableBody;
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={true}>
        {tableBody}
      </ScrollView>
    );
  };

  const renderStackedCards = () => (
    <ListFrame>
      {normalizedRows.map((cells, rIdx) => {
        const first = isNode(cells[0]) ? "" : text(cells[0]);
        const controls = feedback.controls(rIdx, `row ${rIdx + 1}${first ? ` (${first})` : ""}`, {});

        // Promote the first Badge column (after col 0) into the top-right header slot.
        let promotedIdx = -1;
        for (let c = 1; c < columns.length; c++) {
          const cell = cells[c];
          if (isNode(cell) && cell.type === "Badge") {
            promotedIdx = c;
            break;
          }
        }

        const shortAttrs: { label: string; cell: unknown; idx: number }[] = [];
        const wideAttrs: { label: string; cell: unknown; idx: number }[] = [];
        for (let c = 1; c < columns.length; c++) {
          if (c === promotedIdx) continue;
          const cell = cells[c];
          if (cell === null || cell === undefined || (!isNode(cell) && text(cell).trim() === "")) continue;
          const entry = { label: columns[c] ?? "", cell, idx: c };
          if (isShortInlineCell(cell)) {
            shortAttrs.push(entry);
          } else {
            wideAttrs.push(entry);
          }
        }

        return (
          <View
            key={rIdx}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 11,
              borderTopWidth: rIdx === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
              <View style={{ flex: 1, minWidth: 0 }}>{renderCell(cells[0], true)}</View>
              {promotedIdx !== -1 ? renderCell(cells[promotedIdx], false) : null}
            </View>

            {shortAttrs.length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {shortAttrs.map((attr) => (
                  <View key={attr.idx} style={{ minWidth: "44%", flexGrow: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: theme.colors.foregroundMuted,
                        fontSize: 10.5,
                        fontWeight: "600",
                        letterSpacing: 0.3,
                        textTransform: "uppercase",
                      }}
                    >
                      {attr.label}
                    </Text>
                    {renderCell(attr.cell)}
                  </View>
                ))}
              </View>
            ) : null}

            {wideAttrs.length > 0 ? (
              <View style={{ gap: 7 }}>
                {wideAttrs.map((attr) => (
                  <View key={attr.idx} style={{ gap: 2 }}>
                    <Text
                      style={{
                        color: theme.colors.foregroundMuted,
                        fontSize: 10.5,
                        fontWeight: "600",
                        letterSpacing: 0.3,
                        textTransform: "uppercase",
                      }}
                    >
                      {attr.label}
                    </Text>
                    {renderCell(attr.cell)}
                  </View>
                ))}
              </View>
            ) : null}

            {controls ? <View style={{ paddingTop: 2 }}>{controls}</View> : null}
          </View>
        );
      })}
    </ListFrame>
  );

  return (
    <InTableContext.Provider value={true}>
      <View onLayout={onLayout} style={{ gap: 7 }}>
        {showToolbar ? (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
              {rows.length} {rows.length === 1 ? "row" : "rows"} · {columns.length} columns
            </Text>
            <SegmentedToggle<"cards" | "table">
              value={mode}
              options={[
                { value: "cards", label: "Cards" },
                { value: "table", label: "Table" },
              ]}
              onChange={setViewOverride}
            />
          </View>
        ) : null}
        {mode === "cards" ? renderStackedCards() : renderGridTable()}
      </View>
    </InTableContext.Provider>
  );
}

interface ParsedSeries {
  name: string;
  values: (number | null)[];
  tone: Tone;
}

function parseChartSeries(raw: unknown): ParsedSeries[] {
  if (Array.isArray(raw)) {
    return [
      {
        name: "Value",
        values: raw.map((v) => finiteNumber(v)),
        tone: "info",
      },
    ];
  }
  if (isObject(raw)) {
    const tones: Tone[] = ["info", "good", "warn", "bad", "neutral"];
    return Object.entries(raw).map(([name, entry], idx) => {
      if (Array.isArray(entry)) {
        return {
          name,
          values: entry.map((v) => finiteNumber(v)),
          tone: tones[idx % tones.length]!,
        };
      }
      if (isObject(entry) && Array.isArray(entry.values)) {
        return {
          name,
          values: entry.values.map((v) => finiteNumber(v)),
          tone: tone(entry.tone as never),
        };
      }
      return { name, values: [], tone: tones[idx % tones.length]! };
    });
  }
  return [];
}

export function Chart({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const chartType = text(props.type) || "bar";
  const labels = list(props.labels).map((l) => text(l));
  const series = useMemo(() => parseChartSeries(props.series), [props.series]);
  const unit = optionalText(props.unit) ?? "";
  const fmtVal = (v: number) => (unit ? `${formatNumber(v)} ${unit}`.trim() : formatNumber(v));

  if (series.length === 0) return <ErrorLine message="Chart series is empty" />;

  if (chartType === "pie" || chartType === "funnel") {
    const first = series[0]!;
    const slices = pieSlices(labels, first.values, 8);
    const shares = percentages(slices.map((s) => s.value));
    const maxVal = Math.max(1, ...slices.map((s) => s.value));
    return (
      <View style={{ gap: 9 }}>
        {slices.map((slice, idx) => {
          const pct = chartType === "funnel" ? Math.round((slice.value / maxVal) * 100) : shares[idx] ?? 0;
          return (
            <View key={`${slice.label}:${idx}`} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "500" }}>
                  {slice.label}
                </Text>
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: 12,
                    fontFamily: MONO_FONT,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {fmtVal(slice.value)} ({pct}%)
                </Text>
              </View>
              <View
                style={{
                  height: 8,
                  borderRadius: RADIUS.pill,
                  backgroundColor: theme.colors.surface0,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: `${Math.max(2, Math.min(100, pct))}%`,
                    height: "100%",
                    backgroundColor: toneColor(theme, first.tone),
                    borderRadius: RADIUS.pill,
                  }}
                />
              </View>
            </View>
          );
        })}
      </View>
    );
  }

  if (chartType === "heatmap") {
    const allNums = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
    const maxVal = Math.max(1, ...allNums);
    return (
      <ScrollView horizontal>
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", gap: 4, paddingLeft: 80 }}>
            {labels.map((l, idx) => (
              <View key={idx} style={{ width: 54, alignItems: "center" }}>
                <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                  {l}
                </Text>
              </View>
            ))}
          </View>
          {series.map((row, rIdx) => (
            <View key={rIdx} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text
                numberOfLines={1}
                style={{ width: 76, color: theme.colors.foregroundMuted, fontSize: 11.5 }}
              >
                {row.name}
              </Text>
              {labels.map((_, cIdx) => {
                const v = row.values[cIdx] ?? 0;
                const intensity = Math.max(0.1, Math.min(0.75, (v / maxVal) * 0.75));
                return (
                  <View
                    key={cIdx}
                    style={{
                      width: 54,
                      height: 28,
                      borderRadius: RADIUS.xs + 1,
                      backgroundColor:
                        v > 0 ? tintSurface(theme.colors.accent, intensity) : theme.colors.surface0,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: theme.colors.border,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: v > 0 ? theme.colors.foreground : theme.colors.foregroundMuted,
                        fontSize: 11,
                        fontFamily: MONO_FONT,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {formatNumber(v)}
                    </Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    );
  }

  const allValues = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const maxAbs = Math.max(1, ...allValues.map((v) => Math.abs(v)));

  return (
    <View style={{ gap: 10 }}>
      {series.length > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {series.map((s, idx) => (
            <View key={idx} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: toneColor(theme, s.tone),
                }}
              />
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{s.name}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ gap: 9 }}>
        {labels.map((label, lIdx) => (
          <View key={`${label}:${lIdx}`} style={{ gap: 4 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "500" }}>
                {label}
              </Text>
              <Text
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: 12,
                  fontFamily: MONO_FONT,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {series
                  .map((s) => {
                    const v = s.values[lIdx];
                    return v === null || v === undefined ? "—" : fmtVal(v);
                  })
                  .join(" / ")}
              </Text>
            </View>
            <View style={{ gap: 3 }}>
              {series.map((s, sIdx) => {
                const v = s.values[lIdx] ?? 0;
                const pct = Math.min(100, Math.max(2, Math.round((Math.abs(v) / maxAbs) * 100)));
                return (
                  <View
                    key={sIdx}
                    style={{
                      height: series.length > 1 ? 6 : 8,
                      borderRadius: RADIUS.pill,
                      backgroundColor: theme.colors.surface0,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        width: `${pct}%`,
                        height: "100%",
                        backgroundColor: toneColor(theme, s.tone),
                        borderRadius: RADIUS.pill,
                      }}
                    />
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function Sparkline({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const values = list(props.values)
    .map((v) => finiteNumber(v))
    .filter((v): v is number => v !== null);
  const t = tone(props.tone);
  const color = toneColor(theme, t === "neutral" ? "info" : t);
  if (values.length === 0) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2, height: 24 }}>
        {values.map((v, idx) => {
          const h = Math.max(3, Math.round(((v - min) / span) * 22));
          return (
            <View
              key={idx}
              style={{
                width: 4,
                height: h,
                borderRadius: 2,
                backgroundColor: color,
              }}
            />
          );
        })}
      </View>
      <Text
        style={{
          color: theme.colors.foregroundMuted,
          fontSize: 11.5,
          fontFamily: MONO_FONT,
          fontVariant: ["tabular-nums"],
        }}
      >
        {formatNumber(values[values.length - 1]!)}
      </Text>
    </View>
  );
}

export function Progress({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const value = finiteNumber(props.value) ?? 0;
  const max = finiteNumber(props.max) ?? 100;
  const label = optionalText(props.label);
  const t = tone(props.tone);
  const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;
  const color = toneColor(theme, t === "neutral" ? "info" : t);

  return (
    <View style={{ gap: 5 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        {label ? (
          <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "500" }}>{label}</Text>
        ) : (
          <View />
        )}
        <Text
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: 12,
            fontFamily: MONO_FONT,
            fontVariant: ["tabular-nums"],
          }}
        >
          {pct}%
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
        <View style={{ width: `${pct}%`, height: "100%", backgroundColor: color, borderRadius: RADIUS.pill }} />
      </View>
    </View>
  );
}

export function Gauge({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const value = finiteNumber(props.value) ?? 0;
  const min = finiteNumber(props.min) ?? 0;
  const max = finiteNumber(props.max) ?? 100;
  const label = optionalText(props.label);
  const t = tone(props.tone);
  const span = Math.max(1, max - min);
  const pct = Math.min(100, Math.max(0, Math.round(((value - min) / span) * 100)));
  const color = toneColor(theme, t === "neutral" ? "info" : t);

  return (
    <View
      style={{
        borderRadius: RADIUS.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: withAlpha(theme.colors.border, 0.8),
        backgroundColor: withAlpha(theme.colors.foreground, 0.03),
        padding: 13,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
        <Text
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: 11,
            fontWeight: "600",
            letterSpacing: 0.35,
            textTransform: "uppercase",
          }}
        >
          {label ?? "Gauge"}
        </Text>
        <Text style={{ color, fontSize: 18, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
          {formatNumber(value)}{" "}
          <Text style={{ fontSize: 11.5, fontWeight: "400", color: theme.colors.foregroundMuted }}>
            / {formatNumber(max)}
          </Text>
        </Text>
      </View>
      <View
        style={{
          height: 8,
          borderRadius: RADIUS.pill,
          backgroundColor: theme.colors.surface0,
          overflow: "hidden",
        }}
      >
        <View style={{ width: `${pct}%`, height: "100%", backgroundColor: color, borderRadius: RADIUS.pill }} />
      </View>
    </View>
  );
}

export function SegmentedBar({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const unit = optionalText(props.unit) ?? "";
  const parts = list(props.parts).flatMap((p) => {
    const rec = asRecord(p);
    if (!rec) return [];
    const val = finiteNumber(rec.value);
    if (val === null || val <= 0) return [];
    return [{ label: text(rec.label), value: val, tone: tone(rec.tone) }];
  });
  const shares = percentages(parts.map((p) => p.value));
  const tones: Tone[] = ["info", "good", "warn", "bad", "neutral"];

  return (
    <View style={{ gap: 9 }}>
      <View
        style={{
          flexDirection: "row",
          height: 10,
          borderRadius: RADIUS.pill,
          overflow: "hidden",
          backgroundColor: theme.colors.surface0,
          gap: 2,
        }}
      >
        {parts.map((part, idx) => {
          const t = part.tone === "neutral" ? tones[idx % tones.length]! : part.tone;
          return (
            <View
              key={idx}
              style={{
                flex: Math.max(1, shares[idx] ?? 1),
                backgroundColor: toneColor(theme, t),
              }}
            />
          );
        })}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {parts.map((part, idx) => {
          const t = part.tone === "neutral" ? tones[idx % tones.length]! : part.tone;
          return (
            <View key={idx} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: toneColor(theme, t) }} />
              <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "500" }}>
                {part.label}{" "}
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontWeight: "400",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatNumber(part.value)}
                  {unit ? ` ${unit}` : ""} ({shares[idx] ?? 0}%)
                </Text>
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function Steps({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const items = list(props.items);
  const feedback = useItemFeedback(`steps:${propsKey(props.items)}`, {
    comments: props.comments === true,
    editable: props.editable === true,
  });

  return (
    <View>
      {items.map((item, idx) => {
        const obj = asRecord(item) ?? { title: text(item) };
        const original = { title: text(obj.title ?? obj.label), detail: optionalText(obj.detail) ?? "" };
        const { title, detail } = feedback.fields(idx, original);
        const status = text(obj.status);
        const isLast = idx === items.length - 1;
        const isDone = status === "done";
        const isCurrent = status === "current";
        const isBlocked = status === "blocked";

        const circleBg = isDone
          ? theme.colors.statusSuccess
          : isCurrent
            ? tintSurface(theme.colors.accent, 0.16)
            : isBlocked
              ? tintSurface(theme.colors.statusDanger, 0.16)
              : theme.colors.surface0;
        const circleBorder = isDone
          ? theme.colors.statusSuccess
          : isCurrent
            ? theme.colors.accent
            : isBlocked
              ? theme.colors.statusDanger
              : theme.colors.border;
        const railColor = isDone ? tintBorder(theme.colors.statusSuccess, 0.45) : theme.colors.border;

        return (
          <View key={idx} style={{ flexDirection: "row", alignItems: "stretch", gap: 11 }}>
            <View style={{ width: 24, alignItems: "center" }}>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  borderWidth: isCurrent ? 2 : 1.5,
                  borderColor: circleBorder,
                  backgroundColor: circleBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {isDone ? (
                  <Icon name="Check" size={12.5} color={theme.colors.accentForeground} />
                ) : isBlocked ? (
                  <Icon name="X" size={12} color={theme.colors.statusDanger} />
                ) : (
                  <Text
                    style={{
                      color: isCurrent ? theme.colors.accent : theme.colors.foregroundMuted,
                      fontSize: 11,
                      fontWeight: "700",
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {idx + 1}
                  </Text>
                )}
              </View>
              {!isLast ? (
                <View
                  style={{
                    width: 1.5,
                    flex: 1,
                    minHeight: 12,
                    backgroundColor: railColor,
                    marginVertical: 3,
                  }}
                />
              ) : null}
            </View>
            <View style={{ flex: 1, gap: 3, paddingTop: 2, paddingBottom: isLast ? 2 : 14 }}>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 }}>
                <Text
                  selectable
                  style={{
                    color: isDone ? theme.colors.foregroundMuted : theme.colors.foreground,
                    fontSize: 13.5,
                    fontWeight: "600",
                  }}
                >
                  {title}
                </Text>
                {isCurrent ? <StatusPill label="In progress" tone="info" compact /> : null}
                {isBlocked ? <StatusPill label="Blocked" tone="bad" compact /> : null}
              </View>
              {detail ? (
                <Text
                  selectable
                  style={{ color: theme.colors.foregroundMuted, fontSize: 12.5, lineHeight: 18 }}
                >
                  <InlineMarkdown text={detail} theme={theme} />
                </Text>
              ) : null}
              {feedback.controls(
                idx,
                hasOwnNumber(original.title) ? `step "${original.title}"` : `step ${idx + 1} (${original.title})`,
                original,
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function Timeline({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const entries = timelineEntries(list(props.items));

  return (
    <View>
      {entries.map((entry, idx) => {
        const isLast = idx === entries.length - 1;
        const dotColor =
          entry.tone === "neutral" ? theme.colors.foregroundMuted : toneColor(theme, entry.tone);
        return (
          <View key={idx} style={{ flexDirection: "row", alignItems: "stretch", gap: 11 }}>
            <View style={{ width: 14, alignItems: "center" }}>
              <View
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 5,
                  backgroundColor: dotColor,
                  marginTop: 5,
                }}
              />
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
            <View style={{ flex: 1, gap: 2, paddingBottom: isLast ? 2 : 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                <Text selectable style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", flex: 1 }}>
                  {entry.title}
                </Text>
                {entry.time ? (
                  <Text
                    style={{
                      color: theme.colors.foregroundMuted,
                      fontSize: 11.5,
                      fontFamily: MONO_FONT,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {entry.time}
                  </Text>
                ) : null}
              </View>
              {entry.detail ? (
                <Text selectable style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17.5 }}>
                  <InlineMarkdown text={entry.detail} theme={theme} />
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function Calendar({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const { events } = parseEvents(props.events);
  const requested = parseMonth(props.month);
  const today = useMemo(() => localToday(new Date()), []);
  const todayKey = useMemo(() => dayKey(today), [today]);
  const startMonth = useMemo(() => initialMonth(events, requested, today), [events, requested, today]);
  const [month, setMonth] = useState(startMonth);

  const weeks = useMemo(() => monthWeeks(month, 1), [month]);
  const byDay = useMemo(() => {
    const map = new Map<string, typeof events>();
    for (const ev of events) {
      map.set(ev.key, [...(map.get(ev.key) ?? []), ev]);
    }
    return map;
  }, [events]);

  return (
    <View
      style={{
        borderRadius: RADIUS.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        backgroundColor: withAlpha(theme.colors.foreground, 0.025),
        padding: 12,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 13.5, fontWeight: "600" }}>
          {monthKey(month)}
        </Text>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <ActionButton
            variant="ghost"
            size="xs"
            icon="ChevronLeft"
            accessibilityLabel="Previous month"
            onPress={() => setMonth((m) => addMonths(m, -1))}
          />
          <ActionButton
            variant="ghost"
            size="xs"
            icon="ChevronRight"
            accessibilityLabel="Next month"
            onPress={() => setMonth((m) => addMonths(m, 1))}
          />
        </View>
      </View>
      {weeks.map((week, wIdx) => (
        <View key={wIdx} style={{ flexDirection: "row", gap: 4 }}>
          {week.map((day, dIdx) => {
            const key = day === null ? "" : dayKey({ ...month, day });
            const isToday = key !== "" && key === todayKey;
            const dayEvents = key ? byDay.get(key) ?? [] : [];
            return (
              <View
                key={dIdx}
                style={{
                  flex: 1,
                  minHeight: 46,
                  borderRadius: RADIUS.sm,
                  padding: 5,
                  backgroundColor:
                    day === null
                      ? "transparent"
                      : isToday
                        ? tintSurface(theme.colors.accent, 0.1)
                        : theme.colors.surface0,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: isToday ? tintBorder(theme.colors.accent, 0.5) : theme.colors.border,
                  gap: 2,
                }}
              >
                {day !== null ? (
                  <Text
                    style={{
                      color: isToday ? theme.colors.accent : theme.colors.foregroundMuted,
                      fontSize: 10.5,
                      fontWeight: isToday ? "700" : "500",
                    }}
                  >
                    {day}
                  </Text>
                ) : null}
                {dayEvents.slice(0, 2).map((ev, eIdx) => (
                  <Text
                    key={eIdx}
                    numberOfLines={1}
                    style={{ color: toneColor(theme, ev.tone), fontSize: 10, fontWeight: "500" }}
                  >
                    {ev.title}
                  </Text>
                ))}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function CalendarHeatmap({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const { values } = useMemo(() => readDays(props.days), [props.days]);
  const label = optionalText(props.label);
  const stats = useMemo(() => calendarStats(values), [values]);
  const days = [...values.keys()].sort((a, b) => a - b);
  if (days.length === 0) return <ErrorLine message="CalendarHeatmap has no valid dates" />;
  const first = days[0]!;
  const last = Math.max(first + 28, days[days.length - 1]!);
  const layout = calendarLayout(first, last);
  const peakVal = stats.peak?.value ?? 1;

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "600" }}>
          {label ?? "Activity"}
        </Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5, fontVariant: ["tabular-nums"] }}>
          {formatNumber(stats.total)} total · {stats.active} active days
          {stats.peak ? ` · peak ${formatNumber(stats.peak.value)} (${dayLabel(stats.peak.day)})` : ""}
        </Text>
      </View>
      <ScrollView horizontal>
        <View style={{ flexDirection: "row", gap: 3 }}>
          {Array.from({ length: Math.min(53, layout.weeks) }, (_, w) => (
            <View key={w} style={{ gap: 3 }}>
              {Array.from({ length: 7 }, (__, d) => {
                const day = layout.start + w * 7 + d;
                const val = values.get(day) ?? 0;
                const active = val > 0;
                return (
                  <View
                    key={d}
                    style={{
                      width: 11,
                      height: 11,
                      borderRadius: 2.5,
                      backgroundColor: active
                        ? tintSurface(theme.colors.accent, Math.max(0.25, Math.min(1, val / peakVal)))
                        : theme.colors.surface0,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: active ? "transparent" : theme.colors.border,
                    }}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

export function Tree({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const roots = useMemo(() => buildTree(list(props.items)), [props.items]);
  const initialOpen = useMemo(() => [...defaultExpanded(roots)], [roots]);
  const [openIds, setOpenIds] = usePersistedState<string[]>(
    `tree:${propsKey(props.items)}`,
    initialOpen,
    (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null),
  );
  const openSet = useMemo(() => new Set(openIds), [openIds]);
  const rows = useMemo(() => visibleRows(roots, (id) => openSet.has(id)), [roots, openSet]);

  return (
    <CodeWell title="files" icon="Folder" theme={theme}>
      <View style={{ paddingVertical: 5 }}>
        {rows.map(({ item, depth }) => {
          const isOpen = openSet.has(item.id);
          const content = (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingLeft: 10 + depth * 16,
                paddingRight: 11,
                paddingVertical: 5,
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                {item.folder ? (
                  <Icon
                    name={isOpen ? "ChevronDown" : "ChevronRight"}
                    size={12}
                    color={theme.colors.foregroundMuted}
                  />
                ) : (
                  <View style={{ width: 12 }} />
                )}
                <Icon
                  name={item.folder ? (isOpen ? "FolderOpen" : "Folder") : "FileText"}
                  size={13}
                  color={item.folder ? theme.colors.accent : theme.colors.foregroundMuted}
                />
                <Text selectable style={{ color: theme.colors.foreground, fontFamily: MONO_FONT, fontSize: 12 }}>
                  {item.label}
                </Text>
              </View>
              {item.note !== null ? (
                isNode(item.note) ? (
                  <RenderNode node={item.note} />
                ) : (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>{text(item.note)}</Text>
                )
              ) : null}
            </View>
          );

          return item.folder ? (
            <InteractiveRow
              key={item.id}
              onPress={() => {
                setOpenIds((prev) =>
                  prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id],
                );
              }}
            >
              {content}
            </InteractiveRow>
          ) : (
            <View key={item.id}>{content}</View>
          );
        })}
      </View>
    </CodeWell>
  );
}

const PROSE_LANGUAGES = new Set(["markdown", "md", "text", "txt", "plain"]);

export function Code({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const code = text(props.code);
  const language = optionalText(props.language);
  const isProse = language !== null && PROSE_LANGUAGES.has(language.toLowerCase());
  const [wrapOverride, setWrapOverride] = useState<boolean | null>(null);
  const wrap = isProse || (wrapOverride ?? compact);

  return (
    <CodeWell
      title={language ?? "code"}
      icon="Code"
      copyValue={code}
      headerRight={
        !isProse ? (
          <ActionButton
            variant="ghost"
            size="xs"
            label={wrap ? "Scroll" : "Wrap"}
            onPress={() => setWrapOverride(!wrap)}
          />
        ) : null
      }
      theme={theme}
    >
      {wrap ? (
        <View style={{ padding: 12 }}>
          <HighlightedCodeText code={code} theme={theme} plain={isProse} />
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={true}>
          <View style={{ padding: 12 }}>
            <HighlightedCodeText code={code} theme={theme} />
          </View>
        </ScrollView>
      )}
    </CodeWell>
  );
}

export function Snippet({ props }: { props: Props }) {
  const { theme, openFile } = useUiRuntime();
  const filePath = text(props.path);
  const from = finiteNumber(props.from) ?? 1;
  const code = text(props.code);
  const lines = code.split("\n");
  const startLine = Math.round(from);

  return (
    <CodeWell
      title={`${filePath}:${startLine}`}
      icon="FileText"
      copyValue={code}
      onHeaderPress={openFile ? () => void openFile(filePath, startLine) : undefined}
      theme={theme}
    >
      <ScrollView horizontal>
        <View style={{ paddingVertical: 8, minWidth: "100%" }}>
          {lines.map((line, idx) => (
            <View key={idx} style={{ flexDirection: "row", paddingRight: 12 }}>
              <View
                style={{
                  width: 44,
                  paddingRight: 10,
                  marginRight: 10,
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
                    lineHeight: 18.5,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {startLine + idx}
                </Text>
              </View>
              <HighlightedCodeText code={line || " "} theme={theme} />
            </View>
          ))}
        </View>
      </ScrollView>
    </CodeWell>
  );
}

export function Diff({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const patch = text(props.patch);
  const lines = patch.split("\n");
  let additions = 0;
  let deletions = 0;
  for (const line of lines) {
    if (line.startsWith("+") && !line.startsWith("+++")) additions++;
    else if (line.startsWith("-") && !line.startsWith("---")) deletions++;
  }

  return (
    <CodeWell
      title="diff"
      icon="GitBranch"
      copyValue={patch}
      headerRight={
        additions > 0 || deletions > 0 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {additions > 0 ? (
              <Text style={{ color: theme.colors.statusSuccess, fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: "600" }}>
                +{additions}
              </Text>
            ) : null}
            {deletions > 0 ? (
              <Text style={{ color: theme.colors.statusDanger, fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: "600" }}>
                −{deletions}
              </Text>
            ) : null}
          </View>
        ) : null
      }
      theme={theme}
    >
      <ScrollView horizontal>
        <View style={{ paddingVertical: 6, minWidth: "100%" }}>
          {lines.map((line, idx) => {
            const added = line.startsWith("+") && !line.startsWith("+++");
            const removed = line.startsWith("-") && !line.startsWith("---");
            const hunk = line.startsWith("@@");
            const meta = line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ");
            const color = added
              ? theme.colors.statusSuccess
              : removed
                ? theme.colors.statusDanger
                : hunk
                  ? theme.colors.accent
                  : meta
                    ? theme.colors.foregroundMuted
                    : theme.colors.foreground;
            const bg = added
              ? tintSurface(theme.colors.statusSuccess, 0.12)
              : removed
                ? tintSurface(theme.colors.statusDanger, 0.12)
                : hunk
                  ? tintSurface(theme.colors.accent, 0.09)
                  : "transparent";
            return (
              <View
                key={idx}
                style={{
                  paddingHorizontal: 11,
                  paddingVertical: 1,
                  backgroundColor: bg,
                }}
              >
                <Text
                  selectable
                  style={{
                    color,
                    fontFamily: MONO_FONT,
                    fontSize: 12,
                    lineHeight: 18,
                  }}
                >
                  {line || " "}
                </Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </CodeWell>
  );
}
