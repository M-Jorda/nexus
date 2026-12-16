import { StyleSheet, View } from 'react-native';
import { todayLines } from '../../features/today';
import { useTheme } from '../../theme/useTheme';

// Mel, 2026-11-02 — « un accueil réduit à aujourd'hui »: the session, the meals,
// the weigh-in and the tasks due, each one line and a tap from its place.
// Each line comes from its feature (src/features/today.ts).
export function TodayTile() {
  const theme = useTheme();
  const lines = todayLines();
  if (lines.length === 0) return null;
  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      {lines.map((Line, index) => (
        <Line key={index} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 16,
    borderWidth: 1,
  },
});
