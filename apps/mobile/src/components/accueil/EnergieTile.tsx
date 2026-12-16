import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useEnergyForecast, useRateEnergy } from '../../hooks/useWeight';
import { todayDateKey } from '../../lib/format';
import { Tile } from './Tile';
import { TileMessage } from './TileMessage';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const EVENING_HOUR = 17;
const score = (value: number) => String(value).replace('.', ',');

// Mel, 2026-10-04 — the day's felt energy: the morning forecast and why;
// from 17:00, "how was it?" (1–5) — the forecast learns from those.
export function EnergieTile() {
  const theme = useTheme();
  const today = todayDateKey();
  const { forecast, rating } = useEnergyForecast(today);
  const rate = useRateEnergy();
  const evening = new Date().getHours() >= EVENING_HOUR;

  if (!forecast) {
    return (
      <Tile label={L().accueil.cards.energie} accessibilityLabel={L().accueil.energie.noForecastLabel}>
        <TileMessage text={L().accueil.energie.noForecast} />
      </Tile>
    );
  }

  const right =
    forecast.learnedFrom > 0 ? L().accueil.energie.learned(forecast.learnedFrom) : L().accueil.energie.general;
  const reasons = forecast.reasons.filter((reason) => reason.text).slice(0, 2);
  return (
    <Tile
      label={L().accueil.cards.energie}
      right={<Text style={[styles.small, { color: theme.colors.inkDisabled }]}>{right}</Text>}
      accessibilityLabel={L().accueil.energie.spoken(score(forecast.score), reasons.map((r) => r.text).join('. '))}
    >
      <View style={styles.row}>
        <Text style={[styles.big, { color: theme.colors.inkPrimary }]}>{score(forecast.score)}</Text>
        <Text style={[styles.unit, { color: theme.colors.inkSecondary }]}>{L().accueil.energie.forecast}</Text>
      </View>
      {reasons.map((reason) => (
        <Text key={reason.text} style={[styles.small, { color: theme.colors.inkSecondary }]}>
          {reason.effect < -0.05 ? '↓ ' : '· '}
          {reason.text}
        </Text>
      ))}
      {rating ? (
        <Text style={[styles.small, { color: theme.colors.inkPrimary }]}>
          {L().accueil.energie.rated(rating.rating)}
          {rating.forecast !== null
            ? `${L().accueil.energie.wasForecast(score(rating.forecast))}${Math.abs(rating.rating - rating.forecast) <= 0.5 ? ' ✓' : ''}`
            : ''}
        </Text>
      ) : evening ? (
        <View style={styles.rate}>
          <Text style={[styles.small, { color: theme.colors.inkPrimary }]}>{L().accueil.energie.howToday}</Text>
          <View style={styles.buttons}>
            {[1, 2, 3, 4, 5].map((value) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={L().accueil.energie.rateLabel(value)}
                style={[styles.button, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
                onPress={() => rate.mutate({ date: today, rating: value, forecast: forecast.score })}
              >
                <Text style={{ color: theme.colors.inkPrimary, fontWeight: '600' }}>{value}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </Tile>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  big: { fontSize: 26, fontWeight: '800' },
  unit: { fontSize: 13 },
  small: { fontSize: 12 },
  rate: { gap: 6, marginTop: 6 },
  buttons: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, minHeight: 40, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
