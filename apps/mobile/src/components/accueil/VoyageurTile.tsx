import { StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useTraveller } from '../../hooks/useTraveller';
import { useQuest } from '../../hooks/useQuest';
import { useTheme } from '../../theme/useTheme';
import { travellerTitle } from '../../lib/xp-display';
import { Tile } from './Tile';
import { L } from '../../i18n';

// Story 31.1 — a small tile: the level, the title, today's XP. Opens the
// traveller. A level reached today is one quiet sentence.
export function VoyageurTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data } = useTraveller();
  const { data: quest } = useQuest();
  if (!data) return null;
  const t = L().voyageur;
  const { summary, today, streak } = data;
  const streakLine =
    streak.current > 0
      ? t.streak.tile(streak.current)
      : streak.broken
        ? t.streak.tileBroken(streak.broken.length)
        : null;
  const todayLine = today.amount > 0 ? t.todayXp(today.amount) : t.noneToday;
  return (
    <Tile
      label={t.tileLabel}
      accessibilityLabel={`${t.level(summary.level)}. ${travellerTitle(summary)}. ${todayLine}.`}
      onPress={() => router.push('/voyageur')}
    >
      <Text style={[styles.level, { color: theme.colors.inkPrimary }]}>
        {t.level(summary.level)} · {travellerTitle(summary)}
      </Text>
      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{todayLine}</Text>
      {streakLine ? <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{streakLine}</Text> : null}
      {quest?.quest?.status === 'open' ? (
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
          {t.quest.tileOpen(quest.quest.summary.reached, quest.quest.summary.total)}
        </Text>
      ) : null}
      {today.levelReached ? (
        <Text style={[styles.meta, { color: theme.colors.accentText }]}>{t.levelUp(today.levelReached)}</Text>
      ) : null}
    </Tile>
  );
}

const styles = StyleSheet.create({
  level: { fontSize: 16, fontWeight: '700', marginTop: 4 },
  meta: { fontSize: 14, marginTop: 2 },
});
