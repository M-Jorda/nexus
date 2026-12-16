import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useOuting, useRequestRoute } from '../../src/hooks/useOutings';
import { RouteMap } from '../../src/components/outings/RouteMap';
import { OUTING_LABEL, formatDuration, formatKm, formatPace, outingSeconds, outingWhen } from '../../src/lib/outings';
import { formatNumber } from '../../src/lib/display';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Mel, 2026-09-30 — one outing: its map, then what the watch measured.
export default function OutingScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: outing, isLoading } = useOuting(id ?? '');
  const requestRoute = useRequestRoute();
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };

  if (isLoading) return null;
  if (!outing) {
    return (
      <View style={styles.center}>
        <Text style={soft}>{L().sport.outing.notFound}</Text>
      </View>
    );
  }

  const facts: Array<[string, string]> = [
    [L().sport.outing.duration, formatDuration(outingSeconds(outing))],
    ...(outing.distanceM ? ([[L().sport.outing.distance, formatKm(outing.distanceM)]] as Array<[string, string]>) : []),
    ...(formatPace(outing)
      ? ([
          [
            outing.kind === 'bike' || outing.kind === 'swim' ? L().sport.outing.speed : L().sport.outing.pace,
            formatPace(outing)!,
          ],
        ] as Array<[string, string]>)
      : []),
    ...(outing.elevationM
      ? ([[L().sport.outing.elevation, `+${formatNumber(outing.elevationM)} m`]] as Array<[string, string]>)
      : []),
    ...(outing.avgHeartRate
      ? ([
          [
            L().sport.outing.heartRate,
            L().sport.outing.heartRateValue(outing.avgHeartRate, String(outing.maxHeartRate ?? '—')),
          ],
        ] as Array<[string, string]>)
      : []),
    ...(outing.steps ? ([[L().sport.outing.steps, formatNumber(outing.steps)]] as Array<[string, string]>) : []),
    ...(outing.activeKcal
      ? ([[L().sport.outing.calories, L().sport.outing.kcal(formatNumber(outing.activeKcal))]] as Array<
          [string, string]
        >)
      : []),
  ];

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: outing.title || OUTING_LABEL[outing.kind] }} />
      <Text style={[styles.when, soft]}>{outingWhen(outing)}</Text>
      {outing.route && outing.route.length > 1 ? (
        <RouteMap routes={[outing.route]} height={300} />
      ) : (
        <View style={[styles.noRoute, { borderColor: theme.colors.borderHairline }]}>
          <Text style={[styles.body, soft]}>
            {requestRoute.data === false ? L().sport.outing.noRoute : L().sport.outing.askRoute}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={requestRoute.isPending}
            style={[styles.button, { backgroundColor: theme.colors.accent }, requestRoute.isPending && styles.disabled]}
            onPress={() => requestRoute.mutate(outing.id)}
          >
            <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>
              {requestRoute.isPending ? L().sport.outing.reading : L().sport.outing.showRoute}
            </Text>
          </Pressable>
        </View>
      )}
      <View style={styles.facts}>
        {facts.map(([label, value]) => (
          <View key={label} style={[styles.fact, { borderBottomColor: theme.colors.borderHairline }]}>
            <Text style={[styles.label, soft]}>{label}</Text>
            <Text style={[styles.value, ink]}>{value}</Text>
          </View>
        ))}
      </View>
      {outing.source ? <Text style={[styles.source, soft]}>Source : {outing.source}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  when: { fontSize: 13 },
  noRoute: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 12, alignItems: 'center' },
  body: { fontSize: 14, textAlign: 'center' },
  button: { minHeight: 44, borderRadius: 22, paddingHorizontal: 20, justifyContent: 'center' },
  buttonText: { fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.6 },
  facts: { marginTop: 4 },
  fact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  label: { fontSize: 14 },
  value: { fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  source: { fontSize: 11, marginTop: 8 },
});
