import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { usePlaces } from '../../hooks/useMemoire';
import { EntryRow } from '../ui/EntryRow';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { AddRow, AiBadge, EmptyState, MemoireOffline } from './MemoireBits';
import { L } from '../../i18n';

// Mémoire → Lieux (Story 17.3, FR-35).
export function PlacesPane() {
  const theme = useTheme();
  const router = useRouter();
  const { data: places, isError, refetch, isRefetching } = usePlaces();

  if (!places && isError) {
    return <MemoireOffline />;
  }

  return (
    <View style={styles.container}>
      <AddRow label={L().memoire.places.newTitle} onPress={() => router.push('/places/edit')} />
      <FlatList
        contentContainerStyle={styles.listContent}
        data={places ?? []}
        keyExtractor={(place) => place.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        ListEmptyComponent={<EmptyState text={L().memoire.places.empty} />}
        renderItem={({ item: place }) => {
          const meta = [
            place.address,
            place.factCount > 0 ? `${place.factCount} fait${place.factCount > 1 ? 's' : ''}` : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <EntryRow
              onPress={() => router.push(`/places/${place.id}`)}
              leading={<Icon name="place" size={20} color={theme.colors.inkSecondary} />}
            >
              <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {place.name}
              </Text>
              {meta || place.origin === 'ai' ? (
                <View style={styles.metaRow}>
                  {meta ? (
                    <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
                      {meta}
                    </Text>
                  ) : null}
                  {place.origin === 'ai' ? <AiBadge /> : null}
                </View>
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
