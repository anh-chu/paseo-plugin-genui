// A composer pill per chat whose reply queue has items: open it to review the
// queued parts, then send them, draft them or clear them.
import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { PluginButtonContentProps, PluginButtonRegistration } from "@getpaseo/plugin/client";
import { Icon, useToast } from "@getpaseo/plugin/client/react-native";
import React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { composeReply } from "../shared/logic/reply";
import { clearQueue, draftQueuedReply, knownQueueAgents, queueOf, setQueued, subscribeQueues, useReplyQueue, type DraftHandlers } from "./reply-queue";
import { useTypography } from "./runtime";
import { Text, TypographyProvider } from "./typography";

// The plugin still builds against the 0.14 SDK, before client.composers.
interface ReplyComposer {
  readonly prompt: string;
  setPrompt(text: string): void;
  focus(): Promise<void>;
}

export function composerDraftHandlers(composer: ReplyComposer): DraftHandlers {
  return {
    onDraft(text) {
      const current = composer.prompt.trimEnd();
      composer.setPrompt(current ? `${current}\n\n${text}` : text);
    },
    onFocusInput: () => composer.focus(),
  };
}

export function registerQueuePills(client: PluginClientContext & {
  composers?(selector: { agentId: string }): readonly ReplyComposer[];
}): () => void {
  const pills = new Map<string, PluginButtonRegistration>();
  const pending = new Set<string>();

  const label = (count: number) => `${count} queued`;

  const sync = () => {
    for (const agentId of knownQueueAgents()) {
      if (agentId === "local") continue;
      const count = queueOf(agentId).length;
      const pill = pills.get(agentId);
      if (count === 0) {
        pill?.remove();
        pills.delete(agentId);
      } else if (pill) {
        pill.update({ label: label(count) });
      } else if (!pending.has(agentId)) {
        pending.add(agentId);
        void register(agentId).finally(() => pending.delete(agentId));
      }
    }
  };

  const register = async (agentId: string) => {
    const agent = client.paseo.agents.ref(agentId);
    if (agent.workspaceId === null) await agent.refresh();
    const workspaceId = agent.workspaceId;
    const count = queueOf(agentId).length;
    if (workspaceId === null || count === 0 || pills.has(agentId)) return;
    pills.set(
      agentId,
      client.addComposerPill({
        id: `reply-queue-${agentId}`,
        workspaceId,
        agentId,
        button: {
          title: "Queued reply",
          label: label(count),
          icon: "MessageSquare",
          behavior: {
            kind: "popover",
            Content: (props) => (
              <QueuePopover
                {...props}
                composer={client.composers?.({ agentId })[0]}
                send={(text) => client.paseo.agents.ref(agentId).send(text, { activeTurnBehavior: "steer" })}
              />
            ),
          },
        },
      }),
    );
  };

  const unsubscribe = subscribeQueues(sync);
  sync();
  return () => {
    unsubscribe();
    for (const pill of pills.values()) pill.remove();
    pills.clear();
  };
}

export function QueueDraftButton({ agentId, theme, close, ...handlers }: DraftHandlers & {
  agentId: string;
  theme: PluginButtonContentProps["theme"];
  close?: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  const insert = async () => {
    setBusy(true);
    try {
      if (await draftQueuedReply(agentId, handlers)) close?.();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={insert}
      style={{ alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: theme.colors.surface2 }}
    >
      <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "600" }}>Put in input</Text>
    </Pressable>
  );
}

function QueuePopover({
  theme,
  layout,
  close,
  send,
  composer,
  ...context
}: PluginButtonContentProps & { send(text: string): Promise<void>; composer?: ReplyComposer }) {
  const agentId = context.context === "agent" ? context.agentId : null;
  const queue = useReplyQueue(agentId);
  const typography = useTypography(theme, layout.platform);
  if (agentId === null) return null;

  return (
    <TypographyProvider value={typography}>
      <View style={{ gap: 8, padding: 12, maxWidth: 420 }}>
      <ScrollView style={{ maxHeight: 240 }} contentContainerStyle={{ gap: 8 }}>
      {queue.map((item) => (
        <View key={item.id} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 12.5, flex: 1 }}>{item.text}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Remove" hitSlop={10} onPress={() => setQueued(agentId, item.id, null)}>
            <Icon name="Trash2" size={13} color={theme.colors.foregroundMuted} />
          </Pressable>
        </View>
      ))}
      </ScrollView>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 4 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            const text = composeReply(queueOf(agentId).map((item) => item.text), null);
            if (text === "") return;
            void send(text).then(() => clearQueue(agentId));
            close();
          }}
          style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: theme.colors.accent }}
        >
          <Text style={{ color: theme.colors.accentForeground, fontSize: 12.5, fontWeight: "600" }}>Send now</Text>
        </Pressable>
        {composer ? (
          <QueueDraftButton agentId={agentId} theme={theme} close={close} {...composerDraftHandlers(composer)} />
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            clearQueue(agentId);
            close();
          }}
          style={{
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 8,
            backgroundColor: theme.colors.surface2,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.colors.border,
          }}
        >
          <Text style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "600" }}>Clear</Text>
        </Pressable>
      </View>
      </View>
    </TypographyProvider>
  );
}
