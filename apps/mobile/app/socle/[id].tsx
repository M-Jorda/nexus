import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { EmptyState, MemoireOffline } from '../../src/components/memoire/MemoireBits';
import { Icon } from '../../src/components/ui/Icon';
import { useCards } from '../../src/hooks/useMemoire';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Epic 22 (Eau): what Mel learnt for one socle (chess openings, crochet
// stitches…), newest first, and a button to dictate the next one.
export default function SocleScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { data: cards, isLoading, isError } = useCards({ habitId: id ?? '' });

  if (isLoading) return null;
  if (!cards) return isError ? <MemoireOffline /> : null;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
      <Stack.Screen options={{ title: name ?? L().cap.vent.socle }} />
      <FlatList
        data={cards}
        keyExtractor={(card) => card.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<EmptyState text={L().cap.vent.socleEmpty} />}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            style={[styles.row, { borderBottomColor: theme.colors.borderHairline }]}
            onPress={() => router.push(`/cards/${item.id}`)}
          >
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{item.title}</Text>
            <Text style={[styles.body, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
              {item.body}
            </Text>
          </Pressable>
        )}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().cap.vent.socleDictate}
        style={[styles.dictate, { backgroundColor: theme.colors.accent }]}
        onPress={() => router.push({ pathname: '/dictate', params: { mode: 'learn', habitId: id, name: name ?? '' } })}
      >
        <Icon name="mic" size={20} color={theme.colors.accentForeground} />
        <Text style={[styles.dictateText, { color: theme.colors.accentForeground }]}>{L().cap.vent.learned}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { padding: 16, paddingBottom: 96 },
  row: { paddingVertical: 12, borderBottomWidth: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '600' },
  body: { fontSize: 14 },
  dictate: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    minHeight: 52,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dictateText: { fontSize: 16, fontWeight: '700' },
});
