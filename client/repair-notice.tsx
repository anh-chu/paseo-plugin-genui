import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import type { GenUiTextData } from "../shared/rpc";
import { useTypography } from "./runtime";
import { Text, TypographyProvider } from "./typography";

export function RepairNotice({ item, theme, layout }: PluginTimelineItemProps<GenUiTextData>) {
  const [open, setOpen] = useState(false);
  const typography = useTypography(theme, layout.platform);
  const color = theme.colors.foregroundMuted;
  return (
    <TypographyProvider value={typography}>
      <View style={{ minWidth: 0 }}>
        <Pressable
          accessibilityRole="button"
          aria-expanded={open}
          onPress={() => setOpen((prev) => !prev)}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingVertical: 8 }}
        >
          <Icon name={open ? "ChevronDown" : "ChevronRight"} size={14} color={color} />
          <Text style={{ color, fontSize: 13, flexShrink: 1 }}>Generative UI requested a fix</Text>
        </Pressable>
        {open ? (
          <Text selectable style={{ color: theme.colors.foreground, fontSize: 13 }}>
            {item.data.text}
          </Text>
        ) : null}
      </View>
    </TypographyProvider>
  );
}
