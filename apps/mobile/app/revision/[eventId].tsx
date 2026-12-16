import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { MemoireOffline } from '../../src/components/memoire/MemoireBits';
import { EntryRow } from '../../src/components/ui/EntryRow';
import { useMarkReviewed, useRevision, useSetEventKind } from '../../src/hooks/useMemoire';
import { shortDate } from '../../src/lib/applications';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Story 18.4 (FR-39): what to revise before an interview or a code
// correction — opened from the 18:00 notification the day before, or from
// the Accueil tile.
export default function RevisionScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const { data: revision, isLoading, isError } = useRevision(eventId ?? '');
  const setKind = useSetEventKind();
  const markReviewed = useMarkReviewed();

  if (isLoading) {
    return null;
  }
  if (!revision) {
    return isError ? (
      <View style={styles.missing}>
        <Stack.Screen options={{ title: L().savoir.more.revision }} />
        <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>
          Rien à réviser pour cet événement (il n'est plus compté comme un entretien ou une correction).
        </Text>
      </View>
    ) : (
      <MemoireOffline />
    );
  }

  const { event, items } = revision;

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{ title: event.kind === 'interview' ? L().savoir.more.beforeInterview : L().savoir.more.beforeReview }}
      />
      <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{event.title}</Text>
      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
        {shortDate(event.date)}
        {event.startTime ? L().savoir.more.at(event.startTime) : ''}
      </Text>

      <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>
        {L().savoir.more.toReview(items.length)}
      </Text>
      {items.length === 0 ? (
        <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>
          {L().savoir.more.nothingYet(event.kind === 'interview')}
        </Text>
      ) : (
        items.map((card) => (
          <EntryRow
            key={card.id}
            onPress={() => router.push(`/cards/${card.id}`)}
            aside={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={L().savoir.more.markReviewed(card.title)}
                style={styles.reviewed}
                onPress={() => markReviewed.mutate(card.id)}
              >
                <Text style={[styles.reviewedText, { color: theme.colors.accentText }]}>
                  {L().savoir.more.reviewed}
                </Text>
              </Pressable>
            }
          >
            <Text style={[styles.body, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
              {card.title}
            </Text>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
              {card.kind === 'stumble' && card.fix ? `Solution : ${card.fix}` : card.body}
            </Text>
          </EntryRow>
        ))
      )}

      <Pressable
        accessibilityRole="button"
        style={styles.link}
        onPress={() => {
          // Sent when the PC answers (useMemoire.ts).
          setKind.mutate({ eventId: event.eventId, kind: null });
          router.back();
        }}
      >
        <Text style={[styles.linkText, { color: theme.colors.inkSecondary }]}>
          {L().savoir.more.notThis(event.kind === 'interview')}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 48 },
  missing: { flex: 1, padding: 24, justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
  body: { fontSize: 15 },
  meta: { fontSize: 12 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 12 },
  reviewed: { minWidth: 64, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  reviewedText: { fontSize: 14, fontWeight: '600' },
  link: { minHeight: 48, justifyContent: 'center', marginTop: 8 },
  linkText: { fontSize: 14 },
});
