import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';

interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}

// DESIGN.md v2 → Segmented control (sub-tabs): full width under the space
// header, equal-width segments; the active one is filled with the accent and
// carries black text on it. No swipe between sub-tabs (EXPERIENCE.md).
export function SegmentedControl<T extends string>({ options, value, onChange }: SegmentedControlProps<T>) {
  const theme = useTheme();

  return (
    <View accessibilityRole="tablist" style={[styles.container, { backgroundColor: theme.colors.surfaceOverlay }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            hitSlop={{ top: 4, bottom: 4 }}
            style={[styles.segment, selected && { backgroundColor: theme.colors.accent }]}
            onPress={() => onChange(option.value)}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                { color: selected ? theme.colors.accentForeground : theme.colors.inkSecondary },
                selected && styles.labelSelected,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 3,
    gap: 4,
    borderRadius: 12,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    paddingHorizontal: 4,
  },
  label: {
    fontSize: 12,
  },
  labelSelected: {
    fontWeight: '700',
  },
});
