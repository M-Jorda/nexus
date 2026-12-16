import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { LIVED_DAY_ENDS_HOUR, livedDayKey } from '../../lib/format';
import { getJournalEntry } from '../../offline/journal-repo';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { L } from '../../i18n';

const FROM_HOUR = 19;

// Mel, 2026-10-06 — the journal's evening door on the Accueil: from 19:00,
// while today's page is empty; gone once written. No notification (Mel's
// wish).
export function JournalEveningBanner() {
  const theme = useTheme();
  const router = useRouter();
  // The day lived: until 05:00, still the evening's page (2026-10-10).
  const today = livedDayKey();
  const hour = new Date().getHours();
  const evening = hour >= FROM_HOUR || hour < LIVED_DAY_ENDS_HOUR;
  const { data: page, isLoading } = useQuery({
    queryKey: ['journal', 'entry', today],
    queryFn: () => getJournalEntry(today),
    enabled: evening,
  });
  const written = !!page && (!!page.content.trim() || !!page.answers?.some((item) => item.answer.trim()));
  if (!evening || isLoading || written) return null;
  return (
    <Pressable
      accessibilityRole="button"
      style={[styles.banner, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.accent }]}
      onPress={() => router.push({ pathname: '/journal/[date]', params: { date: today } })}
    >
      <Icon name="write" size={20} color={theme.colors.accentText} />
      <View style={styles.texts}>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().accueil.evening.title}</Text>
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().accueil.evening.hint}</Text>
      </View>
      <Icon name="chevronRight" size={18} color={theme.colors.accentText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: 16, padding: 14 },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '700' },
  hint: { fontSize: 13 },
});
