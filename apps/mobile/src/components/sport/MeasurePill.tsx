import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { SessionMeasure } from '../../lib/session-progress';
import { useSessionMeasureStore } from '../../store/session-measure.store';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Read when shown, in the language in use.
const options = (): Array<{ value: SessionMeasure; label: string; spoken: string }> => {
  const pill = L().sport.bits.pill;
  return [
    { value: 'volume', label: pill.volume, spoken: pill.volumeSpoken },
    { value: 'force', label: pill.force, spoken: pill.forceSpoken },
    { value: 'percent', label: '%', spoken: pill.percentSpoken },
  ];
};

// DESIGN.md v2 → Measure pill: small segmented text; the active option bold
// in accentText. Its taps stay inside the pill — tapping it never leaves
// Accueil (DL-V2-17).
export function MeasurePill() {
  const theme = useTheme();
  const measure = useSessionMeasureStore((state) => state.measure);
  const choose = useSessionMeasureStore((state) => state.choose);
  const hydrate = useSessionMeasureStore((state) => state.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <View accessibilityRole="radiogroup" style={[styles.pill, { backgroundColor: theme.colors.surfaceRaised }]}>
      {options().map((option, index) => {
        const active = option.value === measure;
        return (
          <View key={option.value} style={styles.item}>
            {index > 0 ? <Text style={[styles.sep, { color: theme.colors.inkDisabled }]}>·</Text> : null}
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={option.spoken}
              hitSlop={{ top: 16, bottom: 16, left: 2, right: 2 }}
              style={styles.option}
              onPress={() => choose(option.value)}
            >
              <Text
                style={[
                  styles.label,
                  { color: active ? theme.colors.accentText : theme.colors.inkPrimary },
                  active && styles.active,
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  option: {
    minWidth: 28,
    minHeight: 18,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sep: {
    fontSize: 12,
    marginHorizontal: 0,
  },
  label: {
    fontSize: 12,
  },
  active: {
    fontWeight: '700',
  },
});
