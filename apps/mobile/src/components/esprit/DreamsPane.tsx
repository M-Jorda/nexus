import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useDreamsList } from '../../hooks/useDreams';
import { formatEntryTimestamp } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { ComposeField } from './ComposeField';
import { EntryList } from './EntryList';
import { L } from '../../i18n';

// Esprit → Rêves (Story 15.2): the dreams list from the former Capture tab.
export function DreamsPane() {
  const theme = useTheme();
  const router = useRouter();
  const query = useDreamsList();
  const newDream = () => router.push('/dreams/new');

  return (
    <View style={styles.container}>
      <ComposeField
        placeholder={L().notes.dreams.new}
        icon="write"
        iconLabel={L().notes.dreams.write}
        onPress={newDream}
      />
      <EntryList
        query={query}
        href={(dream) => `/dreams/${dream.id}`}
        emptyText={L().notes.dreams.empty}
        ctaLabel={L().notes.dreams.newCta}
        onCta={newDream}
      >
        {(dream) => (
          <>
            <Text style={[styles.content, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
              {dream.title ?? dream.narrative.split('\n')[0]}
            </Text>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
              {formatEntryTimestamp(dream.createdAt)}
              {dream.clarityRating != null
                ? L().notes.dreams.clarity(`${'●'.repeat(dream.clarityRating)}${'○'.repeat(5 - dream.clarityRating)}`)
                : ''}
            </Text>
          </>
        )}
      </EntryList>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { fontSize: 15 },
  meta: { fontSize: 12, marginTop: 2 },
});
