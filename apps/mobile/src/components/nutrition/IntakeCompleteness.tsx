import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useEnergyEstimate } from '../../hooks/useWeight';
import { useMe, useUpdatePersonalInfo } from '../../hooks/useUser';
import { addDaysKey } from '../../lib/week';
import { todayDateKey } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const KEPT_DAYS = 120;

// Mel, 2026-10-04 — a past day with too few calories logged (meals
// forgotten) is left out of the calculations; Mel can say otherwise either
// way, or go back to the automatic rule.
export function IntakeCompleteness({ date }: { date: string }) {
  const theme = useTheme();
  const { data: estimate } = useEnergyEstimate({ enabled: true });
  const { data: me } = useMe();
  const update = useUpdatePersonalInfo();
  const today = todayDateKey();
  const day = estimate?.days.find((item) => item.date === date);
  if (date >= today || !day || day.intakeKcal === null) return null;

  const overrides = me?.personalInfo?.intakeOverrides ?? {};
  const override = overrides[date];
  function set(value: boolean | null): void {
    const oldest = addDaysKey(today, -KEPT_DAYS);
    const next = Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== date && key >= oldest));
    if (value !== null) next[date] = value;
    update.mutate({ intakeOverrides: next });
  }

  if (!day.incomplete) {
    return (
      <View style={styles.row}>
        <Pressable accessibilityRole="button" style={styles.link} onPress={() => set(false)}>
          <Text style={[styles.small, { color: theme.colors.inkSecondary }]}>
            {L().repas.completeness.markIncomplete}
          </Text>
        </Pressable>
        {override === true ? (
          <Pressable accessibilityRole="button" style={styles.link} onPress={() => set(null)}>
            <Text style={[styles.small, { color: theme.colors.accentText }]}>{L().repas.completeness.automatic}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  return (
    <View
      style={[styles.banner, { backgroundColor: theme.colors.warningSurface, borderColor: theme.colors.warningBorder }]}
    >
      <Text style={[styles.text, { color: theme.colors.warningText }]}>
        {L().repas.completeness.incomplete(override === false)}
      </Text>
      <View style={styles.inner}>
        <Pressable accessibilityRole="button" style={styles.link} onPress={() => set(true)}>
          <Text style={[styles.small, { color: theme.colors.accentText, fontWeight: '600' }]}>
            {L().repas.completeness.wasComplete}
          </Text>
        </Pressable>
        {override === false ? (
          <Pressable accessibilityRole="button" style={styles.link} onPress={() => set(null)}>
            <Text style={[styles.small, { color: theme.colors.accentText }]}>{L().repas.completeness.automatic}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { marginHorizontal: 16, marginBottom: 8, padding: 10, borderRadius: 12, borderWidth: 1, gap: 2 },
  text: { fontSize: 13 },
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, marginHorizontal: 16 },
  inner: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  link: { minHeight: 36, justifyContent: 'center' },
  small: { fontSize: 12 },
});
