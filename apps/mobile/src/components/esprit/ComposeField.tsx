import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';

// DESIGN.md v2 → Compose field: a surface card with a hairline, the
// placeholder on the left (tap = write), an outline icon on the right in
// accentText (its own 48 dp target — e.g. the mic dictates a note).
export function ComposeField({
  placeholder,
  onPress,
  icon,
  iconLabel,
  onIconPress,
}: {
  placeholder: string;
  onPress: () => void;
  icon: IconName;
  iconLabel: string;
  onIconPress?: () => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={[styles.field, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Pressable accessibilityRole="button" accessibilityLabel={placeholder} style={styles.text} onPress={onPress}>
        <Text style={[styles.placeholder, { color: theme.colors.inkSecondary }]}>{placeholder}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={iconLabel}
        style={styles.icon}
        onPress={onIconPress ?? onPress}
      >
        <Icon name={icon} size={20} color={theme.colors.accentText} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingLeft: 14,
    borderWidth: 1,
    borderRadius: 14,
  },
  text: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
  },
  placeholder: {
    fontSize: 14,
  },
  icon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
