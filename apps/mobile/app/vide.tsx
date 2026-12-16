import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import type { PruneAction, PruneItem } from '@nexus/types';
import { MemoireOffline } from '../src/components/memoire/MemoireBits';
import { usePrune, useVoid } from '../src/hooks/useVoies';
import { localDayKey, nextRetreatLabel } from '../src/lib/void-day';
import { useReminderPrefsStore } from '../src/store/reminder-prefs.store';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';

const RING_KEYS = ['earth', 'water', 'fire', 'wind', 'void'] as const;

// Read when shown, in the language in use.
const actions = (type: PruneItem['type']): Array<{ action: PruneAction; label: string }> => {
  const t = L().cap.pause;
  return type === 'socle'
    ? [
        { action: 'archive', label: t.archive },
        { action: 'keep', label: t.keep },
      ]
    : [
        { action: 'done', label: t.done },
        { action: 'delete', label: t.delete },
        { action: 'keep', label: t.keep },
      ];
};

// Epic 25 — La Voie, le Vide: the day of the Void (no notification today),
// the monthly retreat linking the four rings, and what to let go — each
// suggestion is Mel's call.
export default function VideScreen() {
  const theme = useTheme();
  const { data, isLoading, isError } = useVoid();
  const prune = usePrune();
  const voidDay = useReminderPrefsStore((state) => state.prefs.voidDay);
  const setPrefs = useReminderPrefsStore((state) => state.set);
  const today = localDayKey();

  if (isLoading) return null;
  if (!data) return isError ? <MemoireOffline /> : null;
  const { retreat } = data;

  const section = (label: string) => (
    <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{label}</Text>
  );
  const act = (item: PruneItem, action: PruneAction) => {
    const run = () => prune.mutate({ type: item.type, id: item.id, action });
    if (action === 'delete' || action === 'archive') {
      Alert.alert(action === 'delete' ? L().cap.pause.deleteTask : L().cap.pause.archiveSocle, item.title, [
        { text: L().common.cancel, style: 'cancel' },
        {
          text: action === 'delete' ? L().cap.pause.delete : L().cap.pause.archive,
          style: 'destructive',
          onPress: run,
        },
      ]);
    } else {
      run();
    }
  };

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: L().cap.pause.title }} />

      <View
        style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
      >
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: theme.colors.inkPrimary }]}>{L().cap.pause.day}</Text>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().cap.pause.dayHint}</Text>
          </View>
          <Switch
            accessibilityLabel={L().cap.pause.dayLabel}
            value={voidDay === today}
            onValueChange={(value) => void setPrefs({ voidDay: value ? today : null })}
            trackColor={{ true: theme.colors.accent }}
          />
        </View>
      </View>

      {section(L().cap.pause.retreat)}
      {retreat ? (
        <View
          style={[
            styles.card,
            { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
          ]}
        >
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{retreat.title}</Text>
          {RING_KEYS.map((ring) => (
            <View key={ring}>
              {section(L().cap.pause.rings[ring])}
              <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{retreat[ring]}</Text>
            </View>
          ))}
          {section(L().cap.pause.letGoTitle)}
          <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{retreat.letGo}</Text>
          <Text style={[styles.intention, { color: theme.colors.accentText }]}>{retreat.intention}</Text>
        </View>
      ) : (
        <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>
          {L().cap.pause.firstRetreat(nextRetreatLabel())}
        </Text>
      )}

      {section(L().cap.pause.letGo)}
      {data.prune.length === 0 ? (
        <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{L().cap.pause.nothing}</Text>
      ) : (
        data.prune.map((item) => (
          <View
            key={`${item.type}:${item.id}`}
            style={[styles.item, { borderBottomColor: theme.colors.borderHairline }]}
          >
            <Text style={[styles.rowTitle, { color: theme.colors.inkPrimary }]}>
              {item.type === 'socle' ? L().cap.pause.socle : ''}
              {item.title}
            </Text>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{item.reason}</Text>
            <View style={styles.actions}>
              {actions(item.type).map(({ action, label }) => (
                <Pressable
                  key={action}
                  accessibilityRole="button"
                  accessibilityLabel={L().cap.pause.action(label, item.title)}
                  disabled={prune.isPending}
                  onPress={() => act(item, action)}
                  style={[styles.action, { borderColor: theme.colors.borderHairline }]}
                >
                  <Text
                    style={[
                      styles.actionText,
                      {
                        color:
                          action === 'delete' || action === 'archive' ? theme.colors.danger : theme.colors.inkPrimary,
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 48 },
  card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  title: { fontSize: 20, fontWeight: '800' },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 12 },
  body: { fontSize: 15, lineHeight: 21 },
  intention: { fontSize: 16, fontWeight: '700', marginTop: 12 },
  rowTitle: { fontSize: 16, fontWeight: '600' },
  meta: { fontSize: 13 },
  item: { paddingVertical: 12, borderBottomWidth: 1, gap: 4 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  action: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  actionText: { fontSize: 14, fontWeight: '600' },
});
