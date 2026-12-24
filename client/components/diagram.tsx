import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { ScrollView } from "../host-scroll";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { LayoutChangeEvent, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../typography";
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
import {
  POP_OUT_KEY_PAN,
  canPanPopOut,
  clampPopOutPan,
  clampZoom,
  drawingHeight,
  fitRowZoom,
  panAfterZoom,
  popOutScale,
  popOutScrollAlign,
  wheelPanDelta,
  zoomIn,
  zoomOut,
  type Point,
} from "../../shared/diagram/zoom";
import { wheelFactor } from "../../shared/logic/lightbox";
import { arrowheadStyle } from "../../shared/diagram/arrowhead";
import { detailFor, parseDetails, type DiagramDetail } from "../../shared/logic/explain-logic";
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
  const { theme, monoFont, compact } = useUiRuntime();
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
        <Text selectable style={{ color: theme.colors.foreground, fontFamily: monoFont, fontSize: 12 }}>
          {source}
        </Text>
      </View>
    );
  }

  const natural = parsed.layout;
  const baseScale = available > MIN_MEASURABLE ? Math.min(1.15, Math.max(0.55, available / natural.width)) : 1;
  const fitZoom = fitRowZoom(baseScale, natural.width, available);
  const scale = baseScale * zoom;
  const height = drawingHeight(natural.height, parsed.kind === "sequence" ? sequenceHeight : undefined);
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
          <Text selectable style={{ color: theme.colors.foreground, fontFamily: monoFont, fontSize: 12 }}>
            {source}
          </Text>
        </View>
      ) : (
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator style={{ width: "100%", minWidth: 0 }}>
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
        <DetailPanel detail={selectedDetail} theme={theme} compact={compact} onClose={() => setSelectedDetail(null)} />
      ) : null}

      {popped ? (
        <PopOut
          parsed={parsed}
          theme={theme}
          details={details}
          height={height}
          selectedDetail={selectedDetail}
          onSelectDetail={(detail) => setSelectedDetail((prev) => (prev?.key === detail.key ? null : detail))}
          onClose={() => setPopped(false)}
          compact={compact}
          onMeasureSequence={parsed.kind === "sequence" ? setSequenceHeight : undefined}
        />
      ) : null}
    </View>
  );
}

function DetailPanel({
  detail,
  theme,
  compact,
  onClose,
}: {
  detail: DiagramDetail;
  theme: PluginTheme;
  compact: boolean;
  onClose(): void;
}) {
  return (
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
        <Text style={{ color: theme.colors.accent, fontSize: 12, fontWeight: "600" }}>{detail.key}</Text>
        <Pressable onPress={onClose}>
          <Icon name="X" size={13} color={theme.colors.foregroundMuted} />
        </Pressable>
      </View>
      {detail.parts.map((part, idx) =>
        typeof part === "string" ? (
          <MarkdownText key={idx} text={part} theme={theme} compact={compact} />
        ) : isNode(part) ? (
          <RenderNode key={idx} node={part} />
        ) : null,
      )}
    </View>
  );
}

const POP_PADDING = 16;

type PointerLike = { pointerId?: number; clientX: number; clientY: number; button: number };
type WheelLike = {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey?: boolean;
  clientX?: number;
  clientY?: number;
  deltaX?: number;
  deltaY: number;
  deltaMode: number;
  preventDefault(): void;
};
type EventTargetLike = { tagName?: string; isContentEditable?: boolean };
type KeyLike = {
  key?: string;
  target?: EventTargetLike | null;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  preventDefault(): void;
};

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isEditableTarget(target?: EventTargetLike | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = typeof target.tagName === "string" ? target.tagName.toUpperCase() : "";
  return EDITABLE_TAGS.has(tag);
}
type DomTarget = {
  addEventListener(type: string, listener: (event: never) => void, options?: { passive: boolean }): void;
  removeEventListener(type: string, listener: (event: never) => void): void;
  getBoundingClientRect(): { left: number; top: number; width: number; height: number };
};

/**
 * A window-sized view, like ImageLightbox: React Native's Modal covers the whole
 * window, where the host's Modal keeps a scrolling dialog at its content size.
 * The drawing is fitted to the measured stage, so a small one grows and a large
 * one shrinks to be seen whole; the zoom is a multiplier over that fit.
 * On web, dragging, scrolling, or arrow keys pan freely without clipping,
 * ctrl/cmd + wheel zooms at the cursor, 0 resets, and Escape closes.
 */
function PopOut({
  parsed,
  theme,
  details,
  height,
  selectedDetail,
  onSelectDetail,
  onClose,
  compact,
  onMeasureSequence,
}: {
  parsed: DrawableDiagram;
  theme: PluginTheme;
  details: readonly DiagramDetail[];
  height: number;
  selectedDetail: DiagramDetail | null;
  onSelectDetail(detail: DiagramDetail): void;
  onClose(): void;
  compact: boolean;
  onMeasureSequence?(height: number): void;
}) {
  const web = Platform.OS === "web";
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const stageRef = useRef<View>(null);
  const movedRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const natural = { width: parsed.layout.width, height };
  const scale = popOutScale(natural, stage, zoom, POP_PADDING);
  const scaledW = Math.ceil(natural.width * scale);
  const scaledH = Math.ceil(natural.height * scale);
  const scaled = { width: scaledW, height: scaledH };
  const canPan = canPanPopOut(stage, scaled, POP_PADDING);
  const shownPan = clampPopOutPan(pan, stage, scaled, POP_PADDING);

  const latestRef = useRef({ zoom, pan: shownPan, stage, natural, scaled, canPan });
  latestRef.current = { zoom, pan: shownPan, stage, natural, scaled, canPan };

  const commitView = (nextZoom: number, nextPan: Point) => {
    const cur = latestRef.current;
    const nextScale = popOutScale(cur.natural, cur.stage, nextZoom, POP_PADDING);
    const nextScaled = {
      width: Math.ceil(cur.natural.width * nextScale),
      height: Math.ceil(cur.natural.height * nextScale),
    };
    const clampedPan = clampPopOutPan(nextPan, cur.stage, nextScaled, POP_PADDING);
    latestRef.current = {
      ...cur,
      zoom: nextZoom,
      pan: clampedPan,
      scaled: nextScaled,
      canPan: canPanPopOut(cur.stage, nextScaled, POP_PADDING),
    };
    setZoom(nextZoom);
    setPan(clampedPan);
  };

  const commitViewRef = useRef(commitView);
  commitViewRef.current = commitView;

  const stepZoom = (nextFn: (current: number) => number) => {
    const cur = latestRef.current;
    const nextZoom = nextFn(cur.zoom);
    commitView(nextZoom, panAfterZoom(cur.pan, cur.zoom, nextZoom));
  };

  const resetView = () => commitView(1, { x: 0, y: 0 });

  // Web only: Escape closes, 0 resets, arrow keys/wheel/drag pan, and
  // ctrl/cmd+wheel (or trackpad pinch) zooms at the cursor.
  useEffect(() => {
    if (!web) return;
    const win = (globalThis as { window?: DomTarget }).window;
    const node = stageRef.current as unknown as DomTarget | null;
    if (!win || !node) return;

    let drag: { id?: number; px: number; py: number; x: number; y: number } | null = null;
    let clearMovedTimer: ReturnType<typeof setTimeout> | null = null;

    const cancelMovedReset = () => {
      if (clearMovedTimer !== null) {
        clearTimeout(clearMovedTimer);
        clearMovedTimer = null;
      }
    };

    const onKey = (e: KeyLike) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "0") {
        commitViewRef.current(1, { x: 0, y: 0 });
        return;
      }
      const cur = latestRef.current;
      if (!cur.canPan) return;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowRight") dx = -POP_OUT_KEY_PAN;
      else if (e.key === "ArrowLeft") dx = POP_OUT_KEY_PAN;
      else if (e.key === "ArrowDown") dy = -POP_OUT_KEY_PAN;
      else if (e.key === "ArrowUp") dy = POP_OUT_KEY_PAN;
      else return;
      e.preventDefault();
      commitViewRef.current(cur.zoom, { x: cur.pan.x + dx, y: cur.pan.y + dy });
    };

    const onWheel = (w: WheelLike) => {
      w.preventDefault();
      const cur = latestRef.current;
      if (w.ctrlKey || w.metaKey) {
        const rect = node.getBoundingClientRect();
        const at = {
          x: (w.clientX ?? rect.left + rect.width / 2) - rect.left - rect.width / 2,
          y: (w.clientY ?? rect.top + rect.height / 2) - rect.top - rect.height / 2,
        };
        const nextZoom = clampZoom(cur.zoom * wheelFactor(w.deltaY, w.ctrlKey, w.deltaMode));
        commitViewRef.current(nextZoom, panAfterZoom(cur.pan, cur.zoom, nextZoom, at));
        return;
      }
      const delta = wheelPanDelta(w.deltaX ?? 0, w.deltaY, w.deltaMode, Boolean(w.shiftKey));
      commitViewRef.current(cur.zoom, { x: cur.pan.x + delta.x, y: cur.pan.y + delta.y });
    };

    const onDown = (e: PointerLike) => {
      if (e.button !== 0 || drag !== null) return;
      cancelMovedReset();
      movedRef.current = false;
      const cur = latestRef.current;
      if (!cur.canPan) return;
      drag = { id: e.pointerId, px: e.clientX, py: e.clientY, x: cur.pan.x, y: cur.pan.y };
    };

    const onMove = (e: PointerLike) => {
      if (drag === null || (drag.id !== undefined && e.pointerId !== drag.id)) return;
      const dx = e.clientX - drag.px;
      const dy = e.clientY - drag.py;
      const cur = latestRef.current;
      const clamped = clampPopOutPan({ x: drag.x + dx, y: drag.y + dy }, cur.stage, cur.scaled, POP_PADDING);
      if (!movedRef.current && Math.hypot(clamped.x - drag.x, clamped.y - drag.y) < 4) return;
      movedRef.current = true;
      setDragging(true);
      commitViewRef.current(cur.zoom, clamped);
    };

    const onUp = (e?: Pick<PointerLike, "pointerId">) => {
      if (drag === null || (drag.id !== undefined && e?.pointerId !== drag.id)) return;
      drag = null;
      setDragging(false);
      if (movedRef.current) {
        cancelMovedReset();
        clearMovedTimer = setTimeout(() => {
          clearMovedTimer = null;
          movedRef.current = false;
        }, 0);
      }
    };

    const noDrag = (e: { preventDefault(): void }) => e.preventDefault();

    win.addEventListener("keydown", onKey);
    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("pointerdown", onDown);
    win.addEventListener("pointermove", onMove);
    win.addEventListener("pointerup", onUp);
    win.addEventListener("pointercancel", onUp);
    node.addEventListener("dragstart", noDrag);
    return () => {
      cancelMovedReset();
      movedRef.current = false;
      win.removeEventListener("keydown", onKey);
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("pointerdown", onDown);
      win.removeEventListener("pointermove", onMove);
      win.removeEventListener("pointerup", onUp);
      win.removeEventListener("pointercancel", onUp);
      node.removeEventListener("dragstart", noDrag);
    };
  }, [web]);

  const handleSelectDetail = (detail: DiagramDetail) => {
    if (movedRef.current) {
      movedRef.current = false;
      return;
    }
    onSelectDetail(detail);
  };

  const drawing = (
    <View style={{ width: scaledW, height: scaledH }}>
      <View
        onLayout={onMeasureSequence ? (e) => onMeasureSequence(e.nativeEvent.layout.height) : undefined}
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
          onSelectDetail={web ? handleSelectDetail : onSelectDetail}
        />
      </View>
    </View>
  );

  const button = {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: theme.colors.surface2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    ...(compact ? { minWidth: 44, minHeight: 44 } : {}),
  };
  const label = { color: theme.colors.foregroundMuted, fontSize: 12 };
  const hint = `${canPan ? "Drag or scroll to pan · " : ""}Ctrl/Cmd+scroll to zoom · Esc to close`;

  return (
    <Modal animationType="fade" visible onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0, paddingTop: 12, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6, paddingHorizontal: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" onPress={() => stepZoom(zoomOut)} style={button}>
            <Text style={label}>−</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Fit to window" onPress={resetView} style={button}>
            <Text style={label}>{Math.round(zoom * 100)}%</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" onPress={() => stepZoom(zoomIn)} style={button}>
            <Text style={label}>+</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={button}>
            <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
          </Pressable>
        </View>
        <View
          ref={stageRef}
          style={[
            { flex: 1, minHeight: 0, overflow: "hidden" },
            web
              ? ({
                  position: "relative",
                  cursor: canPan ? (dragging ? "grabbing" : "grab") : "default",
                  userSelect: "none",
                  touchAction: "none",
                } as never)
              : null,
          ]}
          onLayout={(e) => setStage({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
        >
          {web ? (
            stage.width > 0 && stage.height > 0 ? (
              <View
                style={{
                  position: "absolute",
                  left: Math.round((stage.width - scaledW) / 2 + shownPan.x),
                  top: Math.round((stage.height - scaledH) / 2 + shownPan.y),
                }}
              >
                {drawing}
              </View>
            ) : null
          ) : (
            <ScrollView
              nestedScrollEnabled
              style={{ flex: 1 }}
              contentContainerStyle={{
                flexGrow: 1,
                justifyContent: popOutScrollAlign(scaledH, stage.height, POP_PADDING),
                paddingVertical: POP_PADDING,
              }}
            >
              <ScrollView
                horizontal
                nestedScrollEnabled
                style={{ width: "100%" }}
                contentContainerStyle={{
                  flexGrow: 1,
                  justifyContent: popOutScrollAlign(scaledW, stage.width, POP_PADDING),
                  paddingHorizontal: POP_PADDING,
                }}
              >
                {drawing}
              </ScrollView>
            </ScrollView>
          )}
        </View>
        {web ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5, textAlign: "center", paddingBottom: 8 }}>
            {hint}
          </Text>
        ) : null}
        {selectedDetail !== null ? (
          <View style={{ padding: 12, paddingTop: 0, maxHeight: "40%" }}>
            <ScrollView nestedScrollEnabled>
              <DetailPanel detail={selectedDetail} theme={theme} compact={compact} onClose={() => onSelectDetail(selectedDetail)} />
            </ScrollView>
          </View>
        ) : null}
      </View>
    </Modal>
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
