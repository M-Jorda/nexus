import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../ui/Icon';
import { colorsFor, useTheme } from '../../theme/useTheme';
import type { Space } from '../../lib/space-prefs';
import { useSpaceStore } from '../../store/space.store';
import { L } from '../../i18n';

const OPTIONS = (): Array<{ value: Space; label: string; hint: string }> =>
  (['corps', 'esprit'] as const).map((value) => ({
    value,
    label: L().socle.settings.space[value],
    hint: L().socle.settings.spaceHint[value],
  }));

// Mel, 2026-10-10 — « dans les réglages on peut choisir quel NEXUS à
// l'ouverture »: the world NEXUS opens on (the Regard first, in its colors).
// Kept for the next opening; the world shown now doesn't move.
export function StartSpaceSection() {
  const theme = useTheme();
  const selected = useSpaceStore((state) => state.startSpace);
  const choose = useSpaceStore((state) => state.chooseStart);

  return (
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
      {OPTIONS().map((option, index) => {
        const checked = selected === option.value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            accessibilityLabel={`${option.label} : ${option.hint}`}
            style={({ pressed }) => [
              styles.row,
              index > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.borderHairline },
              pressed && styles.pressed,
            ]}
            onPress={() => void choose(option.value)}
          >
            <View style={[styles.dot, { backgroundColor: colorsFor(option.value, theme.scheme).accent }]} />
            <View style={styles.text}>
              <Text style={[styles.label, { color: theme.colors.inkPrimary }, checked && styles.labelChecked]}>
                {option.label}
              </Text>
              <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{option.hint}</Text>
            </View>
            {checked ? <Icon name="check" size={20} color={theme.colors.accentText} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { borderWidth: 1, overflow: 'hidden' },
  row: { minHeight: 56, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.7 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  text: { flex: 1 },
  label: { fontSize: 15 },
  labelChecked: { fontWeight: '600' },
  hint: { fontSize: 12, marginTop: 1 },
});
