import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useVoid } from '../../hooks/useVoies';
import { localDayKey, nextRetreatLabel } from '../../lib/void-day';
import { useReminderPrefsStore } from '../../store/reminder-prefs.store';
import { useTheme } from '../../theme/useTheme';
import { Tile } from './Tile';
import { L } from '../../i18n';

// Epic 25 — La Voie, le Vide: the last retreat's intention, what could be
// let go, and whether today is silent.
export function VideTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data, isSuccess } = useVoid();
  const silent = useReminderPrefsStore((state) => state.prefs.voidDay) === localDayKey();
  if (!isSuccess || !data) return null;

  const { retreat, prune } = data;
  const letGo = prune.length > 0 ? L().accueil.vide.letGo(prune.length) : null;

  return (
    <Tile
      label={L().accueil.vide.title}
      right={
        silent ? (
          <Text style={[styles.silent, { color: theme.colors.accentText }]}>{L().accueil.vide.silent}</Text>
        ) : undefined
      }
      accessibilityLabel={`${L().accueil.vide.title}. ${retreat ? L().accueil.vide.retreat(retreat.title, retreat.intention) : L().accueil.vide.firstRetreat(nextRetreatLabel())}${letGo ? ` ${letGo}.` : ''}${silent ? L().accueil.vide.silentSpoken : ''}`}
      onPress={() => router.push('/vide')}
    >
      <View style={styles.body}>
        {retreat ? (
          <>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
              {retreat.title}
            </Text>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
              {retreat.intention}
            </Text>
          </>
        ) : (
          <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
            Première retraite le {nextRetreatLabel()}.
          </Text>
        )}
        {letGo ? <Text style={[styles.letGo, { color: theme.colors.accentText }]}>{letGo} →</Text> : null}
      </View>
    </Tile>
  );
}

const styles = StyleSheet.create({
  body: { gap: 4, marginTop: 4 },
  silent: { fontSize: 13, fontWeight: '700' },
  title: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 14 },
  letGo: { fontSize: 14, fontWeight: '600', marginTop: 2 },
});
