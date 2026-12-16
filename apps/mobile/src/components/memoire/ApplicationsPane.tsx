import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { JobApplication } from '@nexus/types';
import { useApplications } from '../../hooks/useMemoire';
import { STATUS_LABEL, shortDate } from '../../lib/applications';
import { localDateKey } from '../../lib/memoire';
import { EntryRow } from '../ui/EntryRow';
import { useTheme } from '../../theme/useTheme';
import { AddRow, AiBadge, EmptyState, MemoireOffline } from './MemoireBits';
import { L } from '../../i18n';

function nextInterview(application: JobApplication): string | null {
  const today = localDateKey(new Date());
  return (
    application.interviews.map((i) => i.date).find((date): date is string => date !== null && date >= today) ?? null
  );
}

// Mémoire → Emplois (Story 18.3, FR-37): job applications, newest activity
// first, with their status and next interview.
export function ApplicationsPane() {
  const theme = useTheme();
  const router = useRouter();
  const { data: applications, isError, refetch, isRefetching } = useApplications();

  if (!applications && isError) {
    return <MemoireOffline />;
  }

  return (
    <View style={styles.container}>
      <AddRow label={L().memoire.applications.new} onPress={() => router.push('/applications/edit')} />
      <FlatList
        contentContainerStyle={styles.listContent}
        data={applications ?? []}
        keyExtractor={(application) => application.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        ListEmptyComponent={<EmptyState text={L().memoire.applications.empty} />}
        renderItem={({ item }) => {
          const next = nextInterview(item);
          const meta = [
            STATUS_LABEL[item.status],
            next ? L().memoire.applications.interview(shortDate(next)) : null,
            item.cards.length > 0 ? L().memoire.applications.toReview(item.cards.length) : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <EntryRow onPress={() => router.push(`/applications/${item.id}`)}>
              <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {item.company}
                {item.role ? ` — ${item.role}` : ''}
              </Text>
              <View style={styles.metaRow}>
                <Text
                  style={[
                    styles.meta,
                    { color: item.status === 'rejected' ? theme.colors.inkDisabled : theme.colors.inkSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {meta}
                </Text>
                {item.origin === 'ai' ? <AiBadge /> : null}
              </View>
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
