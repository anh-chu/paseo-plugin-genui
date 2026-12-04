import { Markdown } from "@getpaseo/plugin/client/ui";
import React, { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { parseFlowchart } from "../../shared/diagram/flowchart";
import { parseSequence } from "../../shared/diagram/sequence";
import { parseDetails, type DiagramDetail } from "../../shared/logic/explain-logic";
import { isNode, text, type Props } from "../../shared/logic/values";
import { MarkdownText } from "../markdown";
import { ErrorLine, RenderNode } from "../node-renderer";
import { useUiRuntime } from "../runtime";
import {
  ActionButton,
  RADIUS,
  SectionLabel,
  SegmentedToggle,
  tintBorder,
  tintSurface,
} from "./design";

const HORIZONTAL_FLOW_RE = /^(\s*(?:flowchart|graph)\s+)(LR|RL)(?=\s|;|$)/im;

/** Wraps raw Mermaid source in a safely-sized backtick fence for Paseo's native Mermaid renderer. */
export function fenceMermaid(source: string): string {
  const normalized = source.replace(/\r\n?/g, "\n").trim();
  const runs = normalized.match(/`+/g);
  const maxBackticks = runs ? Math.max(...runs.map((r) => r.length)) : 0;
  const fence = "`".repeat(Math.max(3, maxBackticks + 1));
  return `${fence}mermaid\n${normalized}\n${fence}`;
}

function isHorizontalFlowchart(source: string): boolean {
  return HORIZONTAL_FLOW_RE.test(source);
}

function toVerticalFlowchart(source: string): string {
  return source.replace(HORIZONTAL_FLOW_RE, "$1TD");
}

function stripMermaidQuotes(raw: string): string {
  const trimmed = raw.trim();
  const quoted = /^"(.*)"$/s.exec(trimmed) ?? /^'(.*)'$/s.exec(trimmed);
  return (quoted ? quoted[1]! : trimmed).replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim();
}

/**
 * Extracts human-readable labels for node IDs (including cylinders, subgraphs,
 * diamonds, and sequence participants) so `details` inspect chips display clean names.
 */
function extractNodeLabels(source: string): Map<string, string> {
  const labels = new Map<string, string>();

  const flow = parseFlowchart(source);
  if (flow) {
    for (const node of flow.nodes) {
      if (node.label && node.label !== node.id) {
        labels.set(node.id.toLowerCase(), node.label.replace(/\n+/g, " ").trim());
      }
    }
  }

  const seq = parseSequence(source);
  if (seq) {
    for (const participant of seq.participants) {
      if (participant.label) {
        labels.set(participant.id.toLowerCase(), participant.label.trim());
      }
    }
  }

  // Catch shapes that the minimal flowchart subset skips (e.g. cylinder `id[(Label)]`).
  const extraShapes =
    /\b([\w.-]+)\s*(?:\[\(([^)]+)\)\]|\(\[([^\]]+)\]\)|\[\[([^\]]+)\]\]|\(\(([^)]+)\)\)|\{\{([^}]+)\}\}|\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\}|>([^\]]+)\])/g;
  let match: RegExpExecArray | null;
  while ((match = extraShapes.exec(source)) !== null) {
    const id = match[1]!;
    const raw =
      match[2] ??
      match[3] ??
      match[4] ??
      match[5] ??
      match[6] ??
      match[7] ??
      match[8] ??
      match[9] ??
      match[10];
    if (raw && !labels.has(id.toLowerCase())) {
      const cleaned = stripMermaidQuotes(raw);
      if (cleaned) labels.set(id.toLowerCase(), cleaned);
    }
  }

  return labels;
}

/**
 * Renders a Mermaid diagram using Paseo's native host Mermaid SVG engine
 * (pan/zoom, fullscreen viewer, and view-source on both desktop and mobile).
 */
export function MermaidView({ source }: { source: string }) {
  const { compact } = useUiRuntime();
  const normalized = source.replace(/\r\n?/g, "\n").trim();
  const horizontalFlow = useMemo(() => isHorizontalFlowchart(normalized), [normalized]);
  const [orientation, setOrientation] = useState<"vertical" | "original">("vertical");

  if (!normalized) return <ErrorLine message="Diagram source is empty" />;

  const effectiveSource =
    compact && horizontalFlow && orientation === "vertical"
      ? toVerticalFlowchart(normalized)
      : normalized;

  const fenced = useMemo(() => fenceMermaid(effectiveSource), [effectiveSource]);

  return (
    <View style={{ gap: 8, width: "100%" }}>
      {compact && horizontalFlow ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <SectionLabel>Layout</SectionLabel>
          <SegmentedToggle<"vertical" | "original">
            value={orientation}
            options={[
              { value: "vertical", label: "Vertical" },
              { value: "original", label: "Horizontal" },
            ]}
            onChange={setOrientation}
          />
        </View>
      ) : null}
      <View style={{ width: "100%" }}>
        <Markdown>{fenced}</Markdown>
      </View>
    </View>
  );
}

export function Diagram({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const source = text(props.mermaid);
  const details = useMemo(() => parseDetails(props.details) ?? [], [props.details]);
  const nodeLabels = useMemo(() => extractNodeLabels(source), [source]);
  const [selectedDetail, setSelectedDetail] = useState<DiagramDetail | null>(null);

  if (!source.trim()) return <ErrorLine message="Diagram source is empty" />;

  const labelFor = (detail: DiagramDetail): string =>
    nodeLabels.get(detail.key.toLowerCase()) ?? detail.key;

  return (
    <View style={{ gap: 10, width: "100%" }}>
      <MermaidView source={source} />

      {details.length > 0 ? (
        <View style={{ gap: 7 }}>
          <SectionLabel>Inspect nodes</SectionLabel>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {details.map((detail) => {
              const active = selectedDetail?.key === detail.key;
              return (
                <ActionButton
                  key={detail.key}
                  variant="outline"
                  size="sm"
                  label={labelFor(detail)}
                  selected={active}
                  onPress={() =>
                    setSelectedDetail((prev) => (prev?.key === detail.key ? null : detail))
                  }
                />
              );
            })}
          </View>
        </View>
      ) : null}

      {selectedDetail !== null ? (
        <View
          style={{
            borderRadius: RADIUS.lg,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: tintBorder(theme.colors.accent, 0.35),
            borderLeftWidth: 3,
            borderLeftColor: theme.colors.accent,
            backgroundColor: tintSurface(theme.colors.accent, 0.06),
            padding: 12,
            gap: 7,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Text style={{ color: theme.colors.accent, fontSize: 13, fontWeight: "600", flex: 1 }}>
              {labelFor(selectedDetail)}
            </Text>
            <ActionButton
              variant="ghost"
              size="xs"
              icon="X"
              accessibilityLabel="Close detail"
              onPress={() => setSelectedDetail(null)}
            />
          </View>
          {selectedDetail.parts.map((part, idx) =>
            typeof part === "string" ? (
              <MarkdownText key={idx} text={part} theme={theme} compact={compact} />
            ) : isNode(part) ? (
              <RenderNode key={idx} node={part} />
            ) : null,
          )}
        </View>
      ) : null}
    </View>
  );
}
