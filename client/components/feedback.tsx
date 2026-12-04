// Comments, inline edits and "Other…" boxes. None of them sends anything: each
// writes one entry into the chat's reply queue, which the next Send carries.
import { Icon } from "@getpaseo/plugin/client/react-native";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { commentText, editText } from "../../shared/logic/reply";
import { optionalText, type Props } from "../../shared/logic/values";
import { usePersistedState, useUiRuntime } from "../runtime";
import { ActionButton, RADIUS, StyledTextInput, tintBorder, tintSurface } from "./design";

type Fields = Readonly<Record<string, string>>;

interface ItemNote {
  readonly comment?: string;
  readonly edits?: Fields;
}

type Notes = Readonly<Record<string, ItemNote>>;

function acceptNotes(stored: unknown): Notes | null {
  return typeof stored === "object" && stored !== null && !Array.isArray(stored) ? (stored as Notes) : null;
}

/**
 * Per-item comments and edits for a list component. `fields` gives an item's
 * text with the user's edits applied; `controls` renders its Comment and Edit
 * actions. With neither option on, both are no-ops.
 */
export function useItemFeedback(scope: string, options: { comments: boolean; editable: boolean }) {
  const [notes, setNotes] = usePersistedState<Notes>(`feedback:${scope}`, {}, acceptNotes);
  const { setQueued } = useUiRuntime();

  const update = (index: number, label: string, original: Fields, note: ItemNote) => {
    setNotes((previous) => ({ ...previous, [index]: note }));
    setQueued(`${scope}:${index}:comment`, note.comment ? commentText(label, note.comment) : null);
    setQueued(`${scope}:${index}:edit`, note.edits ? editText(label, original, note.edits) : null);
  };

  return {
    fields<T extends Fields>(index: number, original: T): T {
      return { ...original, ...(notes[index]?.edits ?? {}) };
    },
    controls(index: number, label: string, original: Fields, leading?: React.ReactNode): React.ReactNode {
      if (!options.comments && !options.editable) return leading ?? null;
      return (
        <ItemFeedback
          note={notes[index] ?? {}}
          original={original}
          comments={options.comments}
          editable={options.editable}
          leading={leading}
          onChange={(note) => update(index, label, original, note)}
        />
      );
    },
  };
}

function ItemFeedback({
  note,
  original,
  comments,
  editable,
  leading,
  onChange,
}: {
  note: ItemNote;
  original: Fields;
  comments: boolean;
  editable: boolean;
  /** Shown first in the item's action row, as Findings' "Fix this". */
  leading?: React.ReactNode;
  onChange(note: ItemNote): void;
}) {
  const { theme, answer, superseded } = useUiRuntime();
  const [mode, setMode] = useState<"idle" | "comment" | "edit">("idle");
  const [draft, setDraft] = useState("");
  const [edits, setEdits] = useState<Fields>({});
  const open = !answer && !superseded;
  const edited =
    note.edits !== undefined &&
    Object.keys(original).some((field) => (note.edits?.[field] ?? original[field]) !== original[field]);

  if (mode === "comment") {
    return (
      <Editor
        fields={{ comment: draft }}
        multiline
        placeholder="Add a comment…"
        onChange={(next) => setDraft(next.comment ?? "")}
        onCancel={() => setMode("idle")}
        onSave={() => {
          const comment = draft.trim();
          onChange({ ...note, comment: comment === "" ? undefined : comment });
          setMode("idle");
        }}
      />
    );
  }
  if (mode === "edit") {
    return (
      <Editor
        fields={edits}
        onChange={setEdits}
        onCancel={() => setMode("idle")}
        onSave={() => {
          onChange({ ...note, edits });
          setMode("idle");
        }}
      />
    );
  }

  const startComment = () => {
    setDraft(note.comment ?? "");
    setMode("comment");
  };
  return (
    <View style={{ gap: 6, paddingTop: 2 }}>
      {note.comment ? (
        <View
          style={{
            flexDirection: "row",
            gap: 7,
            alignItems: "flex-start",
            paddingHorizontal: 9,
            paddingVertical: 6,
            borderRadius: RADIUS.md,
            backgroundColor: tintSurface(theme.colors.accent, 0.08),
            borderWidth: 1,
            borderColor: tintBorder(theme.colors.accent, 0.25),
          }}
        >
          <View style={{ paddingTop: 2 }}>
            <Icon name="MessageSquare" size={12} color={theme.colors.accent} />
          </View>
          <Pressable disabled={!open} onPress={startComment} style={{ flex: 1 }}>
            <Text style={{ color: theme.colors.foreground, fontSize: 12, lineHeight: 17 }}>
              {note.comment}
            </Text>
          </Pressable>
          {open ? (
            <ActionButton
              variant="ghost"
              size="xs"
              icon="Trash2"
              accessibilityLabel="Remove comment"
              onPress={() => onChange({ ...note, comment: undefined })}
            />
          ) : null}
        </View>
      ) : null}
      {open ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          {leading}
          {comments && !note.comment ? (
            <ActionButton variant="ghost" size="xs" icon="MessageSquare" label="Comment" onPress={startComment} />
          ) : null}
          {editable ? (
            <ActionButton
              variant="ghost"
              size="xs"
              icon="Edit"
              label="Edit"
              onPress={() => {
                setEdits({ ...original, ...(note.edits ?? {}) });
                setMode("edit");
              }}
            />
          ) : null}
          {editable && edited ? (
            <ActionButton
              variant="ghost"
              size="xs"
              icon="RotateCcw"
              label="Undo edit"
              onPress={() => onChange({ ...note, edits: undefined })}
            />
          ) : null}
        </View>
      ) : (
        leading
      )}
    </View>
  );
}

/** One text box per field, with Save and Cancel. */
function Editor({
  fields,
  multiline = false,
  placeholder,
  onChange,
  onSave,
  onCancel,
}: {
  fields: Fields;
  multiline?: boolean;
  placeholder?: string;
  onChange(fields: Fields): void;
  onSave(): void;
  onCancel(): void;
}) {
  const many = Object.keys(fields).length > 1;
  return (
    <View style={{ gap: 8, paddingTop: 2 }}>
      {Object.entries(fields).map(([field, value]) => (
        <StyledTextInput
          key={field}
          value={value}
          multiline={multiline || field === "detail"}
          autoFocus={!many}
          placeholder={placeholder ?? field}
          onChangeText={(next) => onChange({ ...fields, [field]: next })}
          style={multiline || field === "detail" ? { minHeight: 60 } : undefined}
        />
      ))}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <ActionButton variant="primary" size="sm" label="Save" onPress={onSave} />
        <ActionButton variant="outline" size="sm" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

/** "Other…": free-form feedback the agent did not offer a button for. */
export function Other({ props }: { props: Props }) {
  const { theme, run, setQueued, queued: queuedText, answer, superseded } = useUiRuntime();
  const label = optionalText(props.label) ?? "Other…";
  const placeholder = optionalText(props.placeholder) ?? "Tell the agent something else";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const id = `other:${label}`;
  const queued = queuedText(id);

  if (answer || superseded) return null;

  // Open or queued, the box takes the whole line of its button group.
  if (queued !== null && !open) {
    return (
      <View
        style={{
          width: "100%",
          flexDirection: "row",
          gap: 8,
          alignItems: "center",
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderRadius: RADIUS.md,
          backgroundColor: tintSurface(theme.colors.accent, 0.08),
          borderWidth: 1,
          borderColor: tintBorder(theme.colors.accent, 0.28),
        }}
      >
        <Icon name="MessageSquare" size={13} color={theme.colors.accent} />
        <Text style={{ color: theme.colors.foreground, fontSize: 12.5, flex: 1 }}>{queued}</Text>
        <ActionButton
          variant="ghost"
          size="xs"
          label="Edit"
          onPress={() => {
            setDraft(queued);
            setOpen(true);
          }}
        />
        <ActionButton variant="ghost" size="xs" label="Remove" onPress={() => setQueued(id, null)} />
      </View>
    );
  }

  if (!open) {
    return (
      <ActionButton
        variant="outline"
        size="md"
        label={label}
        onPress={() => setOpen(true)}
      />
    );
  }

  const text = draft.trim();
  return (
    <View style={{ width: "100%", gap: 8 }}>
      <StyledTextInput
        value={draft}
        multiline
        autoFocus
        placeholder={placeholder}
        onChangeText={setDraft}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <ActionButton
          variant="primary"
          size="sm"
          label="Send"
          onPress={() => {
            if (text === "") return;
            setQueued(id, null);
            setOpen(false);
            void run([{ kind: "action", type: "send", text }]);
          }}
        />
        <ActionButton
          variant="secondary"
          size="sm"
          label="Add to reply"
          onPress={() => {
            setQueued(id, text === "" ? null : text);
            setOpen(false);
          }}
        />
        <ActionButton variant="ghost" size="sm" label="Cancel" onPress={() => setOpen(false)} />
      </View>
    </View>
  );
}
