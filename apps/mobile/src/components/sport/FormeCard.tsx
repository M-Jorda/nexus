import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useActivityDays } from '../../hooks/useWeight';
import { restingHeart, recoveryNights } from '../../lib/sport-insights';
import { todayDateKey } from '../../lib/format';
import { addDaysKey } from '../../lib/week';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const hours = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;

// Mel, 2026-11-02 — Récup and Progrès left the tabs, rarely opened: last
// night and the resting heart rate on one line; both stay a tap away.
export function FormeCard() {
  const theme = useTheme();
  const router = useRouter();
  const today = todayDateKey();
  const { data: days = [] } = useActivityDays(addDaysKey(today, -34), today);
  const night = useMemo(() => recoveryNights(days, today).nights.at(-1)?.minutes ?? null, [days, today]);
  const heart = useMemo(() => restingHeart(days, today), [days, today]);
  const parts = [
    night !== null ? L().sport.bits.night(hours(night)) : null,
    heart.latest !== null ? L().sport.bits.resting(heart.latest, heart.raised) : null,
  ].filter(Boolean);

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().sport.bits.form(parts.join(', '))}
        style={styles.link}
        onPress={() => router.push({ pathname: '/sport', params: { tab: 'recuperation', n: String(Date.now()) } })}
      >
        <Icon name="heart" size={14} color={heart.raised ? theme.colors.warningText : theme.colors.inkSecondary} />
        <Text numberOfLines={1} style={[styles.text, { color: theme.colors.inkSecondary }]}>
          {parts.length > 0 ? parts.join(' · ') : L().sport.bits.recovery}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().sport.bits.seeRecords}
        style={styles.link}
        onPress={() => router.push({ pathname: '/sport', params: { tab: 'progression', n: String(Date.now()) } })}
      >
        <Icon name="chart" size={14} color={theme.colors.inkSecondary} />
        <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().sport.bits.recordsShort}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginHorizontal: 16, marginBottom: 8 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, flexShrink: 1 },
  text: { fontSize: 12, fontWeight: '500', flexShrink: 1 },
});
