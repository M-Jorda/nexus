import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useActiveBattle } from '../../hooks/useVoies';
import { PACE_LABEL, daysLeftLabel } from '../../lib/battle';
import { useTheme } from '../../theme/useTheme';
import { Tile } from './Tile';
import { L } from '../../i18n';

// Epic 23 — La Voie, le Feu: the battle under way — days left, steps done
// against time gone, the next step. Invites a new one when none is fought.
export function FeuTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data: battle, isSuccess } = useActiveBattle();

  if (!isSuccess) return null;
  if (!battle) {
    return (
      <Tile
        label={L().accueil.cards.feu}
        accessibilityLabel={L().accueil.voies.chooseSpoken}
        onPress={() => router.push('/battle')}
      >
        <Text style={[styles.invite, { color: theme.colors.inkSecondary }]}>{L().accueil.voies.choose}</Text>
      </Tile>
    );
  }

  const next = battle.tasks.find((task) => !task.done);
  const overdue = battle.daysLeft < 0;
  const summary =
    battle.tasksTotal === 0
      ? L().accueil.voies.split
      : `${L().accueil.voies.steps(battle.tasksDone, battle.tasksTotal)}${battle.pace ? ` · ${PACE_LABEL[battle.pace]}` : ''}`;

  return (
    <Tile
      label={L().accueil.cards.feu}
      right={
        <Text style={[styles.days, { color: overdue ? theme.colors.danger : theme.colors.accentText }]}>
          {daysLeftLabel(battle.daysLeft)}
        </Text>
      }
      accessibilityLabel={L().cap.labels.project(battle.title, daysLeftLabel(battle.daysLeft), summary, next ? next.title : null)}
      onPress={() => router.push('/battle')}
    >
      <View style={styles.body}>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
          {battle.title}
        </Text>
        <View style={[styles.track, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <View
            style={[
              styles.fill,
              {
                width: `${Math.round(battle.progress * 100)}%`,
                backgroundColor: battle.pace === 'behind' ? theme.colors.danger : theme.colors.accent,
              },
            ]}
          />
          <View
            style={[
              styles.marker,
              { left: `${Math.round(battle.elapsed * 100)}%`, backgroundColor: theme.colors.inkSecondary },
            ]}
          />
        </View>
        <Text
          style={[styles.meta, { color: battle.pace === 'behind' ? theme.colors.danger : theme.colors.inkSecondary }]}
        >
          {summary}
        </Text>
        {next ? (
          <Text style={[styles.next, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
            Prochaine : {next.title}
          </Text>
        ) : null}
      </View>
    </Tile>
  );
}

const styles = StyleSheet.create({
  body: { gap: 6, marginTop: 4 },
  invite: { fontSize: 15, marginTop: 4 },
  days: { fontSize: 13, fontWeight: '700' },
  title: { fontSize: 17, fontWeight: '700' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 2 },
  fill: { height: 8, borderRadius: 4 },
  marker: { position: 'absolute', top: 0, width: 2, height: 8 },
  meta: { fontSize: 13 },
  next: { fontSize: 14 },
});
