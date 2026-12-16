import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { usePeopleList } from '../../hooks/usePeople';
import { birthdayLabel } from '../../lib/memoire';
import { EntryRow } from '../ui/EntryRow';
import { useTheme } from '../../theme/useTheme';
import { AddRow, EmptyState } from './MemoireBits';
import { L } from '../../i18n';

// Mémoire → Personnes (Story 17.3, FR-35): the same offline-first list as
// Menu → Personnes; persons the AI created on the PC arrive with the remote
// part of the list.
export function PeoplePane() {
  const theme = useTheme();
  const router = useRouter();
  const { data: people, refetch, isRefetching } = usePeopleList();

  return (
    <View style={styles.container}>
      <AddRow label={L().memoire.people.newTitle} onPress={() => router.push('/people/new')} />
      <FlatList
        contentContainerStyle={styles.listContent}
        data={people ?? []}
        keyExtractor={(person) => person.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        ListEmptyComponent={<EmptyState text={L().memoire.people.emptyPane} />}
        renderItem={({ item: person }) => {
          const meta = [person.relationType, person.birthday ? `anniv. ${birthdayLabel(person.birthday)}` : null]
            .filter(Boolean)
            .join(' · ');
          return (
            <EntryRow onPress={() => router.push(`/people/${person.id}`)}>
              <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {person.name}
              </Text>
              {meta ? (
                <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
                  {meta}
                </Text>
              ) : null}
            </EntryRow>
          );
        }}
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
  meta: {
    fontSize: 12,
    marginTop: 2,
  },
});
