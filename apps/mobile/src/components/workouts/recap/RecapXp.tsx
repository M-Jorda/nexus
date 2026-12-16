import { StyleSheet, Text } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { xpOfSource } from '../../../offline/xp-repo';
import { useTheme } from '../../../theme/useTheme';
import { L } from '../../../i18n';

// Story 31.1 — what the session earned ("+40 XP · Terre"), once the scanner
// has run (it runs right after a session is finished; the line appears by
// itself). Nothing while there is no gain.
export function RecapXp({ workoutId }: { workoutId: string }) {
  const theme = useTheme();
  const { data } = useQuery({
    queryKey: ['xp', 'source', 'workout', workoutId],
    queryFn: () => xpOfSource('workout', workoutId),
  });
  if (!data) return null;
  const t = L().voyageur;
  return (
    <Text style={[styles.line, { color: theme.colors.accentText }]}>
      {t.recapLine(data.amount, t.rings[data.ring])}
    </Text>
  );
}

const styles = StyleSheet.create({ line: { fontSize: 14, fontWeight: '600' } });
