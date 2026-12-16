import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useWeightLogs } from '../../hooks/useWeight';
import { useNotesList } from '../../hooks/useNotes';
import { useLearningToday } from '../../hooks/useLearning';
import { addDaysKey } from '../../lib/week';
import { SPACE_TABS, type Space } from '../../lib/space-prefs';
import { useSpaceStore } from '../../store/space.store';
import { colorsFor, useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { weightNumber, weightUnit } from '../../lib/units';

const kg = (value: number) => weightNumber(value, 1);

// Mel, 2026-10-10 — « sur l'accueil les infos des 2 NEXUS avec leurs
// couleurs »: one door per world, each in its own colors whatever the world
// shown; a tap goes there.
export function WorldCards() {
  const theme = useTheme();
  const router = useRouter();
  const setSpace = useSpaceStore((s) => s.setSpace);
  const { data: logs = [] } = useWeightLogs();
  const { data: notes = [] } = useNotesList();
  const { data: today } = useLearningToday();

  const last = logs[logs.length - 1];
  const before = last ? [...logs].reverse().find((log) => log.date <= addDaysKey(last.date, -7)) : undefined;
  const delta = last && before ? last.weightKg - before.weightKg : null;
  const toRead = notes.filter((note) => note.importance === 'high' && !note.archivedAt).length;
  const lesson = today?.lesson && today.lesson.familiarity === null ? today.lesson : null;

  function open(space: Space): void {
    setSpace(space);
    router.navigate(`/${SPACE_TABS[space][0]}` as never);
  }

  function card(space: Space, eyebrow: string, big: string, lines: string[]) {
    const colors = colorsFor(space, theme.scheme);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${eyebrow}. ${big}. ${lines.join('. ')}`}
        style={[styles.card, { backgroundColor: colors.surfaceRaised, borderColor: colors.accent }]}
        onPress={() => open(space)}
      >
        <Text style={[styles.eyebrow, { color: colors.accentText }]}>{eyebrow}</Text>
        <Text style={[styles.big, { color: colors.inkPrimary }, space === 'esprit' && styles.serif]} numberOfLines={2}>
          {big}
        </Text>
        {lines.map((line) => (
          <Text key={line} style={[styles.line, { color: colors.inkSecondary }]} numberOfLines={2}>
            {line}
          </Text>
        ))}
      </Pressable>
    );
  }

  return (
    <View style={styles.row}>
      {card(
        'corps',
        L().accueil.worlds.body,
        last ? `${kg(last.weightKg)} ${weightUnit()}` : L().accueil.worlds.noWeighIn,
        [
          delta !== null
            ? L().accueil.worlds.inAWeek(`${delta > 0 ? '+' : delta < 0 ? '−' : ''}${kg(Math.abs(delta))}`)
            : '',
          last ? L().accueil.worlds.bodyGo : L().accueil.worlds.weighFirst,
        ].filter(Boolean),
      )}
      {card(
        'esprit',
        L().accueil.worlds.mind,
        lesson ? lesson.en.title : L().accueil.worlds.toRead(toRead),
        [lesson ? L().accueil.worlds.lesson : '', L().accueil.worlds.mindGo].filter(Boolean),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  card: { flex: 1, borderWidth: 1.5, borderRadius: 20, padding: 14, gap: 4, minHeight: 128 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  big: { fontSize: 20, fontWeight: '800' },
  serif: { fontFamily: 'serif', fontWeight: '700', fontSize: 18 },
  line: { fontSize: 13 },
});
