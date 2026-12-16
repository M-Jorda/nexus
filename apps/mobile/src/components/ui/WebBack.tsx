import { Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon } from './Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-11-07 — « dans les réglages sur la démo, on ne peut pas revenir
// en arrière »: on the web, a screen reloaded (a phone's browser does it when
// coming back to the tab) or opened by its address has no history, and the
// navigator then draws no back arrow — no tab bar either: stuck. This arrow
// is always there: back when there is somewhere to go back to, else home.
export function WebBack() {
  const theme = useTheme();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={L().common.back}
      hitSlop={8}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    >
      <Icon name="chevronLeft" size={24} color={theme.colors.accentText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  pressed: { opacity: 0.6 },
});
