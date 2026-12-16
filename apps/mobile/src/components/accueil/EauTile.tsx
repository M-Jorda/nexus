import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useCoach } from '../../hooks/useMemoire';
import { usePractice } from '../../hooks/useVoies';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { Tile } from './Tile';
import { L } from '../../i18n';
import { formatNumber } from '../../i18n/format';

// Epic 22 — La Voie, l'Eau (Voies tab): what Mel learnt for each socle
// (dictate a new one, open the list), the minimal versions — in accent when
// a socle has slipped two days — and the goal adjustment from the Sunday
// review.
export function EauTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data: practice } = usePractice();
  const { data: coach } = useCoach();
  if (!practice || practice.socles.length === 0) return null;

  const total = practice.socles.reduce((sum, socle) => sum + socle.learnings, 0);
  const adjust = coach?.review?.adjust?.stepsGoal ?? null;
  const manual = practice.socles.filter((socle) => socle.autoRule === null);
  const minimal = practice.socles.filter((socle) => socle.minimal);

  return (
    <Tile
      label={L().accueil.eau.title}
      right={<Text style={[styles.count, { color: theme.colors.accentText }]}>{L().accueil.eau.notions(total)}</Text>}
      accessibilityLabel={L().accueil.eau.spoken(total)}
    >
      <View style={styles.body}>
        {manual.map((socle) => (
          <View key={socle.habitId} style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().accueil.eau.socleSpoken(socle.name, socle.learnings)}
              style={styles.rowText}
              onPress={() => router.push({ pathname: '/socle/[id]', params: { id: socle.habitId, name: socle.name } })}
            >
              <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {socle.name}
              </Text>
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                {socle.learnings > 0 ? L().accueil.eau.learned(socle.learnings) : L().accueil.eau.none}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().accueil.eau.dictate(socle.name)}
              style={styles.mic}
              onPress={() =>
                router.push({
                  pathname: '/dictate',
                  params: { mode: 'learn', habitId: socle.habitId, name: socle.name },
                })
              }
            >
              <Icon name="mic" size={18} color={theme.colors.accentText} />
            </Pressable>
          </View>
        ))}

        {minimal.length > 0 ? (
          <>
            <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().accueil.eau.minimal}</Text>
            {minimal.map((socle) => {
              const slipping = socle.struggling && !socle.done;
              return (
                <Text
                  key={socle.habitId}
                  style={[styles.meta, { color: slipping ? theme.colors.accentText : theme.colors.inkSecondary }]}
                >
                  {socle.name} → {socle.minimal}
                  {slipping ? L().accueil.eau.slipping : ''}
                </Text>
              );
            })}
          </>
        ) : null}

        {adjust ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/coach')}>
            <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().accueil.eau.adjust}</Text>
            <Text style={[styles.meta, { color: theme.colors.accentText }]}>
              {L().accueil.eau.stepsGoal(formatNumber(adjust.from, 0), formatNumber(adjust.to, 0))}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Tile>
  );
}

const styles = StyleSheet.create({
  body: { gap: 6, marginTop: 4 },
  count: { fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowText: { flex: 1, minHeight: 44, justifyContent: 'center' },
  name: { fontSize: 15 },
  meta: { fontSize: 13 },
  mic: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 8 },
});
