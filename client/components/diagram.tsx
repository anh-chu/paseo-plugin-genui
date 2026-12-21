import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/react-native";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  Modal as RNModal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { ScrollView } from "../host-scroll";
import { parseFlowchart, type Flowchart, type NodeShape } from "../../shared/diagram/flowchart";
import {
  EDGE_LABEL_FONT,
  EDGE_LABEL_PADDING,
  SEQUENCE_MARKER_SIZE,
  layoutFlowchart,
  layoutSequence,
  nodeLineLimit,
  type FlowLayout,
  type SequenceLayout,
  type LaidOutEdge,
  type LaidOutNode,
} from "../../shared/diagram/layout";
import { parseSequence, type ArrowHead } from "../../shared/diagram/sequence";
import { fitBothScale, fitRowZoom, zoomIn, zoomOut, type Size } from "../../shared/diagram/zoom";
import { arrowheadStyle } from "../../shared/diagram/arrowhead";
import { detailFor, parseDetails, type DiagramDetail } from "../../shared/logic/explain-logic";
import { wheelFactor, zoomAt, type LightboxView } from "../../shared/logic/lightbox";
import { isNode, text, type Props } from "../../shared/logic/values";
import { MarkdownText } from "../markdown";
import { RenderNode } from "../node-renderer";
import { useUiRuntime } from "../runtime";

const ARROW = 4;
const MIN_MEASURABLE = 120;

type ParsedDiagram =
  | { kind: "flow"; layout: FlowLayout; skipped: Flowchart["skipped"] }
  | { kind: "sequence"; layout: SequenceLayout }
  | { kind: "unsupported" };

type DrawableDiagram = Exclude<ParsedDiagram, { kind: "unsupported" }>;

function parseDiagram(source: string): ParsedDiagram {
  const flow = parseFlowchart(source);
  if (flow && flow.nodes.length > 0) {
    return { kind: "flow", layout: layoutFlowchart(flow), skipped: flow.skipped };
  }
  const sequence = parseSequence(source);
  if (sequence && sequence.participants.length > 0) {
    return { kind: "sequence", layout: layoutSequence(sequence) };
  }
  return { kind: "unsupported" };
}

export function Diagram({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const source = text(props.mermaid);
  const details = useMemo(() => parseDetails(props.details) ?? [], [props.details]);
  const parsed = useMemo(() => parseDiagram(source), [source]);
  const [selectedDetail, setSelectedDetail] = useState<DiagramDetail | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [popped, setPopped] = useState(false);
  const [available, setAvailable] = useState(0);
  const [sequenceHeight, setSequenceHeight] = useState<number>();
  const [zoom, setZoom] = useState(1);

  if (parsed.kind === "unsupported") {
    return (
      <View
        style={{
          borderRadius: 8,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface2,
          padding: 10,
        }}
      >
        <Text selectable style={{ color: theme.colors.foreground, fontFamily: "monospace", fontSize: 12 }}>
          {source}
        </Text>
      </View>
    );
  }

  const natural = parsed.layout;
  const baseScale = available > MIN_MEASURABLE ? Math.min(1.15, Math.max(0.55, available / natural.width)) : 1;
  const fitZoom = fitRowZoom(baseScale, natural.width, available);
  const scale = baseScale * zoom;
  const height = parsed.kind === "sequence" ? sequenceHeight ?? natural.height : natural.height;
  const box = {
    width: Math.ceil(natural.width * scale),
    height: Math.ceil(height * scale),
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w >= MIN_MEASURABLE && w !== available) setAvailable(w);
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setZoom(zoomOut)}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>−</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setZoom(fitZoom)}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
            {Math.round(zoom * 100)}%
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setZoom(zoomIn)}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>+</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowCode((s) => !s)}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
            {showCode ? "Diagram" : "Mermaid"}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Expand diagram"
          onPress={() => setPopped(true)}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Icon name="Maximize2" size={12} color={theme.colors.foregroundMuted} />
        </Pressable>
      </View>

      <View onLayout={onLayout} style={{ alignSelf: "stretch", height: 0 }} />

      {showCode ? (
        <View
          style={{
            borderRadius: 8,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface2,
            padding: 10,
          }}
        >
          <Text selectable style={{ color: theme.colors.foreground, fontFamily: "monospace", fontSize: 12 }}>
            {source}
          </Text>
        </View>
      ) : (
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={!compact} style={{ width: "100%", minWidth: 0 }}>
          <View style={box}>
            <View
              onLayout={parsed.kind === "sequence" ? (event) => setSequenceHeight(event.nativeEvent.layout.height) : undefined}
              style={{
                width: natural.width,
                flexShrink: 0,
                transform: [{ scale }],
                transformOrigin: "top left",
              }}
            >
              <Drawing
                parsed={parsed}
                theme={theme}
                details={details}
                selectedKey={selectedDetail?.key ?? null}
                onSelectDetail={(detail) =>
                  setSelectedDetail((prev) => (prev?.key === detail.key ? null : detail))
                }
              />
            </View>
          </View>
        </ScrollView>
      )}

      {selectedDetail !== null ? (
        <View
          style={{
            borderRadius: 8,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface2,
            padding: 10,
            gap: 6,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: theme.colors.accent, fontSize: 12, fontWeight: "600" }}>
              {selectedDetail.key}
            </Text>
            <Pressable onPress={() => setSelectedDetail(null)}>
              <Icon name="X" size={13} color={theme.colors.foregroundMuted} />
            </Pressable>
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

      {popped ? (
        <DiagramLightbox
          parsed={parsed}
          natural={{ width: natural.width, height }}
          theme={theme}
          compact={compact}
          details={details}
          selectedDetail={selectedDetail}
          onSelectDetail={(detail) =>
            setSelectedDetail((prev) => (prev?.key === detail.key ? null : detail))
          }
          onClearDetail={() => setSelectedDetail(null)}
          onClose={() => setPopped(false)}
        />
      ) : null}
    </View>
  );
}

type PointerLike = { clientX: number; clientY: number; button: number };
type WheelLike = {
  clientX: number;
  clientY: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  preventDefault(): void;
};
type KeyLike = { key: string };
type StageNode = {
  addEventListener(type: string, listener: (event: never) => void, options?: { passive: boolean }): void;
  removeEventListener(type: string, listener: (event: never) => void): void;
  getBoundingClientRect(): { left: number; top: number; width: number; height: number };
};
type WebWindowLike = {
  addEventListener(type: "keydown", listener: (event: KeyLike) => void): void;
  removeEventListener(type: "keydown", listener: (event: KeyLike) => void): void;
};

const LIGHTBOX_PAD = 28;

function DiagramLightbox({
  parsed,
  natural,
  theme,
  compact,
  details,
  selectedDetail,
  onSelectDetail,
  onClearDetail,
  onClose,
}: {
  parsed: DrawableDiagram;
  natural: Size;
  theme: PluginTheme;
  compact: boolean;
  details: readonly DiagramDetail[];
  selectedDetail: DiagramDetail | null;
  onSelectDetail(detail: DiagramDetail): void;
  onClearDetail(): void;
  onClose(): void;
}) {
  const web = Platform.OS === "web";
  const viewport = useWindowDimensions();
  const [stage, setStage] = useState<Size | null>(null);
  const [view, setView] = useState<LightboxView | null>(null);
  const stageRef = useRef<View>(null);
  const moved = useRef(false);

  const cardWidth = Math.round(viewport.width * (compact ? 0.96 : 0.92));
  const cardHeight = Math.round(viewport.height * (compact ? 0.92 : 0.88));
  const { width: stageWidth, height: stageHeight } = stage ?? { width: cardWidth, height: cardHeight };

  // Canvas text has fixed metrics. Keep 100% at the system font scale, then
  // fit both axes again when the window or the node detail panel changes size.
  const size = { width: natural.width * viewport.fontScale, height: natural.height * viewport.fontScale };
  const fit = Math.min(1, fitBothScale(size, { width: stageWidth, height: stageHeight }, LIGHTBOX_PAD));
  const current = view ?? { zoom: fit, x: 0, y: 0 };
  const scale = current.zoom * viewport.fontScale;
  const shown = { width: natural.width * scale, height: natural.height * scale };
  const canPan = web && current.zoom > fit;

  const latest = useRef({ current, fit, canPan, onClose });
  useLayoutEffect(() => {
    latest.current = { current, fit, canPan, onClose };
  });

  useEffect(() => {
    if (!web) return;
    const win = (globalThis as { window?: WebWindowLike }).window;
    if (!win?.addEventListener) return;
    const onKeyDown = (e: KeyLike) => {
      if (e.key === "Escape") latest.current.onClose();
    };
    win.addEventListener("keydown", onKeyDown);
    return () => win.removeEventListener("keydown", onKeyDown);
  }, [web]);

  useEffect(() => {
    const node = stageRef.current as unknown as StageNode | null;
    if (!web || node === null) return;
    const fromCentre = (e: { clientX: number; clientY: number }) => {
      const r = node.getBoundingClientRect();
      return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
    };
    let drag: { px: number; py: number; x: number; y: number } | null = null;
    const onWheel = (e: WheelLike) => {
      e.preventDefault();
      const { current: now, fit: f } = latest.current;
      setView(zoomAt(now, wheelFactor(e.deltaY, e.ctrlKey, e.deltaMode), fromCentre(e), f));
    };
    const onDown = (e: PointerLike) => {
      if (e.button !== 0) return;
      moved.current = false;
      const { x, y } = latest.current.current;
      drag = { px: e.clientX, py: e.clientY, x, y };
    };
    const onMove = (e: PointerLike) => {
      if (drag === null) return;
      const dx = e.clientX - drag.px;
      const dy = e.clientY - drag.py;
      if (!moved.current && Math.hypot(dx, dy) < 4) return;
      moved.current = true;
      const { current: now, canPan: pannable } = latest.current;
      if (pannable) setView({ zoom: now.zoom, x: drag.x + dx, y: drag.y + dy });
    };
    const onUp = () => {
      drag = null;
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("pointerdown", onDown);
    node.addEventListener("pointermove", onMove);
    node.addEventListener("pointerup", onUp);
    node.addEventListener("pointerleave", onUp);
    return () => {
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("pointerdown", onDown);
      node.removeEventListener("pointermove", onMove);
      node.removeEventListener("pointerup", onUp);
      node.removeEventListener("pointerleave", onUp);
    };
  }, [web]);

  const stepZoom = (factor: number) => setView(zoomAt(current, factor, { x: 0, y: 0 }, fit));
  const toggleFit = () => setView(view === null && fit < 1 ? { zoom: 1, x: 0, y: 0 } : null);

  const handleSelectDetail = (detail: DiagramDetail) => {
    if (moved.current) return;
    onSelectDetail(detail);
  };

  const btnStyle = {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: theme.colors.surface2,
  };

  const hint = web
    ? `Scroll to zoom${canPan ? " · drag to pan" : ""} · Esc to close`
    : view !== null ? "Tap Fit to see full diagram" : fit < 1 ? "Tap the percentage for actual size" : "";

  const drawing = (
    <View style={{ width: natural.width, height: natural.height, transform: [{ scale }], transformOrigin: "top left" }}>
      <Drawing
        parsed={parsed}
        theme={theme}
        details={details}
        selectedKey={selectedDetail?.key ?? null}
        onSelectDetail={handleSelectDetail}
      />
    </View>
  );

  return (
    <RNModal transparent animationType="fade" visible onRequestClose={onClose} statusBarTranslucent>
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.55)",
          justifyContent: "center",
          alignItems: "center",
          padding: compact ? 8 : 20,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close diagram"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={{
            width: cardWidth,
            height: cardHeight,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface0,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: theme.colors.border,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
              <Icon name="Workflow" size={16} color={theme.colors.foregroundMuted} />
              <Text numberOfLines={1} style={{ flexShrink: 1, color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
                Diagram
              </Text>
              {cardWidth > 500 ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
                  {natural.width} × {natural.height}
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" onPress={() => stepZoom(0.8)} style={btnStyle}>
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>−</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Toggle fit or 100%" onPress={toggleFit} style={btnStyle}>
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                  {Math.round(current.zoom * 100)}%
                </Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" onPress={() => stepZoom(1.25)} style={btnStyle}>
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>+</Text>
              </Pressable>
              {view !== null ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Fit to window"
                  onPress={() => setView(null)}
                  style={btnStyle}
                >
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>Fit</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                hitSlop={10}
                onPress={onClose}
                style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 }}
              >
                <Icon name="X" size={16} color={theme.colors.foregroundMuted} />
              </Pressable>
            </View>
          </View>

          {web ? (
            <View
              ref={stageRef}
              onLayout={(e) => setStage({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
              style={{
                flex: 1,
                overflow: "hidden",
                backgroundColor: theme.colors.surface1,
                cursor: canPan ? "grab" : "default",
              } as never}
            >
              <View
                style={{
                  position: "absolute",
                  left: (stageWidth - shown.width) / 2 + current.x,
                  top: (stageHeight - shown.height) / 2 + current.y,
                  width: shown.width,
                  height: shown.height,
                }}
              >
                {drawing}
              </View>
            </View>
          ) : (
            <ScrollView
              style={{ flex: 1, backgroundColor: theme.colors.surface1 }}
              contentContainerStyle={{
                minWidth: stageWidth,
                minHeight: stageHeight,
                padding: LIGHTBOX_PAD,
                alignItems: "center",
                justifyContent: "center",
              }}
              onLayout={(e) => setStage({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
              horizontal
            >
              <ScrollView
                contentContainerStyle={{
                  minHeight: stageHeight - LIGHTBOX_PAD * 2,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <View style={shown}>{drawing}</View>
              </ScrollView>
            </ScrollView>
          )}

          {selectedDetail !== null ? (
            <View
              style={{
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
                backgroundColor: theme.colors.surface2,
                paddingHorizontal: 16,
                paddingVertical: 10,
                maxHeight: Math.round(cardHeight * 0.3),
                gap: 6,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ color: theme.colors.accent, fontSize: 12, fontWeight: "600" }}>
                  {selectedDetail.key}
                </Text>
                <Pressable onPress={onClearDetail} hitSlop={8}>
                  <Icon name="X" size={13} color={theme.colors.foregroundMuted} />
                </Pressable>
              </View>
              <ScrollView>
                {selectedDetail.parts.map((part, idx) =>
                  typeof part === "string" ? (
                    <MarkdownText key={idx} text={part} theme={theme} compact={compact} />
                  ) : isNode(part) ? (
                    <RenderNode key={idx} node={part} />
                  ) : null,
                )}
              </ScrollView>
            </View>
          ) : null}

          {hint ? (
            <View
              style={{
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
                paddingVertical: 6,
                paddingHorizontal: 12,
                backgroundColor: theme.colors.surface0,
              }}
            >
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5, textAlign: "center" }}>
                {hint}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </RNModal>
  );
}

function Drawing({
  parsed,
  theme,
  details,
  selectedKey,
  onSelectDetail,
}: {
  parsed: DrawableDiagram;
  theme: PluginTheme;
  details: readonly DiagramDetail[];
  selectedKey: string | null;
  onSelectDetail(detail: DiagramDetail): void;
}) {
  if (parsed.kind === "flow") {
    return (
      <View style={{ width: parsed.layout.width, height: parsed.layout.height, paddingBottom: 4 }}>
        {parsed.layout.edges.map((edge, index) => (
          <EdgeView key={`line-${index}`} edge={edge} theme={theme} part="line" />
        ))}
        {parsed.layout.edges.map((edge, index) => (
          <EdgeView key={`marker-${index}`} edge={edge} theme={theme} part="marker" />
        ))}
        {parsed.layout.nodes.map((node) => {
          const detail = detailFor(details, node.id, node.label);
          return (
            <NodeView
              key={node.id}
              node={node}
              theme={theme}
              hasDetail={detail !== null}
              selected={detail !== null && selectedKey === detail.key}
              onPress={() => {
                if (detail) onSelectDetail(detail);
              }}
            />
          );
        })}
        {parsed.layout.edges.map((edge, index) => (
          <EdgeView key={`label-${index}`} edge={edge} theme={theme} part="label" />
        ))}
      </View>
    );
  }
  return <SequenceView layout={parsed.layout} theme={theme} />;
}

function radiusFor(shape: NodeShape, node: LaidOutNode): number {
  if (shape === "circle") return node.width / 2;
  if (shape === "stadium") return node.height / 2;
  if (shape === "round") return 12;
  return 6;
}

/*
 * Text on the canvas opts out of the system font size: boxes and gaps are laid
 * out in fixed pixels from a 12px estimate, so scaled-up text wraps past its
 * box and gets cut off. The row has its own zoom for reading it larger, and the
 * pop-out scales the whole drawing by the system font size.
 */
function NodeView({
  node,
  theme,
  hasDetail,
  selected,
  onPress,
}: {
  node: LaidOutNode;
  theme: PluginTheme;
  hasDetail: boolean;
  selected: boolean;
  onPress(): void;
}) {
  const borderColor = selected
    ? theme.colors.accent
    : hasDetail
      ? theme.colors.accent
      : theme.colors.border;

  const content = (
    <View
      style={{
        position: "absolute",
        left: node.x,
        top: node.y,
        width: node.width,
        height: node.height,
        borderRadius: radiusFor(node.shape, node),
        borderWidth: selected || hasDetail ? 1.5 : 1,
        borderColor,
        backgroundColor: theme.colors.surface2,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 8,
      }}
    >
      <Text
        allowFontScaling={false}
        numberOfLines={nodeLineLimit(node.label)}
        style={{
          color: theme.colors.foreground,
          fontSize: 12,
          fontWeight: hasDetail ? "600" : "400",
          textAlign: "center",
        }}
      >
        {node.label}
      </Text>
    </View>
  );

  return hasDetail ? (
    <Pressable accessibilityRole="button" onPress={onPress}>
      {content}
    </Pressable>
  ) : (
    content
  );
}

// Drawn in three passes (lines, markers, labels) so no edge covers another edge's label.
function EdgeView({ edge, theme, part }: { edge: LaidOutEdge; theme: PluginTheme; part: "line" | "marker" | "label" }) {
  const color = theme.colors.foregroundMuted;
  return (
    <>
      {part === "line" && edge.segments.map((seg, i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            left: seg.x,
            top: seg.y,
            width: seg.width,
            height: seg.height,
            backgroundColor: color,
          }}
        />
      ))}
      {part === "marker" && edge.arrowAt ? (
        <View
          style={{
            position: "absolute",
            ...arrowheadStyle(edge.arrowAt, color, ARROW),
          }}
        />
      ) : null}
      {part === "label" && edge.label && edge.labelAt ? (
        <View
          style={{
            position: "absolute",
            left: edge.labelAt.x - edge.labelAt.width / 2,
            top: edge.labelAt.y - edge.labelAt.height / 2,
            width: edge.labelAt.width,
            height: edge.labelAt.height,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={{
              color: theme.colors.foregroundMuted,
              backgroundColor: theme.colors.surface1,
              fontSize: EDGE_LABEL_FONT,
              paddingHorizontal: EDGE_LABEL_PADDING,
            }}
          >
            {edge.label}
          </Text>
        </View>
      ) : null}
    </>
  );
}

function SequenceView({ layout, theme }: { layout: SequenceLayout; theme: PluginTheme }) {
  const { columns, width, gap, rows } = layout;
  const { accent, border, surface2, foreground, foregroundMuted } = theme.colors;

  return (
    <View style={{ width, paddingBottom: 12 }}>
      <View style={{ flexDirection: "row", gap, paddingVertical: 4 }}>
        {columns.map((col) => (
          <View
            key={col.id}
            style={{
              width: col.width,
              minHeight: 32,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: border,
              backgroundColor: surface2,
              justifyContent: "center",
              padding: 6,
            }}
          >
            <Text
              allowFontScaling={false}
              style={{ color: foreground, fontSize: 12, fontWeight: "600", textAlign: "center" }}
            >
              {col.label}
            </Text>
          </View>
        ))}
      </View>
      <View>
        {columns.map((col) => (
          <View
            key={col.id}
            style={{
              position: "absolute",
              left: col.centerX - 0.75,
              top: 0,
              bottom: 0,
              width: 1.5,
              backgroundColor: border,
            }}
          />
        ))}
        {rows.map((row, idx) => (
          <View
            key={idx}
            style={{ marginLeft: row.left, width: row.width, minHeight: 44, paddingVertical: 6, justifyContent: "center" }}
          >
            {row.kind === "note" ? (
              <View style={{ padding: 4, borderRadius: 4, backgroundColor: surface2 }}>
                <Text
                  allowFontScaling={false}
                  style={{ color: foregroundMuted, fontSize: 11, textAlign: "center" }}
                >
                  {row.text}
                </Text>
              </View>
            ) : (
              <>
                <Text
                  allowFontScaling={false}
                  style={{ color: foreground, fontSize: 11, textAlign: "center", marginBottom: 4 }}
                >
                  {row.text}
                </Text>
                <View style={{ marginLeft: row.lineLeft, width: row.lineWidth }}>
                  <View
                    style={{
                      height: row.self ? 12 : 1.5,
                      borderColor: accent,
                      borderStyle: row.style,
                      borderBottomWidth: 1.5,
                      borderTopWidth: row.self ? 1.5 : 0,
                      borderRightWidth: row.self ? 1.5 : 0,
                    }}
                  />
                  {row.arrow !== "none" && (
                    <View
                      style={{
                        position: "absolute",
                        bottom: -4.25,
                        left: row.markerLeft,
                        width: SEQUENCE_MARKER_SIZE,
                        height: 10,
                        transform: [{ scaleX: row.pointsRight ? 1 : -1 }],
                      }}
                    >
                      <SequenceMarker arrow={row.arrow} color={accent} />
                    </View>
                  )}
                </View>
              </>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

function SequenceMarker({ arrow, color }: { arrow: Exclude<ArrowHead, "none">; color: string }) {
  if (arrow === "filled") {
    return (
      <View
        style={{
          width: 0,
          height: 0,
          borderLeftWidth: SEQUENCE_MARKER_SIZE,
          borderTopWidth: 5,
          borderBottomWidth: 5,
          borderColor: "transparent",
          borderLeftColor: color,
        }}
      />
    );
  }
  if (arrow === "async") {
    return (
      <View
        style={{
          width: 8,
          height: 8,
          marginTop: 1,
          borderTopWidth: 2,
          borderRightWidth: 2,
          borderColor: color,
          transform: [{ rotate: "45deg" }],
        }}
      />
    );
  }
  return (
    <>
      {["45deg", "-45deg"].map((rotate) => (
        <View
          key={rotate}
          style={{
            position: "absolute",
            top: 4,
            width: SEQUENCE_MARKER_SIZE,
            height: 2,
            backgroundColor: color,
            transform: [{ rotate }],
          }}
        />
      ))}
    </>
  );
}
