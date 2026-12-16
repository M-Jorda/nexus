import { useEffect, useRef, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../src/components/ui/TextField';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { ANSWERED_BY } from '../src/ai/ai-json';
import { AiOfflineError } from '../src/ai/ai-route';
import {
  askAssistant,
  type AssistantFile,
  type ChatTurn,
  type DoneAction,
  type PendingActions,
} from '../src/lib/assistant';
import { syncRemindersNow } from '../src/notifications/ReminderSync';
import { TRAINING_KEY } from '../src/hooks/useTraining';
import { KeyboardSafeView } from '../src/components/ui/Keyboard';
import { isOn } from '../src/features';
import { L } from '../src/i18n';
import { Icon } from '../src/components/ui/Icon';
import { useTheme } from '../src/theme/useTheme';

interface Message extends ChatTurn {
  id: number;
  done?: Array<DoneAction & { undone?: boolean }>;
  // Mel, 2026-10-12: a deletion or more than 3 changes, waiting for « Oui ».
  pending?: PendingActions & { answered?: 'yes' | 'no' };
  sources?: string[];
  note?: string;
}

// A file the AI reads in one go (a few pages of PDF, a photo).
const MAX_FILE_BYTES = 10 * 1024 * 1024;

// What the features that are on let it do (« un repas, une pesée » in NEXUS Alpha).
function hello(): string {
  const things = L().assistant.things;
  return L().assistant.hello(
    (Object.keys(things) as Array<keyof typeof things>)
      .filter((feature) => isOn(feature))
      .map((feature) => things[feature])
      .join(', '),
  );
}

// Mel, 2026-10-10 — the assistant: a long press on ⇄. It acts at once and
// each action keeps its « Annuler » while the conversation is open.
// Mel, 2026-10-12: it reads the app, changes and deletes too (a deletion or
// more than 3 changes asks « Oui / Non » first), and says what it read.
export default function AssistantScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { from, attach, sharedPath, sharedName, sharedType, sharedSize, sharedText } = useLocalSearchParams<{
    from?: string;
    attach?: string;
    sharedPath?: string;
    sharedName?: string;
    sharedType?: string;
    sharedSize?: string;
    sharedText?: string;
  }>();
  const [messages, setMessages] = useState<Message[]>(() => [{ id: 0, role: 'ai', text: hello() }]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  // Mel, 2026-10-12: a PDF or a photo joined to the next message.
  const [file, setFile] = useState<AssistantFile | null>(null);
  const scroll = useRef<ScrollView>(null);

  async function pickFile(): Promise<void> {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
      copyToCacheDirectory: true,
    }).catch(() => null);
    const asset = picked && !picked.canceled ? picked.assets[0] : null;
    if (!asset) return;
    await joinFile(asset.uri, asset.name, asset.mimeType ?? 'application/pdf', asset.size ?? 0);
  }

  // A file joined by the picker, or shared to NEXUS from another app.
  async function joinFile(uri: string, name: string, mimeType: string, size: number): Promise<void> {
    if (size > MAX_FILE_BYTES) {
      setMessages((current) => [...current, { id: nextId.current++, role: 'ai', text: L().assistant.tooBig }]);
      return;
    }
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    setFile({ name, uri, mimeType, base64 });
  }

  // From the notes' « Joindre un fichier »: the picker at once. From
  // « Partager » → NEXUS (Mel, 2026-10-12): the shared file, or its text.
  useEffect(() => {
    if (attach === '1') void pickFile();
    if (sharedPath) {
      void joinFile(
        sharedPath,
        sharedName || L().assistant.fileName,
        sharedType || 'application/pdf',
        Number(sharedSize) || 0,
      ).catch(() => undefined);
    }
    if (sharedText) setDraft(sharedText);
    // Once, on opening.
  }, []);
  const nextId = useRef(1);

  async function refresh(): Promise<void> {
    // Anything may have changed now (events, people, weigh-ins…).
    await Promise.all([queryClient.invalidateQueries(), queryClient.invalidateQueries({ queryKey: TRAINING_KEY })]);
    await syncRemindersNow(queryClient).catch(() => undefined);
  }

  async function send(): Promise<void> {
    const joined = file;
    const text = draft.trim() || (joined ? L().assistant.readThisFile : '');
    if (!text || busy) return;
    const mine: Message = { id: nextId.current++, role: 'me', text: joined ? `📎 ${joined.name}\n${text}` : text };
    const history = [...messages.filter((m) => m.id !== 0), mine].map(({ role, text: t }) => ({ role, text: t }));
    setMessages((current) => [...current, mine]);
    setDraft('');
    setFile(null);
    setBusy(true);
    try {
      const answer = await askAssistant(history, from, joined);
      const notes = [answer.skipped > 0 ? L().assistant.skipped(answer.skipped) : '', ANSWERED_BY[answer.by]].filter(
        Boolean,
      );
      setMessages((current) => [
        ...current,
        {
          id: nextId.current++,
          role: 'ai',
          text: answer.reply,
          done: answer.done,
          ...(answer.pending && { pending: answer.pending }),
          ...(answer.sources.length > 0 && { sources: answer.sources }),
          note: notes.join(' · '),
        },
      ]);
      if (answer.done.length > 0) await refresh();
    } catch (err) {
      setMessages((current) => [
        ...current,
        {
          id: nextId.current++,
          role: 'ai',
          text: err instanceof AiOfflineError ? err.message : L().assistant.failed,
        },
      ]);
    } finally {
      setBusy(false);
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    }
  }

  async function decide(messageId: number, yes: boolean): Promise<void> {
    const pending = messages.find((m) => m.id === messageId)?.pending;
    if (!pending || pending.answered || busy) return;
    const answered = yes ? ('yes' as const) : ('no' as const);
    setMessages((current) =>
      current.map((m) => (m.id === messageId && m.pending ? { ...m, pending: { ...m.pending, answered } } : m)),
    );
    if (!yes) return;
    setBusy(true);
    try {
      const done = await pending.confirm();
      setMessages((current) => current.map((m) => (m.id === messageId ? { ...m, done } : m)));
      await refresh();
    } catch {
      setMessages((current) => [...current, { id: nextId.current++, role: 'ai', text: L().assistant.partFailed }]);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function undo(messageId: number, index: number): Promise<void> {
    const action = messages.find((m) => m.id === messageId)?.done?.[index];
    if (!action || action.undone) return;
    try {
      await action.undo();
      setMessages((current) =>
        current.map((m) =>
          m.id === messageId ? { ...m, done: m.done?.map((d, i) => (i === index ? { ...d, undone: true } : d)) } : m,
        ),
      );
      await refresh();
    } catch {
      // Already gone (deleted by hand meanwhile): shown as undone all the same.
      setMessages((current) =>
        current.map((m) =>
          m.id === messageId ? { ...m, done: m.done?.map((d, i) => (i === index ? { ...d, undone: true } : d)) } : m,
        ),
      );
    }
  }

  return (
    <KeyboardSafeView style={[styles.screen, { backgroundColor: theme.colors.surfaceBase }]}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        {messages.map((message) => {
          const mine = message.role === 'me';
          return (
            <View key={message.id} style={[styles.turn, mine ? styles.mine : styles.theirs]}>
              <View
                style={[
                  styles.bubble,
                  mine
                    ? { backgroundColor: theme.colors.accent }
                    : { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
                  !mine && styles.bordered,
                ]}
              >
                <Text style={[styles.text, { color: mine ? theme.colors.accentForeground : theme.colors.inkPrimary }]}>
                  {message.text}
                </Text>
              </View>
              {message.sources ? (
                <Text style={[styles.note, { color: theme.colors.inkSecondary }]}>
                  {L().assistant.read(message.sources.join(' · '))}
                </Text>
              ) : null}
              {message.pending && !message.done?.length ? (
                <View style={[styles.pending, { backgroundColor: theme.colors.surfaceOverlay }]}>
                  {message.pending.labels.map((label, index) => (
                    <Text
                      key={`${message.id}-p${index}`}
                      style={[styles.actionText, { color: theme.colors.inkPrimary }]}
                    >
                      • {label}
                    </Text>
                  ))}
                  {message.pending.answered === 'no' ? (
                    <Text style={[styles.note, { color: theme.colors.inkSecondary }]}>
                      {L().assistant.nothingChanged}
                    </Text>
                  ) : message.pending.answered === 'yes' ? null : (
                    <View style={styles.choices}>
                      <Pressable
                        accessibilityRole="button"
                        style={[styles.choice, { backgroundColor: theme.colors.accent }]}
                        onPress={() => void decide(message.id, true)}
                      >
                        <Text style={[styles.choiceText, { color: theme.colors.accentForeground }]}>
                          {L().assistant.yes}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        style={[styles.choice, styles.bordered, { borderColor: theme.colors.borderHairline }]}
                        onPress={() => void decide(message.id, false)}
                      >
                        <Text style={[styles.choiceText, { color: theme.colors.inkPrimary }]}>{L().assistant.no}</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              ) : null}
              {message.done?.map((action, index) => (
                <View
                  key={`${message.id}-${index}`}
                  style={[styles.action, { backgroundColor: theme.colors.surfaceOverlay }]}
                >
                  <Icon
                    name={action.undone ? 'undo' : 'check'}
                    size={16}
                    color={action.undone ? theme.colors.inkSecondary : theme.colors.successText}
                  />
                  <Text
                    style={[
                      styles.actionText,
                      { color: action.undone ? theme.colors.inkSecondary : theme.colors.inkPrimary },
                      action.undone && styles.undone,
                    ]}
                  >
                    {action.label}
                  </Text>
                  {action.undone ? (
                    <Text style={[styles.undoText, { color: theme.colors.inkSecondary }]}>{L().assistant.undone}</Text>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={L().assistant.undoThis(action.label)}
                      hitSlop={8}
                      onPress={() => void undo(message.id, index)}
                    >
                      <Text style={[styles.undoText, { color: theme.colors.accentText }]}>{L().assistant.undo}</Text>
                    </Pressable>
                  )}
                </View>
              ))}
              {message.note ? (
                <Text style={[styles.note, { color: theme.colors.inkSecondary }]}>{message.note}</Text>
              ) : null}
            </View>
          );
        })}
        {busy ? (
          <View style={[styles.turn, styles.theirs]}>
            <ActivityIndicator color={theme.colors.accentText} />
          </View>
        ) : null}
      </ScrollView>

      {file ? (
        <View style={[styles.fileChip, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <Text numberOfLines={1} style={[styles.fileName, { color: theme.colors.inkPrimary }]}>
            📎 {file.name}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().assistant.removeFile}
            hitSlop={8}
            onPress={() => setFile(null)}
          >
            <Icon name="close" size={16} color={theme.colors.inkSecondary} />
          </Pressable>
        </View>
      ) : null}
      <View
        style={[
          styles.composer,
          {
            paddingBottom: insets.bottom + 8,
            backgroundColor: theme.colors.surfaceRaised,
            borderTopColor: theme.colors.borderHairline,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().assistant.attach}
          disabled={busy}
          style={[styles.attach, { borderColor: theme.colors.borderHairline }]}
          onPress={() => void pickFile()}
        >
          <Text style={styles.attachIcon}>📎</Text>
        </Pressable>
        <TextField
          accessibilityLabel={L().assistant.yourMessage}
          value={draft}
          onChangeText={setDraft}
          placeholder={L().assistant.placeholder}
          placeholderTextColor={theme.colors.inkDisabled}
          multiline
          autoFocus
          style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().assistant.send}
          disabled={(!draft.trim() && !file) || busy}
          style={[
            styles.send,
            { backgroundColor: theme.colors.accent },
            ((!draft.trim() && !file) || busy) && styles.disabled,
          ]}
          onPress={() => void send()}
        >
          <Icon name="send" size={20} color={theme.colors.accentForeground} />
        </Pressable>
      </View>
    </KeyboardSafeView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { padding: 16, gap: 12 },
  turn: { gap: 6, maxWidth: '88%' },
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  theirs: { alignSelf: 'flex-start' },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  bordered: { borderWidth: 1 },
  text: { fontSize: 15, lineHeight: 21 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 10,
    minHeight: 40,
  },
  actionText: { flex: 1, fontSize: 14 },
  undone: { textDecorationLine: 'line-through' },
  pending: { borderRadius: 12, padding: 10, gap: 6 },
  choices: { flexDirection: 'row', gap: 8, marginTop: 4 },
  choice: { flex: 1, minHeight: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  choiceText: { fontSize: 15, fontWeight: '700' },
  undoText: { fontSize: 14, fontWeight: '700' },
  note: { fontSize: 12 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  attach: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  attachIcon: { fontSize: 18 },
  fileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  fileName: { flex: 1, fontSize: 14 },
  disabled: { opacity: 0.4 },
});
