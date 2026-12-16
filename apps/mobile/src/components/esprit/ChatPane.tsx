import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { useRouter } from 'expo-router';
import type { ChatQuery, ChatSource } from '@nexus/types';
import { useUiStore } from '../../store/ui.store';
import { useChatHistory, useChatQuery, useCreateChatQuery } from '../../hooks/useChat';
import { DismissKeyboardView } from '../ui/DismissKeyboardView';
import { EntryRow } from '../ui/EntryRow';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { aiRoute, type AiRoute } from '../../ai/ai-route';
import { askHere, phoneChatHistory } from '../../ai/chat-here';
import { L } from '../../i18n';

const failedFallback = (): string => L().notes.chat.failed;

// Story 16.1 stores a French message on failure ("Limite de l'IA atteinte…");
// questions that failed before it carry Ollama's raw English error.
function failureMessage(query: ChatQuery): string {
  return query.error && !/ollama/i.test(query.error) ? query.error : failedFallback();
}

// Esprit → Chat (Story 16.2, DL-V2-19); also rendered by the /chat route.
// With the PC: its worker answers (Claude first) — the question is created,
// then polled until it leaves "pending". Mel, 2026-10-12: away from it,
// Gemini answers from the phone over the notes kept here (ai/chat-here.ts).
export function ChatPane() {
  const theme = useTheme();
  const router = useRouter();
  const pcBaseUrl = useUiStore((state) => state.pcBaseUrl);
  const isOnline = pcBaseUrl !== null;
  const [question, setQuestion] = useState('');
  const [activeQueryId, setActiveQueryId] = useState<string | null>(null);
  // Asked on the phone (the PC away): answered at once, kept here.
  const [phoneAnswer, setPhoneAnswer] = useState<ChatQuery | null>(null);
  const [phoneHistory, setPhoneHistory] = useState<ChatQuery[]>([]);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [route, setRoute] = useState<AiRoute | null>(null);
  useEffect(() => {
    void aiRoute().then(setRoute);
    void phoneChatHistory().then(setPhoneHistory);
  }, []);

  const createChatQuery = useCreateChatQuery();
  const { data: activeQuery } = useChatQuery(activeQueryId ?? '', { enabled: isOnline && activeQueryId !== null });
  const { data: history, isError: historyError } = useChatHistory({ enabled: isOnline });

  const isBusy = phoneBusy || createChatQuery.isPending || activeQuery?.status === 'pending';
  const canAsk = !isBusy && question.trim().length > 0;

  async function onAsk(): Promise<void> {
    const trimmed = question.trim();
    if (!canAsk) {
      return;
    }
    const now = await aiRoute();
    setRoute(now);
    if (now === 'server') {
      try {
        const created = await createChatQuery.mutateAsync(trimmed);
        setPhoneAnswer(null);
        setActiveQueryId(created.id);
        setQuestion('');
        return;
      } catch {
        // The PC switched off meanwhile: Gemini below, if it can.
        if ((await aiRoute()) !== 'gemini') return;
      }
    }
    if (now === 'offline') {
      setPhoneError(L().notes.chat.offline);
      return;
    }
    setPhoneBusy(true);
    setPhoneError(null);
    try {
      const answer = await askHere(trimmed);
      setActiveQueryId(null);
      setPhoneAnswer(answer);
      setPhoneHistory(await phoneChatHistory());
      setQuestion('');
    } catch {
      setPhoneError(L().notes.chat.geminiFailed);
    } finally {
      setPhoneBusy(false);
    }
  }

  function openSource(source: ChatSource): void {
    router.push(source.type === 'note' ? `/notes/${source.id}` : `/dreams/${source.id}`);
  }

  // Nothing can answer: no PC and no Gemini (no network, or no key).
  const pcAway = !isOnline || historyError;
  const shown = (pcAway ? null : activeQuery) ?? phoneAnswer ?? activeQuery;
  const allHistory = [...(pcAway ? [] : (history ?? [])), ...phoneHistory].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  if (pcAway && route === 'offline') {
    return (
      <View style={styles.placeholder}>
        <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{L().notes.chat.away}</Text>
        <Pressable
          accessibilityRole="button"
          style={[styles.primaryButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
          onPress={() => router.push('/settings')}
        >
          <Text style={[styles.primaryButtonText, { color: theme.colors.accentForeground }]}>
            {L().notes.chat.settings}
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <DismissKeyboardView style={styles.container}>
      <View
        style={[
          styles.field,
          { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
        ]}
      >
        <TextField
          value={question}
          onChangeText={setQuestion}
          onSubmitEditing={onAsk}
          returnKeyType="send"
          placeholder={L().notes.chat.placeholder}
          placeholderTextColor={theme.colors.inkSecondary}
          accessibilityLabel={L().notes.chat.question}
          style={[styles.input, { color: theme.colors.inkPrimary }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().notes.chat.send}
          accessibilityState={{ disabled: !canAsk }}
          disabled={!canAsk}
          style={[styles.send, !canAsk && styles.disabled]}
          onPress={onAsk}
        >
          <Icon name="send" size={20} color={theme.colors.accentText} />
        </Pressable>
      </View>

      {phoneBusy ? (
        <Text style={[styles.errorText, { color: theme.colors.inkSecondary }]}>{L().notes.chat.thinkingPhone}</Text>
      ) : null}
      {phoneError ? <Text style={[styles.errorText, { color: theme.colors.danger }]}>{phoneError}</Text> : null}
      {createChatQuery.isError && !phoneAnswer ? (
        <Text style={[styles.errorText, { color: theme.colors.danger }]}>{L().notes.chat.notSent}</Text>
      ) : null}

      {shown ? (
        <View
          style={[
            styles.answerCard,
            { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
          ]}
        >
          <Text style={[styles.answerQuestion, { color: theme.colors.inkPrimary }]}>{shown.question}</Text>
          {shown.status === 'pending' ? (
            <Text style={[styles.answerText, { color: theme.colors.inkSecondary }]}>{L().notes.chat.thinking}</Text>
          ) : shown.status === 'failed' ? (
            <Text style={[styles.answerText, { color: theme.colors.danger }]}>{failureMessage(shown)}</Text>
          ) : (
            <>
              <Text selectable style={[styles.answerText, { color: theme.colors.inkPrimary }]}>
                {shown.answer}
              </Text>
              {shown.sources && shown.sources.length > 0 ? (
                <View style={styles.sources}>
                  <Text style={[styles.sourcesTitle, { color: theme.colors.inkSecondary }]}>
                    {L().notes.chat.sources}
                  </Text>
                  {shown.sources.map((source, index) => (
                    <Pressable
                      key={source.id}
                      accessibilityRole="button"
                      accessibilityLabel={L().notes.chat.openSource(index + 1, source.label)}
                      style={styles.sourceRow}
                      onPress={() => openSource(source)}
                    >
                      <Text style={[styles.sourceIndex, { color: theme.colors.accentText }]}>[{index + 1}]</Text>
                      <Icon name={source.type === 'note' ? 'notebook' : 'moon'} size={16} />
                      <Text style={[styles.sourceLabel, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                        {source.label.trim()}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          )}
        </View>
      ) : null}

      <Text style={[styles.historyTitle, { color: theme.colors.inkSecondary }]}>{L().notes.chat.history}</Text>
      <FlatList
        data={allHistory}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.historyList}
        ListEmptyComponent={
          <Text style={[styles.emptyText, { color: theme.colors.inkSecondary }]}>{L().notes.chat.empty}</Text>
        }
        renderItem={({ item }) => (
          <EntryRow
            onPress={() => {
              const kept = phoneHistory.find((query) => query.id === item.id);
              setPhoneAnswer(kept ?? null);
              setActiveQueryId(kept ? null : item.id);
            }}
            trailing={
              item.status === 'failed' ? (
                <Icon name="alert" size={16} color={theme.colors.danger} />
              ) : item.status === 'pending' ? (
                <Text style={{ color: theme.colors.inkSecondary }}>…</Text>
              ) : null
            }
          >
            <Text style={[styles.historyText, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
              {item.question}
            </Text>
          </EntryRow>
        )}
      />
    </DismissKeyboardView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 8,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 24,
  },
  placeholderText: {
    fontSize: 15,
    textAlign: 'center',
  },
  primaryButton: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 48,
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontWeight: '500',
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingLeft: 14,
    borderWidth: 1,
    borderRadius: 14,
  },
  input: {
    flex: 1,
    minHeight: 48,
    fontSize: 14,
  },
  send: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
  errorText: {
    fontSize: 13,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  answerCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
  },
  answerQuestion: {
    fontSize: 15,
    fontWeight: '600',
  },
  answerText: {
    fontSize: 15,
    lineHeight: 21,
  },
  sources: {
    marginTop: 4,
  },
  sourcesTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.32,
    marginBottom: 2,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
  },
  sourceIndex: {
    fontSize: 13,
    fontWeight: '600',
  },
  sourceLabel: {
    flex: 1,
    fontSize: 14,
  },
  historyTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.32,
    marginHorizontal: 16,
    marginBottom: 4,
  },
  historyList: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  historyText: {
    fontSize: 14,
  },
  emptyText: {
    fontSize: 14,
    paddingVertical: 12,
  },
});
