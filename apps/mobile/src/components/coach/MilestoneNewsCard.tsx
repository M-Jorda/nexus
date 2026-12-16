import { StyleSheet, Text, View } from 'react-native';
import { useMe } from '../../hooks/useUser';
import { useWeightLogs } from '../../hooks/useWeight';
import { todayDateKey } from '../../lib/format';
import { milestoneNews } from '../../lib/milestone-news';
import { effectiveGoals } from '../../lib/weight-goals';
import { useTheme } from '../../theme/useTheme';

// Mel, 2026-10-10 — the weight milestones on the coach's page: reached (a
// major one with its reward), holding, or slipping. Read on the phone: shown
// away from the PC too.
export function MilestoneNewsCard() {
  const theme = useTheme();
  const { data: me } = useMe();
  const { data: logs } = useWeightLogs();
  const news = milestoneNews(effectiveGoals(me?.personalInfo), logs ?? [], todayDateKey());
  if (news.length === 0) return null;
  return (
    <>
      {news.map((item) => {
        const tone =
          item.kind === 'slipped' ? theme.colors.warning : item.major ? theme.colors.accent : theme.colors.successText;
        return (
          <View
            key={`${item.kind}-${item.goalKg}`}
            style={[
              styles.card,
              {
                backgroundColor: theme.colors.surfaceRaised,
                borderColor: tone,
                borderWidth: item.major && item.kind === 'reached' ? 2 : 1,
              },
            ]}
          >
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{item.title}</Text>
            <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{item.body}</Text>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, padding: 16, gap: 6 },
  title: { fontSize: 18, fontWeight: '800' },
  body: { fontSize: 15, lineHeight: 21 },
});
