import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useCards } from '../../hooks/useMemoire';
import { EntryRow } from '../ui/EntryRow';
import { Icon } from '../ui/Icon';
import { SegmentedControl } from '../ui/SegmentedControl';
import { useTheme } from '../../theme/useTheme';
import { AddRow, AiBadge, EmptyState, MemoireOffline } from './MemoireBits';
import { L } from '../../i18n';

// Read when shown, in the language in use.
const kinds = () =>
  [
    { value: 'all', label: L().memoire.cards.all },
    { value: 'notion', label: L().memoire.cards.notions },
    { value: 'stumble', label: L().memoire.cards.stumbles },
  ] as const;
const contexts = () =>
  [
    { value: 'all', label: L().memoire.cards.all },
    { value: 'school', label: L().notes.cards.school },
    { value: 'work', label: L().notes.cards.work },
  ] as const;

// Mémoire → Fiches (Story 17.3, FR-36): knowledge cards and coding stumbles.
export function CardsPane() {
  const theme = useTheme();
  const router = useRouter();
  const [kind, setKind] = useState<'all' | 'notion' | 'stumble'>('all');
  const [context, setContext] = useState<'all' | 'school' | 'work'>('all');
  const {
    data: cards,
    isError,
    refetch,
    isRefetching,
  } = useCards({
    ...(kind !== 'all' ? { kind } : {}),
    ...(context !== 'all' ? { context } : {}),
  });

  if (!cards && isError) {
    return <MemoireOffline />;
  }

  return (
    <View style={styles.container}>
      <SegmentedControl options={kinds()} value={kind} onChange={setKind} />
      <SegmentedControl options={contexts()} value={context} onChange={setContext} />
      <AddRow label={L().memoire.cards.new} onPress={() => router.push('/cards/edit')} />
      <FlatList
        contentContainerStyle={styles.listContent}
        data={cards ?? []}
        keyExtractor={(card) => card.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        ListEmptyComponent={<EmptyState text={L().memoire.cards.empty} />}
        renderItem={({ item: card }) => (
          <EntryRow
            onPress={() => router.push(`/cards/${card.id}`)}
            leading={
              <Icon name={card.kind === 'stumble' ? 'bug' : 'lightbulb'} size={20} color={theme.colors.inkSecondary} />
            }
          >
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
              {card.title}
            </Text>
            <View style={styles.metaRow}>
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
                {[card.kind === 'stumble' ? card.project : null, card.body].filter(Boolean).join(' · ')}
              </Text>
              {card.origin === 'ai' ? <AiBadge /> : null}
            </View>
          </EntryRow>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 8,
    paddingBottom: 24,
  },
  title: {
    fontSize: 15,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  meta: {
    fontSize: 12,
    flexShrink: 1,
  },
});
