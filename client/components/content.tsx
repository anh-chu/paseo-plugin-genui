import { Icon as PaseoIcon, Modal, copyText, useToast } from "@getpaseo/plugin/client/react-native";
import { ImageLightbox } from "./image-lightbox";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import React, { useContext, useEffect, useState } from "react";
import { Image as RNImage, Platform, Pressable, StyleSheet, Text as RNText, View } from "react-native";
import { keyValuePairs } from "../../shared/logic/content-model";
import { parseListRows } from "../../shared/logic/explain-logic";
import { resolveIconName } from "../../shared/logic/icons";
import { entityKind, imageRef, inlineFacts, sourceLinks } from "../../shared/logic/references-model";
import { finiteNumber, isNode, list, optionalText, text, tone, type Props } from "../../shared/logic/values";
import { InlineMarkdown, MarkdownText } from "../markdown";
import { ErrorLine, RenderNode } from "../node-renderer";
import { InTableContext, propsKey, toneColor, toneMutedColor, useUiRuntime, type ImageUrl } from "../runtime";
import {
  ActionButton,
  InlineNotice,
  InteractiveRow,
  ListFrame,
  MONO_FONT,
  RADIUS,
  StatusPill,
  controlBorder,
  hoverFill,
  isHovered,
  pressFill,
  withAlpha,
} from "./design";
import { useItemFeedback } from "./feedback";

export function Text({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const content = text(props.text);
  const t = tone(props.tone);
  const color = t === "neutral" ? theme.colors.foreground : toneColor(theme, t);
  return <MarkdownText text={content} theme={theme} compact={compact} color={color} />;
}

export function Callout({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const body = text(props.text);
  const title = optionalText(props.title);
  const t = tone(props.tone);

  return (
    <InlineNotice
      tone={t}
      icon={t === "neutral" ? "Info" : CALLOUT_ICONS[t]}
      title={title}
    >
      <MarkdownText text={body} theme={theme} compact={compact} />
    </InlineNotice>
  );
}

const CALLOUT_ICONS = { good: "CircleCheck", warn: "AlertTriangle", bad: "CircleX", info: "Info" } as const;

export function Draft({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const toast = useToast();
  const [source, setSource] = useState(false);
  const body = text(props.markdown);
  const title = optionalText(props.title);

  return (
    <View
      style={{
        borderRadius: RADIUS.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        backgroundColor: source ? theme.colors.surface0 : withAlpha(theme.colors.foreground, 0.025),
        overflow: "hidden",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 11,
          paddingVertical: 6,
          backgroundColor: withAlpha(theme.colors.surface2, 0.7),
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.border,
        }}
      >
        <PaseoIcon name="FileText" size={12.5} color={theme.colors.foregroundMuted} />
        <RNText
          numberOfLines={1}
          style={{ flex: 1, color: theme.colors.foregroundMuted, fontSize: 11.5, fontWeight: "500" }}
        >
          {title ?? "Draft"}
        </RNText>
        <ActionButton
          variant="ghost"
          size="xs"
          icon="Code"
          label={source ? "Preview" : "Source"}
          onPress={() => setSource((value) => !value)}
        />
        <ActionButton
          variant="ghost"
          size="xs"
          icon="Copy"
          label="Copy"
          onPress={() => {
            void copyText(body).then(
              () => toast.show("Copied", { variant: "success" }),
              () => toast.error("Could not copy"),
            );
          }}
        />
      </View>
      <View style={{ padding: 12 }}>
        {source ? (
          <RNText
            selectable
            style={{
              color: theme.colors.foreground,
              fontFamily: MONO_FONT,
              fontSize: 12,
              lineHeight: 18.5,
            }}
          >
            {body}
          </RNText>
        ) : (
          <MarkdownText text={body} theme={theme} compact={compact} />
        )}
      </View>
    </View>
  );
}

export function Metric({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const label = text(props.label);
  const value = text(props.value);
  const note = optionalText(props.note);
  const t = tone(props.tone);

  return (
    <View
      style={{
        borderRadius: RADIUS.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: withAlpha(theme.colors.border, 0.8),
        backgroundColor: withAlpha(theme.colors.foreground, 0.03),
        paddingHorizontal: 13,
        paddingVertical: 11,
        gap: 3,
      }}
    >
      <RNText
        style={{
          color: theme.colors.foregroundMuted,
          fontSize: 11,
          fontWeight: "600",
          letterSpacing: 0.35,
          textTransform: "uppercase",
        }}
      >
        {label}
      </RNText>
      <RNText
        selectable
        style={{
          color: toneColor(theme, t),
          fontSize: 22,
          fontWeight: "700",
          letterSpacing: -0.3,
          fontVariant: ["tabular-nums"],
        }}
      >
        {value}
      </RNText>
      {note ? (
        <RNText style={{ color: toneMutedColor(theme, t), fontSize: 11.5 }}>{note}</RNText>
      ) : null}
    </View>
  );
}

export function Badge({ props }: { props: Props }) {
  const inTable = useContext(InTableContext);
  const label = text(props.text);
  const t = tone(props.tone);
  return <StatusPill label={label} tone={t} compact={inTable} />;
}

export function Icon({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const rawName = text(props.name);
  const resolved = resolveIconName(rawName) ?? rawName;
  const t = tone(props.tone);
  return <PaseoIcon name={resolved} size={16} color={toneColor(theme, t)} />;
}

export function KeyValue({ props }: { props: Props }) {
  const { theme, compact } = useUiRuntime();
  const pairs = keyValuePairs(props.pairs);
  if (pairs === null) return <ErrorLine message="KeyValue expects an object or [[key, value]] list" />;

  return (
    <ListFrame>
      {pairs.map(([k, v], idx) => {
        const valStr = isNode(v) ? "" : text(v);
        const stackRow =
          compact &&
          (valStr.length > 28 ||
            k.length + valStr.length > 38 ||
            (isNode(v) && v.type !== "Badge" && v.type !== "Icon"));
        return (
          <View
            key={`${k}:${idx}`}
            style={{
              flexDirection: stackRow ? "column" : "row",
              justifyContent: "space-between",
              alignItems: stackRow ? "flex-start" : "center",
              gap: stackRow ? 3 : 14,
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
            }}
          >
            <RNText style={{ color: theme.colors.foregroundMuted, fontSize: 12, flexShrink: 0 }}>
              {k}
            </RNText>
            {isNode(v) ? (
              <RenderNode node={v} />
            ) : (
              <RNText
                selectable
                style={{
                  color: theme.colors.foreground,
                  fontSize: 12.5,
                  fontWeight: "500",
                  flex: stackRow ? undefined : 1,
                  textAlign: stackRow ? "left" : "right",
                }}
              >
                {valStr}
              </RNText>
            )}
          </View>
        );
      })}
    </ListFrame>
  );
}

export function LoadedImageView({
  src,
  alt,
  height = 200,
  zoomable = true,
}: {
  src: string;
  alt?: string | null;
  height?: number;
  /** Tapping opens the image full size; off where the image sits inside another tap target. */
  zoomable?: boolean;
}) {
  const { theme, loadImage } = useUiRuntime();
  const [state, setState] = useState<ImageUrl | null>(null);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (!loadImage || !src) return;
    let live = true;
    void loadImage(src).then((res) => {
      if (live) setState(res);
    });
    return () => {
      live = false;
    };
  }, [loadImage, src]);

  if (!src) return <ErrorLine message="Image src is empty" />;
  if (state === null) {
    return (
      <View
        style={{
          height,
          borderRadius: RADIUS.lg,
          backgroundColor: theme.colors.surface0,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.border,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <RNText style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>Loading image…</RNText>
      </View>
    );
  }
  if (!state.ok) {
    return (
      <InlineNotice tone="neutral" icon="AlertTriangle">
        <RNText style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
          {state.error} ({src})
        </RNText>
      </InlineNotice>
    );
  }

  const picture = (frameHeight: number) => (
    <RNImage
      source={{ uri: state.url }}
      accessibilityLabel={alt ?? src}
      resizeMode="contain"
      style={{
        width: "100%",
        height: frameHeight,
        borderRadius: RADIUS.lg,
        backgroundColor: theme.colors.surface0,
      }}
    />
  );

  return (
    <View style={{ gap: 5 }}>
      {zoomable ? (
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel={`View ${alt ?? src} full size`}
          onPress={() => setZoomed(true)}
          style={(s) => ({ opacity: s.pressed ? 0.9 : 1 })}
        >
          {picture(height)}
        </Pressable>
      ) : (
        picture(height)
      )}
      {alt ? (
        <RNText style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>{alt}</RNText>
      ) : null}
      {zoomed ? <ImageLightbox uri={state.url} title={alt ?? src} onClose={() => setZoomed(false)} /> : null}
    </View>
  );
}

export function Image({ props }: { props: Props }) {
  const src = text(props.src);
  const alt = optionalText(props.alt);
  return <LoadedImageView src={src} alt={alt} height={220} />;
}

export function File({ props }: { props: Props }) {
  const { theme, openFile } = useUiRuntime();
  const filePath = text(props.path);
  const line = finiteNumber(props.line);
  const label = line !== null ? `${filePath}:${Math.round(line)}` : filePath;

  const onWeb = Platform.OS === "web";
  const chip = (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        if (!onWeb && openFile) void openFile(filePath, line ?? undefined);
      }}
      style={(state) => ({
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 9,
        paddingVertical: 5,
        borderRadius: RADIUS.md,
        backgroundColor: state.pressed
          ? pressFill(theme)
          : isHovered(state)
            ? hoverFill(theme)
            : theme.colors.surface0,
        borderWidth: 1,
        borderColor: isHovered(state) ? withAlpha(theme.colors.accent, 0.55) : controlBorder(theme),
      })}
    >
      <PaseoIcon name="FileText" size={13} color={theme.colors.accent} />
      <RNText selectable style={{ color: theme.colors.foreground, fontFamily: MONO_FONT, fontSize: 12 }}>
        {label}
      </RNText>
    </Pressable>
  );
  if (!onWeb) return chip;

  // Paseo renders chat file links as `<a style="display: contents">`. Plugins such as
  // wiki-viewer catch clicks on those and replay the click when they decline, so the
  // anchor's own handler is the fallback that opens a Paseo file tab.
  return React.createElement(
    "a",
    {
      href: label,
      style: { display: "contents" },
      onClick: (event: { preventDefault(): void }) => {
        event.preventDefault();
        if (openFile) void openFile(filePath, line ?? undefined);
      },
    },
    chip,
  );
}

export function Entity({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const [open, setOpen] = useState(false);
  const name = text(props.name);
  const kind = entityKind(props.kind);
  const note = optionalText(props.note);
  const url = optionalText(props.url);
  const imgRef = imageRef(text(props.image));
  const rawPairs = keyValuePairs(props.facts) ?? [];
  const previewFacts = inlineFacts(rawPairs, 4);

  return (
    <View
      style={{
        borderRadius: RADIUS.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        backgroundColor: withAlpha(theme.colors.foreground, 0.025),
        padding: 13,
        gap: 10,
      }}
    >
      {imgRef.kind === "load" ? <LoadedImageView src={imgRef.src} alt={name} height={140} /> : null}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <RNText selectable style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600", flex: 1 }}>
          {name}
        </RNText>
        <StatusPill label={kind} tone="neutral" dot={false} compact />
      </View>
      {note ? (
        <RNText style={{ color: theme.colors.foregroundMuted, fontSize: 12.5, lineHeight: 18 }}>{note}</RNText>
      ) : null}
      {previewFacts.length > 0 ? (
        <View style={{ gap: 6, paddingTop: 2 }}>
          {previewFacts.map((fact, idx) => (
            <View
              key={idx}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                gap: 10,
                paddingTop: idx === 0 ? 0 : 6,
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
              }}
            >
              <RNText style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{fact.label}</RNText>
              <RNText selectable style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "500" }}>
                {fact.value}
              </RNText>
            </View>
          ))}
          {rawPairs.length > 4 ? (
            <View style={{ paddingTop: 2 }}>
              <ActionButton
                variant="outline"
                size="xs"
                label={`View all ${rawPairs.length} facts`}
                onPress={() => setOpen(true)}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      {url && /^https?:\/\//i.test(url) ? (
        <ExternalLink href={url}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <PaseoIcon name="ExternalLink" size={12} color={theme.colors.accent} />
            <RNText numberOfLines={1} style={{ color: theme.colors.accent, fontSize: 12, flex: 1 }}>
              {url}
            </RNText>
          </View>
        </ExternalLink>
      ) : null}
      {open ? (
        <Modal title={name} open={open} onOpenChange={setOpen}>
          <Modal.Content>
            <ListFrame>
              {rawPairs.map(([label, val], idx) => (
                <View
                  key={idx}
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    gap: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                    borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                    borderTopColor: theme.colors.border,
                  }}
                >
                  <RNText style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{label}</RNText>
                  <RNText selectable style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "500" }}>
                    {text(val)}
                  </RNText>
                </View>
              ))}
            </ListFrame>
          </Modal.Content>
        </Modal>
      ) : null}
    </View>
  );
}

export function Sources({ props }: { props: Props }) {
  const { theme } = useUiRuntime();
  const links = sourceLinks(list(props.links));

  return (
    <ListFrame>
      {links.map((item, idx) =>
        item.ok ? (
          <View
            key={`${item.href}:${idx}`}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
              gap: 3,
            }}
          >
            <ExternalLink href={item.href}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <StatusPill label={String(item.number)} tone="info" dot={false} compact />
                <RNText
                  numberOfLines={1}
                  style={{ color: theme.colors.accent, fontSize: 13, fontWeight: "500", flex: 1 }}
                >
                  {item.title}
                </RNText>
                <PaseoIcon name="ExternalLink" size={12} color={theme.colors.foregroundMuted} />
              </View>
            </ExternalLink>
            <RNText style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>{item.domain}</RNText>
            {item.note ? (
              <RNText style={{ color: theme.colors.foreground, fontSize: 12, lineHeight: 17 }}>
                {item.note}
              </RNText>
            ) : null}
          </View>
        ) : (
          <View key={idx} style={{ padding: 8 }}>
            <ErrorLine message={item.error} />
          </View>
        ),
      )}
    </ListFrame>
  );
}

export function List({ props }: { props: Props }) {
  const { theme, run } = useUiRuntime();
  const rows = parseListRows(props.items);
  const feedback = useItemFeedback(`list:${propsKey(props.items)}`, {
    comments: props.comments === true,
    editable: props.editable === true,
  });

  return (
    <ListFrame>
      {rows.map((item, idx) => {
        const iconName = item.icon ? resolveIconName(item.icon) ?? item.icon : null;
        const t = item.tone ?? "neutral";
        const original = { title: item.title, detail: item.detail ?? "" };
        const shown = feedback.fields(idx, original);
        const controls = feedback.controls(idx, `"${item.title}"`, original);
        const clickable = item.actions.length > 0;
        const rowInner = (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              paddingHorizontal: 12,
              paddingVertical: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9, flex: 1 }}>
              {iconName ? (
                <PaseoIcon
                  name={iconName}
                  size={15}
                  color={t === "neutral" ? theme.colors.foregroundMuted : toneColor(theme, t)}
                />
              ) : null}
              <View style={{ flex: 1, gap: 2 }}>
                <RNText style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "500" }}>
                  {shown.title}
                </RNText>
                {shown.detail ? (
                  <RNText style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 }}>
                    <InlineMarkdown text={shown.detail} theme={theme} />
                  </RNText>
                ) : null}
              </View>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {item.value !== null ? (
                isNode(item.value) ? (
                  <RenderNode node={item.value} />
                ) : (
                  <RNText
                    style={{
                      color: t === "neutral" ? theme.colors.foregroundMuted : toneColor(theme, t),
                      fontSize: 12.5,
                      fontWeight: "500",
                    }}
                  >
                    {text(item.value)}
                  </RNText>
                )
              ) : null}
              {clickable ? (
                <PaseoIcon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
              ) : null}
            </View>
          </View>
        );
        return (
          <View
            key={idx}
            style={{
              borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
            }}
          >
            {clickable ? (
              <InteractiveRow onPress={() => void run(item.actions)}>{rowInner}</InteractiveRow>
            ) : (
              rowInner
            )}
            {controls ? <View style={{ paddingHorizontal: 12, paddingBottom: 10 }}>{controls}</View> : null}
          </View>
        );
      })}
    </ListFrame>
  );
}
