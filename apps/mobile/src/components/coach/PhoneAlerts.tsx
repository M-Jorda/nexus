import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CoachAlert } from '@nexus/types';
import { dismissPhoneAlert, phoneAlerts } from '../../ai/coach-alerts-here';
import { todayDateKey } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-12 — the coach's alerts away from the PC: the trends the
// phone found, worded by Gemini (ai/coach-alerts-here.ts); « OK » sets one
// aside, here and on the PC once it is back.
export function PhoneAlerts() {
  const theme = useTheme();
  const [alerts, setAlerts] = useState<CoachAlert[]>([]);

  useEffect(() => {
    void phoneAlerts(todayDateKey()).then(setAlerts);
  }, []);

  async function dismiss(id: string): Promise<void> {
    setAlerts((current) => current.filter((alert) => alert.id !== id));
    await dismissPhoneAlert(id);
  }

  return (
    <View>
      <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().coach.alerts}</Text>
      {alerts.length === 0 ? (
        <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{L().coach.nothing}</Text>
      ) : (
        alerts.map((alert) => (
          <View key={alert.id} style={[styles.alert, { borderBottomColor: theme.colors.borderHairline }]}>
            <View style={styles.flex}>
              <Text style={[styles.alertTitle, { color: theme.colors.inkPrimary }]}>{alert.title}</Text>
              <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{alert.body}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().coach.dismiss(alert.title)}
              style={styles.ok}
              onPress={() => void dismiss(alert.id)}
            >
              <Text style={[styles.okText, { color: theme.colors.accentText }]}>{L().common.ok}</Text>
            </Pressable>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 12 },
  body: { fontSize: 15, lineHeight: 21 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: 1 },
  flex: { flex: 1 },
  alertTitle: { fontSize: 15, fontWeight: '600' },
  ok: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  okText: { fontSize: 15, fontWeight: '700' },
});
