import { Icon, TextInput } from "@getpaseo/plugin/client/react-native";
import { InlineMarkdown } from "../markdown";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { formMessage } from "../../shared/core/form";
import type { Action, UiNode, Value } from "../../shared/core/types";
import {
  blankRow,
  cardOptions,
  followUpPrompts,
  parseNumberInput,
  sameColor,
  setCell,
  swatchColors,
  tableColumns,
  tableRows,
  togglePick,
} from "../../shared/logic/choose-logic";
import {
  addItem,
  itemText,
  radioOptions,
  stepBy,
  stepperValue,
  stepRange,
} from "../../shared/logic/fieldLogic";
import { resolveIconName } from "../../shared/logic/icons";
import {
  finiteNumber,
  formatNumber,
  isAction,
  isBinding,
  isScalar,
  list,
  nodes,
  optionalText,
  text,
  type Props,
} from "../../shared/logic/values";
import { ErrorLine, RenderNodes, type GroupedButton } from "../node-renderer";
import { propsKey, useUiRuntime } from "../runtime";
import { LoadedImageView } from "./content";
import {
  ActionButton,
  InteractiveRow,
  ListFrame,
  MONO_FONT,
  RADIUS,
  SegmentedToggle,
  StatusPill,
  StyledTextInput,
  controlBorder,
  hoverFill,
  isHovered,
  pressFill,
  tintBorder,
  tintSurface,
  withAlpha,
} from "./design";
import { useItemFeedback } from "./feedback";

function FieldLabel({ label, value }: { label: string | null; value?: string }) {
  const { theme } = useUiRuntime();
  if (!label && !value) return null;
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      {label ? (
        <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "500" }}>{label}</Text>
      ) : (
        <View />
      )}
      {value !== undefined ? (
        <Text
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: 12,
            fontFamily: MONO_FONT,
            fontVariant: ["tabular-nums"],
          }}
        >
          {value}
        </Text>
      ) : null}
    </View>
  );
}

export function Slider({ props }: { props: Props }) {
  const { theme, setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="Slider expects a $state binding" />;
  const min = finiteNumber(props.min) ?? 0;
  const max = Math.max(min, finiteNumber(props.max) ?? 100);
  const step = Math.max(0.0001, finiteNumber(props.step) ?? 1);
  const label = optionalText(props.label);
  const current = Math.min(max, Math.max(min, finiteNumber(binding.value) ?? min));
  const span = Math.max(0.0001, max - min);
  const pct = Math.min(100, Math.max(0, ((current - min) / span) * 100));
  const range = stepRange(min, max, step);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const raw = min + t * span;
    const snapped = Math.round((raw - min) / step) * step + min;
    return Math.min(max, Math.max(min, Number(snapped.toFixed(6))));
  });

  return (
    <View style={{ gap: 6 }}>
      <FieldLabel label={label} value={formatNumber(current)} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <ActionButton
          variant="outline"
          size="xs"
          icon="Minus"
          accessibilityLabel="Decrease"
          onPress={() => setValue(binding.name, stepBy(current, -1, range))}
        />
        <Pressable
          style={{
            flex: 1,
            height: 10,
            borderRadius: RADIUS.pill,
            backgroundColor: theme.colors.surface0,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: controlBorder(theme),
            overflow: "hidden",
          }}
          onPress={(e) => {
            const locX = (e.nativeEvent as { locationX?: number }).locationX;
            if (typeof locX === "number" && locX >= 0) {
              const ratio = Math.min(1, Math.max(0, locX / 200));
              const next = Math.round((min + ratio * span - min) / step) * step + min;
              setValue(binding.name, Math.min(max, Math.max(min, Number(next.toFixed(6)))));
            }
          }}
        >
          <View
            style={{
              width: `${pct}%`,
              height: "100%",
              backgroundColor: theme.colors.accent,
              borderRadius: RADIUS.pill,
            }}
          />
        </Pressable>
        <ActionButton
          variant="outline"
          size="xs"
          icon="Plus"
          accessibilityLabel="Increase"
          onPress={() => setValue(binding.name, stepBy(current, 1, range))}
        />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 28 }}>
        {ticks.map((val, idx) => (
          <Pressable
            key={idx}
            onPress={() => setValue(binding.name, val)}
            style={(s) => ({ opacity: s.pressed ? 0.6 : 1 })}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10.5, fontFamily: MONO_FONT }}>
              {formatNumber(val)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function Stepper({ props }: { props: Props }) {
  const { theme, setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="Stepper expects a $state binding" />;
  const range = stepRange(props.min, props.max, props.step);
  const current = stepperValue(binding.value, range);
  const label = optionalText(props.label);

  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      {label ? (
        <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "500", flex: 1 }}>
          {label}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <ActionButton
          variant="outline"
          size="xs"
          icon="Minus"
          accessibilityLabel="Decrease"
          onPress={() => setValue(binding.name, stepBy(current, -1, range))}
        />
        <Text
          style={{
            minWidth: 38,
            textAlign: "center",
            color: theme.colors.foreground,
            fontSize: 13.5,
            fontWeight: "600",
            fontFamily: MONO_FONT,
            fontVariant: ["tabular-nums"],
          }}
        >
          {formatNumber(current)}
        </Text>
        <ActionButton
          variant="outline"
          size="xs"
          icon="Plus"
          accessibilityLabel="Increase"
          onPress={() => setValue(binding.name, stepBy(current, 1, range))}
        />
      </View>
    </View>
  );
}

export function Toggle({ props }: { props: Props }) {
  const { theme, setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="Toggle expects a $state binding" />;
  const checked = Boolean(binding.value);
  const label = text(props.label);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked }}
      onPress={() => setValue(binding.name, !checked)}
      style={(state) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        paddingVertical: 6,
        paddingHorizontal: 8,
        marginHorizontal: -8,
        borderRadius: RADIUS.md,
        backgroundColor: state.pressed ? pressFill(theme) : isHovered(state) ? hoverFill(theme) : "transparent",
      })}
    >
      <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "500", flex: 1 }}>
        {label}
      </Text>
      <View
        style={{
          width: 38,
          height: 22,
          borderRadius: RADIUS.pill,
          backgroundColor: checked ? theme.colors.accent : theme.colors.surface0,
          borderWidth: 1,
          borderColor: checked ? theme.colors.accent : controlBorder(theme),
          padding: 2,
          justifyContent: "center",
          alignItems: checked ? "flex-end" : "flex-start",
        }}
      >
        <View
          style={{
            width: 16,
            height: 16,
            borderRadius: 8,
            backgroundColor: checked ? theme.colors.accentForeground : theme.colors.foregroundMuted,
          }}
        />
      </View>
    </Pressable>
  );
}

export function Choice({ props }: { props: Props }) {
  const { theme, setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="Choice expects a $state binding" />;
  const options = list(props.options).filter(isScalar);
  const label = optionalText(props.label);

  return (
    <View style={{ gap: 6 }}>
      <FieldLabel label={label} />
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 3,
          backgroundColor: theme.colors.surface0,
          borderWidth: 1,
          borderColor: theme.colors.border,
          padding: 3,
          borderRadius: RADIUS.lg,
        }}
      >
        {options.map((opt, idx) => {
          const active = binding.value === opt;
          return (
            <Pressable
              key={idx}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setValue(binding.name, opt)}
              style={(state) => ({
                flex: 1,
                minWidth: 72,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: RADIUS.sm + 1,
                backgroundColor: active
                  ? theme.colors.surface2
                  : state.pressed
                    ? pressFill(theme)
                    : isHovered(state)
                      ? hoverFill(theme)
                      : "transparent",
                borderWidth: 1,
                borderColor: active ? controlBorder(theme) : "transparent",
                alignItems: "center",
              })}
            >
              <Text
                style={{
                  color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
                  fontSize: 12.5,
                  fontWeight: active ? "600" : "500",
                }}
              >
                {itemText(opt)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Radio({ props }: { props: Props }) {
  const { theme, setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="Radio expects a $state binding" />;
  const options = radioOptions(props.options);
  const label = optionalText(props.label);

  return (
    <View style={{ gap: 6 }}>
      <FieldLabel label={label} />
      <ListFrame>
        {options.map((opt, idx) => {
          const active = binding.value === opt.value;
          return (
            <InteractiveRow
              key={idx}
              accessibilityRole="radio"
              selected={active}
              onPress={() => setValue(binding.name, opt.value)}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
              }}
            >
              <View
                style={{
                  width: 17,
                  height: 17,
                  borderRadius: 9,
                  borderWidth: active ? 5 : 1.5,
                  borderColor: active ? theme.colors.accent : controlBorder(theme),
                  backgroundColor: active ? theme.colors.accentForeground : theme.colors.surface0,
                  marginTop: 1,
                }}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={{
                    color: theme.colors.foreground,
                    fontSize: 13,
                    fontWeight: active ? "600" : "500",
                  }}
                >
                  {itemText(opt.value)}
                </Text>
                {opt.detail ? (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 }}>
                    <InlineMarkdown text={opt.detail} theme={theme} />
                  </Text>
                ) : null}
              </View>
            </InteractiveRow>
          );
        })}
      </ListFrame>
    </View>
  );
}

export function Select({ props }: { props: Props }) {
  return <Choice props={props} />;
}

export function Checklist({ props }: { props: Props }) {
  const { theme, setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="Checklist expects a $state binding" />;
  const picked = Array.isArray(binding.value) ? binding.value : [];
  const options = list(props.options).filter(isScalar);
  const label = optionalText(props.label);

  return (
    <View style={{ gap: 6 }}>
      <FieldLabel label={label} />
      <ListFrame>
        {options.map((opt, idx) => {
          const checked = picked.includes(opt);
          return (
            <InteractiveRow
              key={idx}
              accessibilityRole="checkbox"
              selected={checked}
              onPress={() => setValue(binding.name, togglePick(picked, opt, options))}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
              }}
            >
              <CheckBox checked={checked} />
              <Text
                style={{
                  color: theme.colors.foreground,
                  fontSize: 13,
                  fontWeight: checked ? "500" : "400",
                  flex: 1,
                }}
              >
                {itemText(opt)}
              </Text>
            </InteractiveRow>
          );
        })}
      </ListFrame>
    </View>
  );
}

export function ListEditor({ props }: { props: Props }) {
  const { theme, setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  const [draft, setDraft] = useState("");
  if (!binding) return <ErrorLine message="ListEditor expects a $state binding" />;
  const items = Array.isArray(binding.value) ? binding.value : [];
  const label = optionalText(props.label);
  const placeholder = optionalText(props.placeholder) ?? "Add item…";

  const add = () => {
    const next = addItem(items, draft);
    if (next) {
      setValue(binding.name, next);
      setDraft("");
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <FieldLabel label={label} />
      {items.length > 0 ? (
        <ListFrame>
          {items.map((item, idx) => (
            <View
              key={idx}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 11,
                paddingVertical: 7,
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
              }}
            >
              <Text style={{ color: theme.colors.foreground, fontSize: 13, flex: 1 }}>{itemText(item)}</Text>
              <ActionButton
                variant="ghost"
                size="xs"
                icon="X"
                accessibilityLabel="Remove item"
                onPress={() => setValue(binding.name, items.filter((_, i) => i !== idx))}
              />
            </View>
          ))}
        </ListFrame>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <StyledTextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={placeholder}
          onSubmitEditing={add}
          style={{ flex: 1 }}
        />
        <ActionButton variant="primary" size="md" icon="Plus" label="Add" onPress={add} />
      </View>
    </View>
  );
}

export function Input({ props }: { props: Props }) {
  const { setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="Input expects a $state binding" />;
  const label = optionalText(props.label);
  const placeholder = optionalText(props.placeholder) ?? "";

  return (
    <View style={{ gap: 5 }}>
      <FieldLabel label={label} />
      <StyledTextInput
        value={text(binding.value)}
        onChangeText={(next) => setValue(binding.name, next)}
        placeholder={placeholder}
      />
    </View>
  );
}

export function TextArea({ props }: { props: Props }) {
  const { setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="TextArea expects a $state binding" />;
  const label = optionalText(props.label);
  const placeholder = optionalText(props.placeholder) ?? "";

  return (
    <View style={{ gap: 5 }}>
      <FieldLabel label={label} />
      <StyledTextInput
        multiline
        numberOfLines={3}
        value={text(binding.value)}
        onChangeText={(next) => setValue(binding.name, next)}
        placeholder={placeholder}
      />
    </View>
  );
}

export function DateInput({ props }: { props: Props }) {
  return <Input props={{ ...props, placeholder: "YYYY-MM-DD" }} />;
}

export function Rating({ props }: { props: Props }) {
  const { theme, setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="Rating expects a $state binding" />;
  const max = Math.max(1, Math.min(10, Math.round(finiteNumber(props.max) ?? 5)));
  const current = Math.round(finiteNumber(binding.value) ?? 0);
  const label = optionalText(props.label);

  return (
    <View style={{ gap: 6 }}>
      <FieldLabel label={label} value={current > 0 ? `${current}/${max}` : undefined} />
      <View style={{ flexDirection: "row", gap: 4 }}>
        {Array.from({ length: max }, (_, idx) => {
          const star = idx + 1;
          const active = star <= current;
          return (
            <Pressable
              key={star}
              onPress={() => setValue(binding.name, star === current ? 0 : star)}
              accessibilityLabel={`${star} of ${max}`}
              style={(state) => ({
                padding: 5,
                borderRadius: RADIUS.pill,
                backgroundColor: state.pressed ? pressFill(theme) : isHovered(state) ? hoverFill(theme) : "transparent",
              })}
            >
              <Icon name="Star" size={18} color={active ? theme.colors.accent : theme.colors.foregroundMuted} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function OptionCards({ props }: { props: Props }) {
  const { theme, compact, setValue } = useUiRuntime();
  const feedback = useItemFeedback(`options:${propsKey(props.options)}`, {
    comments: props.comments === true,
    editable: false,
  });
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="OptionCards expects a $state binding" />;
  const options = cardOptions(props.options);
  if (!options) return <ErrorLine message="OptionCards expects a list of options" />;
  const label = optionalText(props.label);
  const isMulti = Array.isArray(binding.value);
  const pickedList = isMulti ? (binding.value as readonly Value[]) : [];
  const allValues = options.map((o) => o.value);

  return (
    <View style={{ gap: 6 }}>
      <FieldLabel label={label} />
      <View style={{ flexDirection: compact ? "column" : "row", flexWrap: "wrap", gap: 8 }}>
        {options.map((opt, idx) => {
          const selected = isMulti ? pickedList.includes(opt.value) : binding.value === opt.value;
          const iconName = opt.icon ? resolveIconName(opt.icon) ?? opt.icon : null;
          return (
            <Pressable
              key={idx}
              accessibilityRole={isMulti ? "checkbox" : "radio"}
              accessibilityState={{ checked: selected }}
              onPress={() => {
                if (isMulti) {
                  setValue(binding.name, togglePick(pickedList, opt.value, allValues));
                } else {
                  setValue(binding.name, opt.value);
                }
              }}
              style={(state) => ({
                flex: compact ? undefined : 1,
                minWidth: 160,
                borderRadius: RADIUS.lg,
                borderWidth: selected ? 1.5 : 1,
                borderColor: selected
                  ? tintBorder(theme.colors.accent, 0.7)
                  : isHovered(state)
                    ? withAlpha(theme.colors.foreground, 0.3)
                    : controlBorder(theme),
                backgroundColor: selected
                  ? tintSurface(theme.colors.accent, 0.08)
                  : state.pressed
                    ? pressFill(theme)
                    : isHovered(state)
                      ? hoverFill(theme)
                      : "transparent",
                padding: 12,
                gap: 7,
              })}
            >
              {opt.image ? <LoadedImageView src={opt.image} alt={opt.title} height={100} zoomable={false} /> : null}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                {isMulti ? (
                  <CheckBox checked={selected} />
                ) : (
                  <View
                    style={{
                      width: 15,
                      height: 15,
                      borderRadius: 8,
                      borderWidth: selected ? 4.5 : 1.5,
                      borderColor: selected ? theme.colors.accent : controlBorder(theme),
                      backgroundColor: selected ? theme.colors.accentForeground : theme.colors.surface0,
                    }}
                  />
                )}
                {iconName ? <Icon name={iconName} size={15} color={theme.colors.accent} /> : null}
                <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", flex: 1 }}>
                  {opt.title}
                </Text>
              </View>
              {opt.detail ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 }}>
                  <InlineMarkdown text={opt.detail} theme={theme} />
                </Text>
              ) : null}
              {feedback.controls(idx, `option "${opt.title}"`, {})}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Swatches({ props }: { props: Props }) {
  const { theme, setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  const parsed = swatchColors(props.colors, (c) => /^#([0-9a-f]{3,8})$|^(rgb|hsl|oklch|[a-z]+)$/i.test(c));
  if (!parsed) return <ErrorLine message="Swatches expects a list of colors" />;
  const label = optionalText(props.label);

  return (
    <View style={{ gap: 6 }}>
      <FieldLabel label={label} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {parsed.colors.map((swatch, idx) => {
          const active = binding ? sameColor(binding.value, swatch.value) : false;
          const interactive = Boolean(binding);
          return (
            <Pressable
              key={idx}
              disabled={!interactive}
              onPress={() => {
                if (binding) setValue(binding.name, swatch.value);
              }}
              style={(state) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 7,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: interactive ? RADIUS.pill : RADIUS.sm,
                borderWidth: active ? 1.5 : 1,
                borderColor: active
                  ? theme.colors.accent
                  : interactive
                    ? isHovered(state)
                      ? withAlpha(theme.colors.foreground, 0.32)
                      : controlBorder(theme)
                    : theme.colors.border,
                backgroundColor: active
                  ? tintSurface(theme.colors.accent, 0.1)
                  : interactive && state.pressed
                    ? pressFill(theme)
                    : interactive && isHovered(state)
                      ? hoverFill(theme)
                      : "transparent",
              })}
            >
              <View
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  backgroundColor: swatch.value,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: withAlpha(theme.colors.foreground, 0.2),
                }}
              />
              <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: active ? "600" : "400" }}>
                {swatch.name ?? swatch.value}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function EditableTable({ props }: { props: Props }) {
  const { theme, compact, setValue } = useUiRuntime();
  const binding = isBinding(props.value) ? props.value : null;
  if (!binding) return <ErrorLine message="EditableTable expects a $state binding" />;
  const rows = tableRows(binding.value);
  if (rows === null) return <ErrorLine message="EditableTable state must be a list of objects" />;
  const columns = tableColumns(props.columns, rows);
  const label = optionalText(props.label);

  const canStack = columns.length >= 3;
  const [viewOverride, setViewOverride] = useState<"cards" | "table" | null>(null);
  const mode: "cards" | "table" = !canStack ? "table" : (viewOverride ?? (compact ? "cards" : "table"));
  const needsScroll = mode === "table" && columns.length > 2;

  const updateCell = (rIdx: number, col: (typeof columns)[number], txt: string) => {
    if (col.type === "number") {
      const parsed = parseNumberInput(txt);
      if (parsed !== undefined) {
        setValue(binding.name, setCell(rows, rIdx, col.key, parsed));
      }
    } else {
      setValue(binding.name, setCell(rows, rIdx, col.key, txt));
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <FieldLabel label={label} />
        </View>
        {canStack && compact ? (
          <SegmentedToggle<"cards" | "table">
            value={mode}
            options={[
              { value: "cards", label: "Cards" },
              { value: "table", label: "Table" },
            ]}
            onChange={setViewOverride}
          />
        ) : null}
      </View>

      {mode === "cards" ? (
        <ListFrame>
          {rows.map((row, rIdx) => (
            <View
              key={rIdx}
              style={{
                padding: 11,
                borderTopWidth: rIdx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: 11,
                    fontWeight: "600",
                    letterSpacing: 0.35,
                    textTransform: "uppercase",
                  }}
                >
                  Item {rIdx + 1}
                </Text>
                <ActionButton
                  variant="ghost"
                  size="xs"
                  icon="Trash2"
                  accessibilityLabel="Delete row"
                  onPress={() => setValue(binding.name, rows.filter((_, i) => i !== rIdx))}
                />
              </View>
              <View style={{ gap: 7 }}>
                {columns.map((col) => {
                  const cellVal = row[col.key] ?? null;
                  if (col.type === "boolean") {
                    return (
                      <InteractiveRow
                        key={col.key}
                        accessibilityRole="checkbox"
                        onPress={() => setValue(binding.name, setCell(rows, rIdx, col.key, !cellVal))}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          paddingVertical: 4,
                          paddingHorizontal: 4,
                          borderRadius: RADIUS.sm,
                        }}
                      >
                        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, fontWeight: "500" }}>
                          {col.label}
                        </Text>
                        <CheckBox checked={Boolean(cellVal)} />
                      </InteractiveRow>
                    );
                  }
                  return (
                    <View key={col.key} style={{ gap: 3 }}>
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5, fontWeight: "500" }}>
                        {col.label}
                      </Text>
                      <StyledTextInput
                        defaultValue={cellVal === null ? "" : String(cellVal)}
                        onChangeText={(txt) => updateCell(rIdx, col, txt)}
                        style={{
                          paddingVertical: 6,
                          fontSize: 12.5,
                          fontFamily: col.type === "number" ? MONO_FONT : undefined,
                        }}
                      />
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
        </ListFrame>
      ) : (
        <ScrollView horizontal={needsScroll} showsHorizontalScrollIndicator={needsScroll}>
          <View
            style={{
              borderRadius: RADIUS.lg,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: theme.colors.border,
              overflow: "hidden",
              width: needsScroll ? undefined : "100%",
              minWidth: "100%",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                backgroundColor: withAlpha(theme.colors.surface2, 0.7),
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: theme.colors.border,
              }}
            >
              {columns.map((col) => (
                <View
                  key={col.key}
                  style={
                    needsScroll
                      ? { width: 136, paddingHorizontal: 10, paddingVertical: 7 }
                      : { flex: 1, minWidth: 0, paddingHorizontal: 10, paddingVertical: 7 }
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
                    {col.label}
                  </Text>
                </View>
              ))}
              <View style={{ width: 38 }} />
            </View>
            {rows.map((row, rIdx) => (
              <View
                key={rIdx}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  borderTopWidth: rIdx === 0 ? 0 : StyleSheet.hairlineWidth,
                  borderTopColor: theme.colors.border,
                }}
              >
                {columns.map((col) => {
                  const cellVal = row[col.key] ?? null;
                  const cellStyle = needsScroll
                    ? { width: 136, paddingHorizontal: 6, paddingVertical: 5 }
                    : { flex: 1, minWidth: 0, paddingHorizontal: 6, paddingVertical: 5 };
                  if (col.type === "boolean") {
                    return (
                      <Pressable
                        key={col.key}
                        onPress={() => setValue(binding.name, setCell(rows, rIdx, col.key, !cellVal))}
                        style={{ ...cellStyle, paddingHorizontal: 10, paddingVertical: 7 }}
                      >
                        <CheckBox checked={Boolean(cellVal)} />
                      </Pressable>
                    );
                  }
                  return (
                    <View key={col.key} style={cellStyle}>
                      <TextInput
                        defaultValue={cellVal === null ? "" : String(cellVal)}
                        onChangeText={(txt) => updateCell(rIdx, col, txt)}
                        style={{
                          color: theme.colors.foreground,
                          fontSize: 12.5,
                          paddingHorizontal: 8,
                          paddingVertical: 5,
                          borderRadius: RADIUS.sm,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: controlBorder(theme),
                          backgroundColor: theme.colors.surface0,
                          fontFamily: col.type === "number" ? MONO_FONT : undefined,
                        }}
                      />
                    </View>
                  );
                })}
                <View style={{ width: 38, alignItems: "center", justifyContent: "center" }}>
                  <ActionButton
                    variant="ghost"
                    size="xs"
                    icon="Trash2"
                    accessibilityLabel="Delete row"
                    onPress={() => setValue(binding.name, rows.filter((_, i) => i !== rIdx))}
                  />
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      )}
      <ActionButton
        variant="outline"
        size="sm"
        icon="Plus"
        label="Add row"
        onPress={() => setValue(binding.name, [...rows, blankRow(columns)])}
      />
    </View>
  );
}

export function Button({ props }: { props: Props }) {
  const { run, queued } = useUiRuntime();
  const label = text(props.label);
  const rawVariant = text(props.variant) || "secondary";
  const variant =
    rawVariant === "primary"
      ? "primary"
      : rawVariant === "destructive"
        ? "destructive"
        : "secondary";
  const rawIcon = optionalText(props.icon);
  const iconName = rawIcon ? resolveIconName(rawIcon) ?? rawIcon : null;
  const actions: Action[] = Array.isArray(props.action)
    ? props.action.filter(isAction)
    : isAction(props.action)
      ? [props.action]
      : [{ kind: "action", type: "send", text: label }];
  // A button whose actions only queue shows as pressed while its text is in the reply.
  const queueTexts = actions.flatMap((action) => (action.type === "queue" ? [action.text] : []));
  const isQueued = queueTexts.length > 0 && queueTexts.every((t) => queued(`queue:${t}`) !== null);

  return (
    <ActionButton
      variant={variant}
      size="md"
      label={label}
      icon={isQueued ? "Check" : iconName}
      selected={isQueued}
      onPress={() => void run(actions)}
    />
  );
}

export function ButtonGroup({ buttons }: { buttons: readonly GroupedButton[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center", paddingTop: 2 }}>
      {buttons.map((b) => (
        <React.Fragment key={b.key}>{b.element}</React.Fragment>
      ))}
    </View>
  );
}

export function Form({ props }: { props: Props }) {
  const { run, answer } = useUiRuntime();
  const children = nodes(props.children);
  const submitLabel = optionalText(props.submit) ?? "Submit";
  const formNode: UiNode = { kind: "node", type: "Form", key: "form", props };

  return (
    <View style={{ gap: 12 }}>
      <RenderNodes nodes={children} />
      <View style={{ paddingTop: 2 }}>
        {answer ? (
          <StatusPill label="Submitted" tone="good" icon="CircleCheck" />
        ) : (
          <ActionButton
            variant="primary"
            size="md"
            label={submitLabel}
            onPress={() => {
              const msg = formMessage(formNode);
              if (msg.trim() !== "") {
                void run([{ kind: "action", type: "send", text: msg }]);
              }
            }}
          />
        )}
      </View>
    </View>
  );
}

export function FollowUps({ props }: { props: Props }) {
  const { run } = useUiRuntime();
  const prompts = followUpPrompts(props.prompts);

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
      {prompts.map((prompt, idx) => (
        <ActionButton
          key={idx}
          variant="outline"
          size="sm"
          label={prompt}
          trailingIcon="ArrowUpRight"
          onPress={() => void run([{ kind: "action", type: "send", text: prompt }])}
        />
      ))}
    </View>
  );
}

/** A real checkbox: the box alone shows the state, so rows around it keep neutral borders. */
export function CheckBox({ checked }: { checked: boolean }) {
  const { theme } = useUiRuntime();
  return (
    <View
      style={{
        width: 17,
        height: 17,
        borderRadius: 5,
        borderWidth: 1.5,
        borderColor: checked ? theme.colors.accent : controlBorder(theme),
        backgroundColor: checked ? theme.colors.accent : theme.colors.surface0,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {checked ? <Icon name="Check" size={11} color={theme.colors.accentForeground} /> : null}
    </View>
  );
}
