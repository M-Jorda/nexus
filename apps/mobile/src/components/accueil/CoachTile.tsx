import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useCoach, useDismissCoachAlert } from '../../hooks/useMemoire';
import { useTheme } from '../../theme/useTheme';
import { Tile } from './Tile';
import { L } from '../../i18n';

// Epic 20 (FR-44 … FR-46): the coach on Accueil — this week's review and the
// active alerts ("OK" dismisses one). Hidden when there is nothing.
export function CoachTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data: coach } = useCoach();
  const dismiss = useDismissCoachAlert();

  const review = coach?.review ?? null;
  const alerts = (coach?.alerts ?? []).slice(0, 2);
  if (!review && alerts.length === 0) {
    return null;
  }

  return (
    <Tile
      label="Coach"
      accessibilityLabel={[
        'Coach.',
        review ? `${review.title}. ${review.motivation}` : null,
        ...alerts.map((alert) => `${alert.title}. ${alert.body}`),
      ]
        .filter(Boolean)
        .join(' ')}
      onPress={() => router.push('/coach')}
      accessibilityActions={alerts.map((alert, index) => ({
        name: `ok-${index}`,
        label: L().accueil.coachTile.dismiss(alert.title),
      }))}
      onAccessibilityAction={(event) => {
        const alert = alerts[Number(event.nativeEvent.actionName.slice(3))];
        if (alert) dismiss.mutate(alert.id);
      }}
    >
      <View style={styles.body}>
        {review ? (
          <View>
            <Text style={[styles.reviewTitle, { color: theme.colors.accentText }]} numberOfLines={1}>
              {review.title}
            </Text>
            <Text style={[styles.text, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
              {review.motivation}
            </Text>
          </View>
        ) : null}
        {alerts.map((alert) => (
          <View key={alert.id} style={styles.alert}>
            <Pressable
              style={styles.alertText}
              onPress={() =>
                router.push(
                  alert.kind === 'battle' ? '/battle' : alert.sourceNoteId ? `/notes/${alert.sourceNoteId}` : '/coach',
                )
              }
            >
              <Text style={[styles.alertTitle, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {alert.title}
              </Text>
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
                {alert.body}
              </Text>
            </Pressable>
            <Pressable style={styles.ok} hitSlop={6} onPress={() => dismiss.mutate(alert.id)}>
              <Text style={[styles.okText, { color: theme.colors.accentText }]}>OK</Text>
            </Pressable>
          </View>
        ))}
      </View>
    </Tile>
  );
}

const styles = StyleSheet.create({
  body: { gap: 10, marginTop: 4 },
  reviewTitle: { fontSize: 15, fontWeight: '700' },
  text: { fontSize: 14, marginTop: 2 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  alertText: { flex: 1 },
  alertTitle: { fontSize: 14, fontWeight: '600' },
  meta: { fontSize: 12, marginTop: 1 },
  ok: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  okText: { fontSize: 14, fontWeight: '700' },
});
