import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, TextInput, copyText, useToast } from "@getpaseo/plugin/client/react-native";
import React, { useContext, useMemo, useState, type ReactNode } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableStateCallbackType,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { resolveIconName } from "../../shared/logic/icons";
import type { Tone } from "../../shared/logic/values";
import { UiRuntimeContext, toneColor } from "../runtime";

// ---------------------------------------------------------------------------
// Typography & Color Tokens
// ---------------------------------------------------------------------------

export const MONO_FONT =
  Platform.OS === "ios"
    ? "Menlo"
    : Platform.OS === "android"
      ? "monospace"
      : "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

export const RADIUS = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 10,
  xl: 14,
  pill: 999,
} as const;

type HoverableState = PressableStateCallbackType & { readonly hovered?: boolean };

export function isHovered(state: PressableStateCallbackType): boolean {
  return Boolean((state as HoverableState).hovered);
}

/**
 * Adds alpha to hex (`#rgb`, `#rrggbb`, `#rrggbbaa`), `rgb(...)`, `rgba(...)`,
 * `hsl(...)`, or `hsla(...)` color strings. Falls back to the original color
 * if the format is unrecognized.
 */
export function withAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const trimmed = color.trim();

  if (trimmed.startsWith("#")) {
    const hex = trimmed.slice(1);
    let r = 0;
    let g = 0;
    let b = 0;
    if (hex.length === 3 || hex.length === 4) {
      r = parseInt(hex[0]! + hex[0]!, 16);
      g = parseInt(hex[1]! + hex[1]!, 16);
      b = parseInt(hex[2]! + hex[2]!, 16);
    } else if (hex.length === 6 || hex.length === 8) {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    } else {
      return color;
    }
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return color;
    return `rgba(${r}, ${g}, ${b}, ${roundAlpha(clamped)})`;
  }

  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/i.exec(trimmed);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${roundAlpha(clamped)})`;
  }

  const hslMatch = /^hsla?\(\s*([\d.]+(?:deg|rad|turn)?)\s*[,\s]\s*([\d.]+%)\s*[,\s]\s*([\d.]+%)/i.exec(trimmed);
  if (hslMatch) {
    return `hsla(${hslMatch[1]}, ${hslMatch[2]}, ${hslMatch[3]}, ${roundAlpha(clamped)})`;
  }

  return color;
}

function roundAlpha(a: number): string {
  return String(Math.round(a * 1000) / 1000);
}

export function tintSurface(color: string, alpha = 0.12): string {
  return withAlpha(color, alpha);
}

export function tintBorder(color: string, alpha = 0.38): string {
  return withAlpha(color, alpha);
}

/** Refined edge reserved for interactive controls (buttons, inputs) vs passive card hairlines. */
export function controlBorder(theme: PluginTheme): string {
  return withAlpha(theme.colors.foreground, 0.13);
}

export function hoverFill(theme: PluginTheme): string {
  return withAlpha(theme.colors.foreground, 0.055);
}

export function pressFill(theme: PluginTheme): string {
  return withAlpha(theme.colors.foreground, 0.1);
}

const ELEVATED_BUTTON_SHADOW: ViewStyle =
  Platform.OS === "web"
    ? ({
        boxShadow: "0 1px 2px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.07)",
      } as unknown as ViewStyle)
    : {
        shadowColor: "#000000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.12,
        shadowRadius: 2,
        elevation: 1,
      };

const PRIMARY_BUTTON_SHADOW: ViewStyle =
  Platform.OS === "web"
    ? ({
        boxShadow: "0 1px 2px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.18)",
      } as unknown as ViewStyle)
    : {
        shadowColor: "#000000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.18,
        shadowRadius: 2.5,
        elevation: 2,
      };

const SEGMENT_THUMB_SHADOW: ViewStyle =
  Platform.OS === "web"
    ? ({
        boxShadow: "0 1px 2px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
      } as unknown as ViewStyle)
    : {
        shadowColor: "#000000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 1.5,
        elevation: 1,
      };

const WEB_POINTER: ViewStyle =
  Platform.OS === "web" ? ({ cursor: "pointer" } as unknown as ViewStyle) : {};

// ---------------------------------------------------------------------------
// 1. Interactive Controls — Tailored Architectural Buttons
// ---------------------------------------------------------------------------

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "destructive";
export type ButtonSize = "md" | "sm" | "xs";

const BUTTON_METRICS: Record<
  ButtonSize,
  { px: number; height: number; radius: number; fontSize: number; iconSize: number; gap: number }
> = {
  md: { px: 12, height: 32, radius: RADIUS.md, fontSize: 13, iconSize: 13.5, gap: 6 },
  sm: { px: 9.5, height: 27, radius: RADIUS.sm + 1, fontSize: 12, iconSize: 12.5, gap: 5 },
  xs: { px: 7.5, height: 23, radius: RADIUS.sm, fontSize: 11.5, iconSize: 11.5, gap: 4 },
};

export function ActionButton({
  label,
  onPress,
  variant = "secondary",
  size = "md",
  icon,
  trailingIcon,
  selected = false,
  disabled = false,
  theme: themeProp,
  accessibilityLabel,
  style,
}: {
  label?: string;
  onPress(): void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: string | null;
  trailingIcon?: string | null;
  selected?: boolean;
  disabled?: boolean;
  theme?: PluginTheme;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const runtime = useOptionalRuntime();
  const theme = themeProp ?? runtime?.theme;
  if (!theme) return null;

  const m = BUTTON_METRICS[size];
  const resolvedIcon = icon ? resolveIconName(icon) ?? icon : null;
  const resolvedTrailing = trailingIcon ? resolveIconName(trailingIcon) ?? trailingIcon : null;
  const iconOnly = !label;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={(state) => {
        const hovered = !disabled && isHovered(state);
        const pressed = !disabled && state.pressed;

        let backgroundColor = "transparent";
        let borderColor = "transparent";
        let borderWidth = 1;
        let shadow: ViewStyle | undefined;

        if (selected && (variant === "secondary" || variant === "outline")) {
          backgroundColor = tintSurface(theme.colors.accent, pressed ? 0.2 : hovered ? 0.16 : 0.12);
          borderColor = tintBorder(theme.colors.accent, 0.5);
        } else if (variant === "primary") {
          backgroundColor = theme.colors.accent;
          borderColor = withAlpha(theme.colors.foreground, 0.08);
          shadow = pressed ? undefined : PRIMARY_BUTTON_SHADOW;
        } else if (variant === "destructive") {
          backgroundColor = theme.colors.statusDanger;
          borderColor = withAlpha(theme.colors.foreground, 0.08);
          shadow = pressed ? undefined : PRIMARY_BUTTON_SHADOW;
        } else if (variant === "secondary") {
          backgroundColor = pressed
            ? pressFill(theme)
            : hovered
              ? withAlpha(theme.colors.foreground, 0.085)
              : theme.colors.surface2;
          borderColor = pressed || hovered ? withAlpha(theme.colors.foreground, 0.22) : controlBorder(theme);
          shadow = pressed ? undefined : ELEVATED_BUTTON_SHADOW;
        } else if (variant === "outline") {
          backgroundColor = pressed ? pressFill(theme) : hovered ? hoverFill(theme) : "transparent";
          borderColor = pressed || hovered ? withAlpha(theme.colors.foreground, 0.22) : controlBorder(theme);
        } else {
          // ghost
          borderWidth = 0;
          backgroundColor = pressed ? pressFill(theme) : hovered ? hoverFill(theme) : "transparent";
        }

        const opacity = disabled
          ? 0.42
          : (variant === "primary" || variant === "destructive") && pressed
            ? 0.85
            : (variant === "primary" || variant === "destructive") && hovered
              ? 0.92
              : 1;

        return [
          {
            alignSelf: "flex-start" as const,
            flexDirection: "row" as const,
            alignItems: "center" as const,
            justifyContent: "center" as const,
            gap: m.gap,
            paddingHorizontal: iconOnly ? 0 : m.px,
            width: iconOnly ? m.height : undefined,
            height: m.height,
            borderRadius: m.radius,
            backgroundColor,
            borderColor,
            borderWidth,
            opacity,
            ...(pressed ? { transform: [{ scale: 0.985 }] } : {}),
          },
          !disabled ? WEB_POINTER : undefined,
          shadow,
          style,
        ];
      }}
    >
      {(state) => {
        const hovered = !disabled && isHovered(state);
        const pressed = !disabled && state.pressed;
        const active = hovered || pressed;

        const fg =
          selected && (variant === "secondary" || variant === "outline")
            ? theme.colors.accent
            : variant === "primary" || variant === "destructive"
              ? theme.colors.accentForeground
              : variant === "ghost"
                ? active
                  ? theme.colors.foreground
                  : theme.colors.foregroundMuted
                : variant === "outline"
                  ? active
                    ? theme.colors.foreground
                    : withAlpha(theme.colors.foreground, 0.88)
                  : theme.colors.foreground;

        const iconColor =
          variant === "primary" || variant === "destructive" || selected
            ? fg
            : active
              ? theme.colors.foreground
              : withAlpha(theme.colors.foreground, 0.62);

        return (
          <>
            {resolvedIcon ? <Icon name={resolvedIcon} size={m.iconSize} color={iconColor} /> : null}
            {label ? (
              <Text
                numberOfLines={1}
                style={{
                  color: fg,
                  fontSize: m.fontSize,
                  fontWeight: "500",
                  letterSpacing: -0.1,
                }}
              >
                {label}
              </Text>
            ) : null}
            {resolvedTrailing ? <Icon name={resolvedTrailing} size={m.iconSize} color={iconColor} /> : null}
          </>
        );
      }}
    </Pressable>
  );
}

/** Sleek recessed segmented switch for compact view/filter toggles (Cards/Table, log levels, etc.). */
export function SegmentedToggle<T extends string>({
  value,
  options,
  onChange,
  theme: themeProp,
}: {
  value: T;
  options: readonly { readonly value: NoInfer<T>; readonly label: string }[];
  onChange(value: T): void;
  theme?: PluginTheme;
}) {
  const runtime = useOptionalRuntime();
  const theme = themeProp ?? runtime?.theme;
  if (!theme) return null;

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        padding: 2,
        gap: 2,
        borderRadius: RADIUS.md,
        backgroundColor: theme.colors.surface0,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
      }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.value)}
            style={(state) => [
              {
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: RADIUS.sm,
                backgroundColor: active
                  ? theme.colors.surface2
                  : state.pressed
                    ? pressFill(theme)
                    : isHovered(state)
                      ? hoverFill(theme)
                      : "transparent",
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: active ? controlBorder(theme) : "transparent",
              },
              WEB_POINTER,
              active ? SEGMENT_THUMB_SHADOW : undefined,
            ]}
          >
            <Text
              numberOfLines={1}
              style={{
                color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
                fontSize: 11.5,
                fontWeight: active ? "600" : "500",
              }}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// 2. Passive Status Pill — Soft Borderless Tint (never looks clickable)
// ---------------------------------------------------------------------------

export function StatusPill({
  label,
  tone: t = "neutral",
  color: colorProp,
  icon,
  dot = true,
  compact = false,
  theme: themeProp,
}: {
  label: string;
  tone?: Tone;
  color?: string;
  icon?: string | null;
  dot?: boolean;
  compact?: boolean;
  theme?: PluginTheme;
}) {
  const runtime = useOptionalRuntime();
  const theme = themeProp ?? runtime?.theme;
  if (!theme) return null;

  const isNeutral = !colorProp && t === "neutral";
  const fg = colorProp ?? (isNeutral ? theme.colors.foregroundMuted : toneColor(theme, t));
  const bg = isNeutral
    ? withAlpha(theme.colors.foreground, 0.07)
    : tintSurface(fg, 0.13);
  const resolvedIcon = icon ? resolveIconName(icon) ?? icon : null;

  return (
    <View
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: compact ? 6 : 8,
        paddingVertical: compact ? 1.5 : 2.5,
        borderRadius: RADIUS.sm,
        backgroundColor: bg,
      }}
    >
      {resolvedIcon ? (
        <Icon name={resolvedIcon} size={11} color={fg} />
      ) : dot ? (
        <View style={{ width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: fg }} />
      ) : null}
      <Text
        numberOfLines={1}
        style={{
          color: fg,
          fontSize: compact ? 11 : 11.5,
          fontWeight: "500",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// 3. Recessed Code Well — Distinct Surface0 + Crisp Header + Copy
// ---------------------------------------------------------------------------

export function CodeWell({
  title,
  icon = "Code",
  headerLeft,
  headerRight,
  copyValue,
  copyToast = "Copied",
  accentColor,
  onHeaderPress,
  theme: themeProp,
  children,
}: {
  title?: string | null;
  icon?: string;
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
  copyValue?: string;
  copyToast?: string;
  accentColor?: string;
  onHeaderPress?: () => void;
  theme?: PluginTheme;
  children: ReactNode;
}) {
  const runtime = useOptionalRuntime();
  const theme = themeProp ?? runtime?.theme;
  const toast = useToast();
  if (!theme) return null;

  const hasHeader = Boolean(title || headerLeft || headerRight || copyValue);

  const leftContent = headerLeft ?? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
      <Icon
        name={icon}
        size={12.5}
        color={onHeaderPress ? theme.colors.accent : theme.colors.foregroundMuted}
      />
      <Text
        numberOfLines={1}
        style={{
          color: onHeaderPress ? theme.colors.accent : theme.colors.foregroundMuted,
          fontFamily: MONO_FONT,
          fontSize: 11.5,
          fontWeight: "500",
          flex: 1,
        }}
      >
        {title ?? "code"}
      </Text>
    </View>
  );

  return (
    <View
      style={{
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: accentColor ? tintBorder(accentColor, 0.45) : theme.colors.border,
        backgroundColor: theme.colors.surface0,
        overflow: "hidden",
      }}
    >
      {hasHeader ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            paddingHorizontal: 11,
            paddingVertical: 6,
            backgroundColor: withAlpha(theme.colors.surface2, 0.72),
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.colors.border,
          }}
        >
          {onHeaderPress ? (
            <Pressable
              accessibilityRole="button"
              onPress={onHeaderPress}
              style={(state) => ({
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                opacity: state.pressed ? 0.7 : 1,
              })}
            >
              {leftContent}
            </Pressable>
          ) : (
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
              {leftContent}
            </View>
          )}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {headerRight}
            {copyValue !== undefined ? (
              <ActionButton
                variant="ghost"
                size="xs"
                icon="Copy"
                label="Copy"
                theme={theme}
                onPress={() => {
                  void copyText(copyValue).then(
                    () => toast.show(copyToast, { variant: "success" }),
                    () => toast.error("Could not copy"),
                  );
                }}
              />
            ) : null}
          </View>
        </View>
      ) : null}
      {children}
    </View>
  );
}

// ---------------------------------------------------------------------------
// 4. Lightweight Zero-Dep Syntax Highlighting (Hermes-safe, Theme-adaptive)
// ---------------------------------------------------------------------------

type TokenKind = "plain" | "comment" | "string" | "keyword" | "number";
interface CodeToken {
  readonly kind: TokenKind;
  readonly text: string;
}

const KEYWORDS = new Set([
  "as", "async", "await", "break", "case", "catch", "class", "const", "continue",
  "def", "default", "defer", "do", "elif", "else", "enum", "export", "extends",
  "false", "finally", "fn", "for", "from", "func", "function", "go", "if", "impl",
  "import", "in", "interface", "is", "lambda", "let", "match", "mut", "new", "nil",
  "none", "None", "not", "null", "of", "or", "package", "pass", "private", "pub",
  "public", "raise", "readonly", "return", "self", "Self", "static", "struct",
  "super", "switch", "this", "throw", "trait", "true", "True", "False", "try",
  "type", "typeof", "undefined", "use", "var", "void", "where", "while", "with",
  "yield", "SELECT", "FROM", "WHERE", "JOIN", "LEFT", "RIGHT", "INNER", "ON",
  "GROUP", "ORDER", "BY", "LIMIT", "INSERT", "INTO", "VALUES", "UPDATE", "SET",
  "DELETE", "CREATE", "TABLE", "ALTER", "DROP", "AND", "OR", "NOT", "AS",
]);

const TOKEN_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|--[ \t][^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

export function tokenizeCode(source: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  let cursor = 0;
  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_RE.exec(source)) !== null) {
    if (match.index > cursor) {
      tokens.push({ kind: "plain", text: source.slice(cursor, match.index) });
    }
    const value = match[0]!;
    let kind: TokenKind = "plain";
    if (
      value.startsWith("//") ||
      value.startsWith("/*") ||
      value.startsWith("#") ||
      value.startsWith("--")
    ) {
      kind = "comment";
    } else if (value.startsWith('"') || value.startsWith("'") || value.startsWith("`")) {
      kind = "string";
    } else if (/^\d/.test(value)) {
      kind = "number";
    } else if (KEYWORDS.has(value)) {
      kind = "keyword";
    }
    tokens.push({ kind, text: value });
    cursor = match.index + value.length;
  }
  if (cursor < source.length) {
    tokens.push({ kind: "plain", text: source.slice(cursor) });
  }
  return tokens;
}

function tokenColor(theme: PluginTheme, kind: TokenKind): string {
  switch (kind) {
    case "comment":
      return theme.colors.foregroundMuted;
    case "string":
      return theme.colors.statusSuccess;
    case "keyword":
      return theme.colors.accent;
    case "number":
      return theme.colors.statusWarning;
    default:
      return theme.colors.foreground;
  }
}

export function HighlightedCodeText({
  code,
  theme,
  plain = false,
  fontSize = 12,
  lineHeight = 18.5,
}: {
  code: string;
  theme: PluginTheme;
  plain?: boolean;
  fontSize?: number;
  lineHeight?: number;
}) {
  // Skip tokenizing huge blobs to stay snappy on every platform.
  const tokens = useMemo(
    () => (plain || code.length > 12_000 ? null : tokenizeCode(code)),
    [code, plain],
  );

  if (!tokens) {
    return (
      <Text
        selectable
        style={{
          color: theme.colors.foreground,
          fontFamily: MONO_FONT,
          fontSize,
          lineHeight,
        }}
      >
        {code}
      </Text>
    );
  }

  return (
    <Text
      selectable
      style={{
        color: theme.colors.foreground,
        fontFamily: MONO_FONT,
        fontSize,
        lineHeight,
      }}
    >
      {tokens.map((tok, i) =>
        tok.kind === "plain" ? (
          tok.text
        ) : (
          <Text
            key={i}
            style={{
              color: tokenColor(theme, tok.kind),
              fontStyle: tok.kind === "comment" ? "italic" : "normal",
            }}
          >
            {tok.text}
          </Text>
        ),
      )}
    </Text>
  );
}

// ---------------------------------------------------------------------------
// 5. Recessed Text Input — Distinct Surface0 Well + Accent Focus Border
// ---------------------------------------------------------------------------

export function StyledTextInput({
  theme: themeProp,
  style,
  multiline,
  ...rest
}: TextInputProps & { theme?: PluginTheme }) {
  const runtime = useOptionalRuntime();
  const theme = themeProp ?? runtime?.theme;
  const [focused, setFocused] = useState(false);
  if (!theme) return null;

  return (
    <TextInput
      placeholderTextColor={withAlpha(theme.colors.foregroundMuted, 0.72)}
      multiline={multiline}
      onFocus={(e) => {
        setFocused(true);
        rest.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        rest.onBlur?.(e);
      }}
      {...rest}
      style={[
        {
          borderRadius: RADIUS.md,
          borderWidth: 1,
          borderColor: focused ? theme.colors.accent : controlBorder(theme),
          backgroundColor: theme.colors.surface0,
          color: theme.colors.foreground,
          paddingHorizontal: 11,
          paddingVertical: multiline ? 9 : 8,
          fontSize: 13,
          ...(multiline ? { minHeight: 74, textAlignVertical: "top" as const } : {}),
        },
        style,
      ]}
    />
  );
}

// ---------------------------------------------------------------------------
// 6. Clean List Frame & Interactive Row (Paseo Divider Rhythm)
// ---------------------------------------------------------------------------

export function ListFrame({
  theme: themeProp,
  backgroundColor,
  children,
}: {
  theme?: PluginTheme;
  backgroundColor?: string;
  children: ReactNode;
}) {
  const runtime = useOptionalRuntime();
  const theme = themeProp ?? runtime?.theme;
  if (!theme) return null;

  return (
    <View
      style={{
        borderRadius: RADIUS.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
        backgroundColor: backgroundColor ?? "transparent",
        overflow: "hidden",
      }}
    >
      {children}
    </View>
  );
}

export function InteractiveRow({
  onPress,
  disabled = false,
  selected = false,
  theme: themeProp,
  accessibilityRole = "button",
  style,
  children,
}: {
  onPress(): void;
  disabled?: boolean;
  selected?: boolean;
  theme?: PluginTheme;
  accessibilityRole?: "button" | "radio" | "checkbox" | "tab";
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const runtime = useOptionalRuntime();
  const theme = themeProp ?? runtime?.theme;
  if (!theme) return null;

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      disabled={disabled}
      onPress={onPress}
      style={(state) => {
        const hovered = !disabled && isHovered(state);
        const pressed = !disabled && state.pressed;
        return [
          {
            backgroundColor: pressed
              ? pressFill(theme)
              : hovered
                ? hoverFill(theme)
                : selected
                  ? tintSurface(theme.colors.accent, 0.08)
                  : "transparent",
          },
          style,
        ];
      }}
    >
      {children}
    </Pressable>
  );
}

export function SectionLabel({
  children,
  theme: themeProp,
}: {
  children: ReactNode;
  theme?: PluginTheme;
}) {
  const runtime = useOptionalRuntime();
  const theme = themeProp ?? runtime?.theme;
  if (!theme) return null;

  return (
    <Text
      style={{
        color: theme.colors.foregroundMuted,
        fontSize: 11.5,
        fontWeight: "600",
        letterSpacing: 0.35,
        textTransform: "uppercase",
      }}
    >
      {children}
    </Text>
  );
}

export function InlineNotice({
  tone: t = "neutral",
  icon,
  title,
  children,
  theme: themeProp,
}: {
  tone?: Tone;
  icon?: string;
  title?: string | null;
  children: ReactNode;
  theme?: PluginTheme;
}) {
  const runtime = useOptionalRuntime();
  const theme = themeProp ?? runtime?.theme;
  if (!theme) return null;

  const isNeutral = t === "neutral";
  const accent = isNeutral ? theme.colors.foregroundMuted : toneColor(theme, t);

  return (
    <View
      style={{
        borderRadius: RADIUS.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: isNeutral ? theme.colors.border : tintBorder(accent, 0.32),
        borderLeftWidth: 3,
        borderLeftColor: accent,
        backgroundColor: isNeutral
          ? withAlpha(theme.colors.foreground, 0.03)
          : tintSurface(accent, 0.07),
        paddingHorizontal: 12,
        paddingVertical: 10,
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 9,
      }}
    >
      {icon ? (
        <View style={{ paddingTop: 2 }}>
          <Icon name={icon} size={15} color={accent} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 3 }}>
        {title ? (
          <Text
            style={{
              color: isNeutral ? theme.colors.foreground : accent,
              fontSize: 13,
              fontWeight: "600",
            }}
          >
            {title}
          </Text>
        ) : null}
        {children}
      </View>
    </View>
  );
}

// Safe optional runtime lookup so primitives work both inside UiRuntime and in standalone chrome (e.g. QueuePopover).
function useOptionalRuntime() {
  return useContext(UiRuntimeContext);
}
