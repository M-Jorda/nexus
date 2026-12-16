import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L, LOCALES } from '../../i18n';
import { useLocaleStore, type LocalePref } from '../../store/locale.store';
import { WEIGHT_UNITS } from '../../lib/units';

// Mel, 2026-11-04 — Réglages → Affichage → Langue: fr / en / es, or the
// phone's. The whole app is drawn again in the new language at once.
export function LanguageSection() {
  const selected = useLocaleStore((state) => state.pref);
  const choose = useLocaleStore((state) => state.choose);
  const texts = L().common.language;
  const options: Array<{ value: LocalePref; label: string }> = [
    ...LOCALES.map((value) => ({ value, label: texts.names[value] })),
    { value: 'phone', label: texts.phone },
  ];
  return <ChoiceGroup options={options} selected={selected} onChoose={choose} hint={texts.hint} />;
}

// Mel, 2026-11-04 (NEXUS Alpha) — Réglages → Affichage → Poids: kg or lb,
// for the weigh-ins and the loads (kept in kg, lib/units.ts).
export function WeightUnitSection() {
  const selected = useLocaleStore((state) => state.unit);
  const choose = useLocaleStore((state) => state.chooseUnit);
  const texts = L().common.weightUnit;
  const options = WEIGHT_UNITS.map((value) => ({ value, label: texts.names[value] }));
  return <ChoiceGroup options={options} selected={selected} onChoose={choose} hint={texts.hint} />;
}

function ChoiceGroup<T extends string>({
  options,
  selected,
  onChoose,
  hint,
}: {
  options: Array<{ value: T; label: string }>;
  selected: T;
  onChoose: (value: T) => Promise<void>;
  hint: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <View
        accessibilityRole="radiogroup"
        style={[
          styles.group,
          {
            backgroundColor: theme.colors.surfaceRaised,
            borderColor: theme.colors.borderHairline,
            borderRadius: theme.rounded.md,
          },
        ]}
      >
        {options.map((option, index) => {
          const checked = selected === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              accessibilityLabel={option.label}
              style={({ pressed }) => [
                styles.row,
                index > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.borderHairline },
                pressed && styles.pressed,
              ]}
              onPress={() => void onChoose(option.value)}
            >
              <Text style={[styles.label, { color: theme.colors.inkPrimary }, checked && styles.labelChecked]}>
                {option.label}
              </Text>
              {checked ? <Icon name="check" size={20} color={theme.colors.accentText} /> : null}
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  group: { borderWidth: 1, overflow: 'hidden' },
  row: {
    minHeight: 48,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pressed: { opacity: 0.7 },
  label: { fontSize: 15 },
  labelChecked: { fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
});
