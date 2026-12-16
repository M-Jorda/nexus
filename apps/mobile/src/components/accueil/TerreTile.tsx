import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { PracticeSocle } from '@nexus/types';
import { usePractice, useRemoveSocle, useToggleSocle } from '../../hooks/useVoies';
import { LIVED_DAY_ENDS_HOUR } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { Icon, type IconName } from '../ui/Icon';
import { PrincipleAnswer } from './PrincipleAnswer';
import { SocleSheet } from './SocleSheet';
import { Tile } from './Tile';
import { L } from '../../i18n';
import { formatNumber } from '../../i18n/format';

// Epic 21 — La Voie, la Terre (Musashi): the day's socles, checked by hand
// or by themselves (steps, a workout), the streak of complete days, the
// principle of the day and, from 18:00, the evening examen. Required socles
// make the full day; secondary ones (Mel, 2026-09-27) count on their own —
// a long press moves one between the two, or removes it.
const EXAMEN_FROM_HOUR = 18;

function socleIcon(socle: PracticeSocle): IconName {
  if (socle.autoRule === 'steps') return 'footprints';
  if (socle.autoRule === 'workout') return 'dumbbell';
  return socle.done ? 'checkSquare' : 'square';
}

function progressLabel(socle: PracticeSocle): string | null {
  // Eau: two missed days → the minimal version keeps the chain going.
  if (socle.struggling && !socle.done && socle.minimal) {
    return L().accueil.terre.minimal(socle.minimal);
  }
  // Mel, 2026-10-10: N times a week — this week's count.
  if (socle.week) {
    return L().accueil.terre.thisWeek(socle.week.done, socle.week.target);
  }
  if (socle.progress) {
    return `${formatNumber(socle.progress.value, 0)} / ${formatNumber(socle.progress.goal, 0)}`;
  }
  return socle.autoRule === 'workout' && !socle.done ? L().accueil.terre.autoWorkout : null;
}

export function TerreTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data: practice } = usePractice();
  const toggle = useToggleSocle();
  const removeSocle = useRemoveSocle();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<PracticeSocle | null>(null);

  if (!practice) {
    return null;
  }
  const required = practice.socles.filter((socle) => socle.required);
  const secondary = practice.socles.filter((socle) => !socle.required);
  const doneCount = required.filter((socle) => socle.done).length;
  const hour = new Date().getHours();
  // Until 05:00 the day isn't over (Mel, 2026-10-10).
  const evening = hour >= EXAMEN_FROM_HOUR || hour < LIVED_DAY_ENDS_HOUR;
  const streak = practice.fullDaysStreak;

  const failed = () => Alert.alert(L().common.error, L().accueil.terre.editFailed);

  function manage(socle: PracticeSocle): void {
    Alert.alert(socle.name, socle.required ? L().accueil.terre.required : L().accueil.terre.secondary, [
      { text: L().common.cancel, style: 'cancel' },
      // Mel, 2026-10-10: its name, required or not, how many times a week.
      { text: L().accueil.terre.edit, onPress: () => setEditing(socle) },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () =>
          Alert.alert(L().accueil.terre.deleteTitle(socle.name), L().accueil.terre.deleteBody, [
            { text: L().common.cancel, style: 'cancel' },
            {
              text: L().common.delete,
              style: 'destructive',
              onPress: () => removeSocle.mutate(socle.habitId, { onError: failed }),
            },
          ]),
      },
    ]);
  }

  function renderSocle(socle: PracticeSocle) {
    const meta = progressLabel(socle);
    const minimal = socle.struggling && !socle.done && socle.minimal !== null;
    return (
      <View key={socle.habitId} style={styles.rowWrap}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: socle.done }}
          accessibilityLabel={`${socle.name}${meta ? `, ${meta}` : ''}${socle.streak > 0 ? `, ${L().accueil.terre.streak(socle.streak, socle.week !== null && socle.week !== undefined)}` : ''}`}
          accessibilityHint={L().accueil.terre.hint}
          style={styles.row}
          onPress={() => toggle.mutate({ habitId: socle.habitId, done: !socle.done })}
          onLongPress={() => manage(socle)}
        >
          <Icon
            name={socleIcon(socle)}
            size={22}
            color={socle.done ? theme.colors.accent : theme.colors.inkSecondary}
          />
          <View style={styles.rowText}>
            <Text
              style={[
                styles.name,
                { color: socle.done ? theme.colors.inkSecondary : theme.colors.inkPrimary },
                socle.done ? styles.nameDone : null,
              ]}
              numberOfLines={1}
            >
              {socle.name}
            </Text>
            {meta ? (
              <Text style={[styles.meta, { color: minimal ? theme.colors.accentText : theme.colors.inkSecondary }]}>
                {meta}
              </Text>
            ) : null}
          </View>
          {socle.streak > 0 ? (
            <Text style={[styles.rowStreak, { color: theme.colors.inkSecondary }]}>
              {socle.streak} {socle.week ? 'sem' : 'j'}
            </Text>
          ) : null}
          {socle.autoRule && socle.done ? <Icon name="check" size={18} color={theme.colors.accent} /> : null}
        </Pressable>
      </View>
    );
  }

  return (
    <Tile
      label={L().accueil.terre.title}
      right={
        <Text style={[styles.streak, { color: theme.colors.accentText }]}>
          {streak > 0 ? L().accueil.terre.fullDays(streak) : `${doneCount}/${required.length}`}
        </Text>
      }
      accessibilityLabel={L().accueil.terre.spoken(doneCount, required.length, streak, practice.principle.title)}
    >
      <View style={styles.body}>
        <View>
          <Text style={[styles.principle, { color: theme.colors.inkPrimary }]}>
            {practice.principle.number}. {practice.principle.title}
          </Text>
          <Text style={[styles.question, { color: theme.colors.inkSecondary }]}>{practice.principle.question}</Text>
          <PrincipleAnswer principle={practice.principle} />
        </View>

        {required.map(renderSocle)}

        {secondary.length > 0 ? (
          <>
            <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().accueil.terre.secondaries}</Text>
            {secondary.map(renderSocle)}
          </>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().accueil.terre.add}
          style={styles.add}
          onPress={() => setAdding(true)}
        >
          <Icon name="plus" size={18} color={theme.colors.accentText} />
          <Text style={[styles.addText, { color: theme.colors.accentText }]}>{L().accueil.terre.add}</Text>
        </Pressable>

        {practice.examenDone ? (
          <View style={styles.examenDone}>
            <Icon name="check" size={16} color={theme.colors.accent} />
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().accueil.terre.examenDone}</Text>
          </View>
        ) : evening ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().accueil.terre.doExamen}
            style={[styles.examen, { backgroundColor: theme.colors.accent }]}
            onPress={() => router.push('/examen')}
          >
            <Icon name="mic" size={18} color={theme.colors.accentForeground} />
            <Text style={[styles.examenText, { color: theme.colors.accentForeground }]}>
              {L().accueil.terre.examen}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <SocleSheet open={adding} onClose={() => setAdding(false)} />
      <SocleSheet open={editing !== null} socle={editing} onClose={() => setEditing(null)} />
    </Tile>
  );
}

const styles = StyleSheet.create({
  body: { gap: 6, marginTop: 4 },
  streak: { fontSize: 13, fontWeight: '700' },
  principle: { fontSize: 15, fontWeight: '700' },
  question: { fontSize: 13, fontStyle: 'italic', marginTop: 2, marginBottom: 4 },
  rowWrap: { flexDirection: 'row', alignItems: 'center' },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  rowText: { flex: 1 },
  name: { fontSize: 15 },
  nameDone: { textDecorationLine: 'line-through' },
  meta: { fontSize: 12, marginTop: 1 },
  rowStreak: { fontSize: 12, fontVariant: ['tabular-nums'] },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase', marginTop: 6 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  addText: { fontSize: 14, fontWeight: '600' },
  examen: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: 22,
    marginTop: 6,
  },
  examenText: { fontSize: 15, fontWeight: '700' },
  examenDone: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
});
