import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useActiveBattle, usePractice } from '../../hooks/useVoies';
import { daysLeftLabel } from '../../lib/battle';
import { useTheme } from '../../theme/useTheme';
import { Tile } from './Tile';
import { L } from '../../i18n';

// Mel, 2026-09-26: Accueil keeps only the Earth's count (socles done out of
// five) and the Fire's countdown; the five rings live in the Voies tab.

export function TerreSummaryTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data: practice } = usePractice();
  if (!practice || practice.socles.length === 0) return null;
  // The full day is the required socles (secondary ones count on their own).
  const required = practice.socles.filter((socle) => socle.required);
  const done = required.filter((socle) => socle.done).length;
  const total = required.length;

  return (
    <Tile
      label={L().accueil.cards.terre}
      accessibilityLabel={L().accueil.voies.goalsSpoken(done, total)}
      onPress={() => router.navigate('/voies')}
    >
      <Text style={[styles.figure, { color: theme.colors.inkPrimary }]}>
        {done}
        <Text style={[styles.unit, { color: theme.colors.inkSecondary }]}> / {total}</Text>
      </Text>
      <View style={styles.dots}>
        {practice.socles.map((socle) => (
          <View
            key={socle.habitId}
            style={[
              styles.dot,
              socle.done
                ? { backgroundColor: theme.colors.accent }
                : { borderColor: theme.colors.inkSecondary, borderWidth: 1 },
            ]}
          />
        ))}
      </View>
    </Tile>
  );
}

export function FeuSummaryTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data: battle, isSuccess } = useActiveBattle();
  if (!isSuccess) return null;

  return (
    <Tile
      label={L().accueil.cards.feu}
      accessibilityLabel={
        battle
          ? L().accueil.voies.projectSpoken(battle.title, daysLeftLabel(battle.daysLeft))
          : L().accueil.voies.noProjectSpoken
      }
      onPress={() => router.navigate('/voies')}
    >
      <Text
        style={[
          styles.figure,
          { color: battle && battle.daysLeft < 0 ? theme.colors.danger : theme.colors.inkPrimary },
        ]}
        numberOfLines={1}
      >
        {battle ? daysLeftLabel(battle.daysLeft) : '—'}
      </Text>
      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
        {battle ? battle.title : L().accueil.voies.noProject}
      </Text>
    </Tile>
  );
}

const styles = StyleSheet.create({
  figure: { fontSize: 20, fontWeight: '800', marginTop: 2 },
  unit: { fontSize: 14, fontWeight: '400' },
  meta: { fontSize: 13, marginTop: 4 },
  dots: { flexDirection: 'row', gap: 6, marginTop: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
