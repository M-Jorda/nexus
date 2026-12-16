import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { CategoryChip } from '../../src/components/ui/CategoryChip';
import { AiBadge, MemoireOffline } from '../../src/components/memoire/MemoireBits';
import { useCard, useDeleteCard } from '../../src/hooks/useMemoire';
import { formatEntryTimestamp } from '../../src/lib/format';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

const contextLabel = (context: 'school' | 'work'): string => L().notes.cards[context];

// A knowledge card or a coding stumble (Story 17.3, FR-36); the original
// dictation is one tap away.
export default function CardDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: card, isLoading, isError } = useCard(id ?? '');
  const deleteCard = useDeleteCard();

  if (isLoading) {
    return null;
  }
  if (!card) {
    return isError ? <MemoireOffline /> : null;
  }

  function onDelete(): void {
    Alert.alert(L().notes.cards.deleteTitle, card!.title, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () => deleteCard.mutate(card!.id, { onSuccess: () => router.back() }),
      },
    ]);
  }

  function section(label: string, text: string | null) {
    return text ? (
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>{label}</Text>
        <Text selectable style={[styles.body, { color: theme.colors.inkPrimary }]}>
          {text}
        </Text>
      </View>
    ) : null;
  }

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: card.kind === 'stumble' ? L().notes.cards.stumble : L().notes.cards.card }} />
      <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{card.title}</Text>
      <View style={styles.chips}>
        <CategoryChip label={card.kind === 'stumble' ? L().notes.cards.stumbleShort : L().notes.cards.notion} />
        {card.context ? <CategoryChip label={contextLabel(card.context)} /> : null}
        {card.project ? <CategoryChip label={card.project} /> : null}
        {card.origin === 'ai' ? <AiBadge /> : null}
      </View>
      <Text selectable style={[styles.body, { color: theme.colors.inkPrimary }]}>
        {card.body}
      </Text>
      {card.source ? (
        <Pressable
          accessibilityRole={card.personId ? 'button' : 'text'}
          disabled={!card.personId}
          onPress={() => card.personId && router.push(`/people/${card.personId}`)}
        >
          <Text style={[styles.meta, { color: card.personId ? theme.colors.accentText : theme.colors.inkSecondary }]}>
            {L().memoire.learned.fromSource(card.source)}
          </Text>
        </Pressable>
      ) : null}
      {section('PROBLÈME', card.problem)}
      {section('SOLUTION', card.fix)}
      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{formatEntryTimestamp(card.createdAt)}</Text>
      {card.sourceNoteId ? (
        <Pressable
          accessibilityRole="button"
          style={styles.link}
          onPress={() => router.push(`/notes/${card.sourceNoteId}`)}
        >
          <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{L().notes.cards.source}</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        style={[styles.button, { backgroundColor: theme.colors.accent }]}
        onPress={() => router.push(`/cards/edit?id=${card.id}`)}
      >
        <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{L().notes.cards.edit}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.link} onPress={onDelete}>
        <Text style={[styles.linkText, { color: theme.colors.danger }]}>{L().common.delete}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    gap: 12,
    paddingBottom: 48,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
  },
  section: {
    gap: 4,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.32,
  },
  meta: {
    fontSize: 12,
  },
  link: {
    minHeight: 48,
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 15,
    fontWeight: '500',
  },
  button: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
