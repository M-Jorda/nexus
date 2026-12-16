import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { useAddWeightPhoto, useLogWeight } from '../../hooks/useWeight';
import { pickPhoto } from '../../lib/pick-photo';
import { formatKg, parseWaistCm, parseWeightKg, todayDateKey } from '../../lib/format';
import { DateField } from '../ui/DateField';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { weightUnit } from '../../lib/units';

// Mel, 2026-10-10 — « l'input du poids en haut de la page… un peu plus
// attractif (coordonné avec l'app) »: a card as the others, the weight big
// with its unit, the date, waist and photo under it, one wide button.
export function WeighInForm({ lastKg }: { lastKg: number | null }) {
  const theme = useTheme();
  const logWeight = useLogWeight();
  const addPhoto = useAddWeightPhoto();
  const [input, setInput] = useState('');
  // Mel, 2026-10-04: the waist (optional) and a progress photo with it.
  const [waistInput, setWaistInput] = useState('');
  const [pendingPhoto, setPendingPhoto] = useState<string | null>(null);
  // Mel, 2026-10-04: an older weigh-in can be entered too.
  const [logDate, setLogDate] = useState(todayDateKey());
  // The date, waist and photo, folded by default.
  const [more, setMore] = useState(false);

  // Matches the server's own logWeightSchema bound (max 500): a fat-fingered
  // "784" instead of "78.4" would skew the chart's scale.
  const parsed = parseWeightKg(input);
  const waist = parseWaistCm(waistInput);
  const isValid = parsed !== null && waist !== undefined;

  async function onSubmit(): Promise<void> {
    if (parsed === null || waist === undefined || logWeight.isPending) {
      return;
    }
    try {
      const created = await logWeight.mutateAsync({ date: logDate, weightKg: parsed, waistCm: waist });
      if (pendingPhoto) {
        addPhoto.mutate(
          { date: logDate, weightLogId: created.id, sourceUri: pendingPhoto },
          {
            onError: () => Alert.alert(L().poids.edit.photo, L().poids.weighIn.photoNotSaved),
          },
        );
      }
      setInput('');
      setWaistInput('');
      setPendingPhoto(null);
      setLogDate(todayDateKey());
    } catch {
      Alert.alert(L().common.error, L().poids.weighIn.failed);
    }
  }

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      {/* Mel, 2026-10-10 — « l'input prend beaucoup trop de place »: one row
          (the weight, save, « + » for the date, waist and photo). */}
      <View style={styles.row}>
        <View
          style={[
            styles.weightBox,
            {
              backgroundColor: theme.colors.surfaceOverlay,
              borderColor: input && parsed === null ? theme.colors.danger : theme.colors.accent,
            },
          ]}
        >
          <TextField
            accessibilityLabel={L().poids.weighIn.kilos}
            style={[styles.weightInput, { color: theme.colors.inkPrimary }]}
            value={input}
            onChangeText={setInput}
            placeholder={lastKg !== null ? formatKg(lastKg) : L().poids.weighIn.placeholder}
            placeholderTextColor={theme.colors.inkDisabled}
            keyboardType="decimal-pad"
            returnKeyType="done"
            onSubmitEditing={() => void onSubmit()}
          />
          <Text style={[styles.unit, { color: theme.colors.accentText }]}>{weightUnit()}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={more ? L().poids.weighIn.hideMore : L().poids.weighIn.more}
          style={[styles.more, { borderColor: more ? theme.colors.accent : theme.colors.borderHairline }]}
          onPress={() => setMore((value) => !value)}
        >
          <Text style={[styles.moreText, { color: theme.colors.accentText }]}>
            {more ? '−' : '+'}
            {pendingPhoto ? ' 📷' : ''}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().poids.weighIn.save}
          style={[styles.save, { backgroundColor: theme.colors.accent }, !isValid && styles.disabled]}
          disabled={!isValid || logWeight.isPending}
          onPress={onSubmit}
        >
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
        </Pressable>
      </View>

      {more ? (
        <>
          <DateField label={L().poids.edit.date} value={logDate} onChange={setLogDate} maximumDate={todayDateKey()} />
          <View style={styles.extras}>
            <TextField
              accessibilityLabel={L().poids.weighIn.waist}
              style={[
                styles.waistInput,
                {
                  borderColor: waist === undefined ? theme.colors.danger : theme.colors.borderHairline,
                  color: theme.colors.inkPrimary,
                },
              ]}
              value={waistInput}
              onChangeText={setWaistInput}
              placeholder={L().poids.weighIn.waistPlaceholder}
              placeholderTextColor={theme.colors.inkDisabled}
              keyboardType="decimal-pad"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={pendingPhoto ? L().poids.weighIn.photoReady : L().poids.weighIn.addPhoto}
              style={[
                styles.photoButton,
                { borderColor: pendingPhoto ? theme.colors.successText : theme.colors.borderHairline },
              ]}
              onPress={() => void pickPhoto(undefined, { crop: true }).then((uri) => uri && setPendingPhoto(uri))}
              onLongPress={() => setPendingPhoto(null)}
            >
              <Text style={{ color: pendingPhoto ? theme.colors.successText : theme.colors.inkSecondary }}>
                {pendingPhoto ? '📷 ✓' : '📷 Photo'}
              </Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginBottom: 12, borderWidth: 1, borderRadius: 16, padding: 10, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  more: {
    minWidth: 44,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  moreText: { fontSize: 18, fontWeight: '700' },
  weightBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
    gap: 4,
  },
  weightInput: { flex: 1, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'], paddingVertical: 4 },
  unit: { fontSize: 15, fontWeight: '700' },
  extras: { flexDirection: 'row', gap: 8 },
  waistInput: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, fontSize: 15 },
  photoButton: {
    minWidth: 88,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  save: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  saveText: { fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.4 },
});
