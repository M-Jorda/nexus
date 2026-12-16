import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useVent } from '../../hooks/useVoies';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { Tile } from './Tile';
import { L } from '../../i18n';

// Epic 24 — La Voie, le Vent: what Mel learnt from other schools this week,
// the last lessons with their school, and the question to dictate.
export function VentTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data: vent, isSuccess } = useVent();
  if (!isSuccess || !vent) return null;

  const recent = vent.recent.slice(0, 2);
  const week = vent.weekCount;

  return (
    <Tile
      label={L().cap.vent.title}
      right={
        <Text style={[styles.count, { color: theme.colors.accentText }]}>
          {week > 0 ? L().accueil.vent.thisWeek(week) : ''}
        </Text>
      }
      accessibilityLabel={L().cap.labels.vent(
        week,
        recent.map((card) => L().cap.labels.ventCard(card.title, card.source)).join(''),
      )}
      onPress={() => router.push('/vent')}
    >
      <View style={styles.body}>
        {recent.length === 0 ? (
          <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().accueil.vent.empty}</Text>
        ) : (
          recent.map((card) => (
            <Text key={card.id} style={[styles.line, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
              {card.title}
              <Text style={{ color: theme.colors.inkSecondary }}> · {card.source}</Text>
            </Text>
          ))
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().cap.vent.dictateLabel}
          style={[styles.ask, { borderColor: theme.colors.borderHairline }]}
          onPress={() => router.push('/dictate?mode=vent')}
        >
          <Icon name="mic" size={16} color={theme.colors.accentText} />
          <Text style={[styles.askText, { color: theme.colors.accentText }]}>{L().accueil.vent.ask}</Text>
        </Pressable>
      </View>
    </Tile>
  );
}

const styles = StyleSheet.create({
  body: { gap: 6, marginTop: 4 },
  count: { fontSize: 13, fontWeight: '700' },
  line: { fontSize: 15 },
  meta: { fontSize: 14 },
  ask: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 14,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  askText: { fontSize: 14, fontWeight: '600' },
});
