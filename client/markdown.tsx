import { Markdown } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { openExternalUrl } from "@getpaseo/plugin/client";
import React, { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { parseInline, parseMarkdown, type Block, type Inline } from "../shared/diagram/markdown";
import { CodeWell, HighlightedCodeText, MONO_FONT, withAlpha } from "./components/design";

export function MarkdownText({
  text,
  theme,
  compact = false,
  color,
}: {
  text: string;
  theme: PluginTheme;
  compact?: boolean;
  color?: string;
}) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <View style={{ gap: compact ? 6 : 8 }}>
      {blocks.map((block, index) => (
        <BlockView key={index} block={block} theme={theme} color={color} />
      ))}
    </View>
  );
}

/** One line of inline Markdown (links, emphasis, code), nested inside a caller's styled Text. */
export function InlineMarkdown({ text, theme }: { text: string; theme: PluginTheme }) {
  const content = useMemo(() => parseInline(text), [text]);
  return <Spans content={content} theme={theme} />;
}

function BlockView({
  block,
  theme,
  color,
}: {
  block: Block;
  theme: PluginTheme;
  color?: string;
}) {
  const body = {
    color: color ?? theme.colors.foreground,
    fontSize: 13.5,
    lineHeight: 20.5,
  };

  if (block.kind === "rule") {
    return (
      <View
        style={{
          height: StyleSheet.hairlineWidth,
          backgroundColor: theme.colors.border,
          marginVertical: 4,
        }}
      />
    );
  }

  if (block.kind === "code") {
    if (block.language.toLowerCase() === "mermaid") {
      const normalized = block.text.replace(/\r\n?/g, "\n").trim();
      const runs = normalized.match(/`+/g);
      const fence = "`".repeat(Math.max(3, runs ? Math.max(...runs.map((r) => r.length)) + 1 : 0));
      return (
        <View style={{ width: "100%" }}>
          <Markdown>{`${fence}mermaid\n${normalized}\n${fence}`}</Markdown>
        </View>
      );
    }
    return (
      <CodeWell title={block.language || "code"} copyValue={block.text} theme={theme}>
        <ScrollView horizontal>
          <View style={{ padding: 11 }}>
            <HighlightedCodeText code={block.text} theme={theme} />
          </View>
        </ScrollView>
      </CodeWell>
    );
  }

  if (block.kind === "heading") {
    return (
      <Text
        selectable
        style={{
          ...body,
          fontSize: Math.max(14, 19 - block.level),
          fontWeight: "600",
          letterSpacing: -0.15,
        }}
      >
        <Spans content={block.content} theme={theme} />
      </Text>
    );
  }

  if (block.kind === "quote") {
    return (
      <View
        style={{
          borderLeftWidth: 2.5,
          borderLeftColor: withAlpha(theme.colors.foregroundMuted, 0.45),
          paddingLeft: 12,
          paddingVertical: 2,
        }}
      >
        <Text selectable style={{ ...body, color: theme.colors.foregroundMuted }}>
          <Spans content={block.content} theme={theme} />
        </Text>
      </View>
    );
  }

  if (block.kind === "bullet" || block.kind === "ordered") {
    return (
      <View style={{ gap: 5 }}>
        {block.items.map((item, index) => (
          <View key={index} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={{ ...body, color: theme.colors.foregroundMuted }}>
              {block.kind === "bullet" ? "•" : `${block.start + index}.`}
            </Text>
            <Text selectable style={{ ...body, flex: 1 }}>
              <Spans content={item} theme={theme} />
            </Text>
          </View>
        ))}
      </View>
    );
  }

  return (
    <Text selectable style={body}>
      <Spans content={block.content} theme={theme} />
    </Text>
  );
}

function Spans({ content, theme }: { content: Inline[]; theme: PluginTheme }) {
  return (
    <>
      {content.map((span, index) => {
        if (span.kind === "bold") {
          return (
            <Text key={index} style={{ fontWeight: "700" }}>
              {span.text}
            </Text>
          );
        }
        if (span.kind === "italic") {
          return (
            <Text key={index} style={{ fontStyle: "italic" }}>
              {span.text}
            </Text>
          );
        }
        if (span.kind === "code") {
          return (
            <Text
              key={index}
              style={{
                fontFamily: MONO_FONT,
                fontSize: 12,
                color: theme.colors.foreground,
                backgroundColor: withAlpha(theme.colors.foreground, 0.09),
              }}
            >
              {`\u2009${span.text}\u2009`}
            </Text>
          );
        }
        if (span.kind === "link") {
          return (
            <Text
              key={index}
              accessibilityRole="link"
              onPress={() => void openExternalUrl(span.url)}
              style={{ color: theme.colors.accent, textDecorationLine: "underline" }}
            >
              {span.text}
            </Text>
          );
        }
        return <Text key={index}>{span.text}</Text>;
      })}
    </>
  );
}
