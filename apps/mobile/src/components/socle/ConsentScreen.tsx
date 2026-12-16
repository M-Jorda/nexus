import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { useConsentStore } from '../../store/consent.store';

// Mel, 2026-11-04 (NEXUS Alpha) — « Avant de commencer », once, before the
// login: what NEXUS is not (medical advice), when to see a professional, and
// « 18 ans ou plus », ticked, to go on (store/consent.store.ts).
export function ConsentScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const accept = useConsentStore((state) => state.accept);
  const [adult, setAdult] = useState(false);
  const texts = L().socle.consent;

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.surfaceBase, paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 24 + insets.bottom }]}>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{texts.title}</Text>
        <Text style={[styles.lead, { color: theme.colors.inkSecondary }]}>{texts.lead}</Text>
        {texts.points.map((point) => (
          <View key={point.title} style={[styles.point, { borderColor: theme.colors.borderHairline }]}>
            <Text style={[styles.pointTitle, { color: theme.colors.inkPrimary }]}>{point.title}</Text>
            <Text style={[styles.pointBody, { color: theme.colors.inkSecondary }]}>{point.body}</Text>
          </View>
        ))}

        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: adult }}
          style={({ pressed }) => [styles.check, pressed && styles.pressed]}
          onPress={() => setAdult((value) => !value)}
        >
          <Icon
            name={adult ? 'checkSquare' : 'square'}
            size={24}
            color={adult ? theme.colors.accentText : theme.colors.inkSecondary}
          />
          <Text style={[styles.checkText, { color: theme.colors.inkPrimary }]}>{texts.adult}</Text>
        </Pressable>
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{texts.adultHint}</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !adult }}
          disabled={!adult}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
            !adult && styles.disabled,
            pressed && styles.pressed,
          ]}
          onPress={() => void accept()}
        >
          <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{texts.go}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 24, gap: 14 },
  title: { fontSize: 26, fontWeight: '700', marginTop: 12 },
  lead: { fontSize: 15, lineHeight: 22 },
  point: { borderLeftWidth: 3, paddingLeft: 12, gap: 4 },
  pointTitle: { fontSize: 15, fontWeight: '700' },
  pointBody: { fontSize: 14, lineHeight: 20 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, marginTop: 8 },
  checkText: { flex: 1, fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  button: { minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
});
