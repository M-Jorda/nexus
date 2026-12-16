import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-11-11 — the phone fetches the digest itself: once, the URL of
// the relay (the Google script on digest@example.com, with its key)
// pasted here. infrastructure/digest-relay/Code.gs says how to set it up.
export function RelayLink({ onLink }: { onLink: (url: string) => Promise<void> }) {
  const theme = useTheme();
  const t = L().accueil.digest;
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = /^https:\/\/script\.google\.com\/\S+\?(\S*&)?key=\S+/i.test(url.trim());

  async function link(): Promise<void> {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await onLink(url.trim());
      setUrl('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View
      style={[styles.card, { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised }]}
    >
      <Text style={styles.emoji}>🗞️</Text>
      <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{t.linkTitle}</Text>
      <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{t.linkBody}</Text>
      {t.linkSteps.map((step, index) => (
        <Text key={step} style={[styles.step, { color: theme.colors.inkPrimary }]}>
          {index + 1}. {step}
        </Text>
      ))}
      <TextField
        accessibilityLabel={t.linkField}
        value={url}
        onChangeText={setUrl}
        placeholder="https://script.google.com/macros/s/…/exec?key=…"
        placeholderTextColor={theme.colors.inkDisabled}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="done"
        onSubmitEditing={() => void link()}
        style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !valid || busy }}
        disabled={!valid || busy}
        onPress={() => void link()}
        style={[styles.button, { backgroundColor: theme.colors.accent, opacity: valid && !busy ? 1 : 0.4 }]}
      >
        <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>
          {busy ? t.linking : t.linkButton}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 20, padding: 20, gap: 10 },
  emoji: { fontSize: 36, textAlign: 'center' },
  title: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
  step: { fontSize: 14, lineHeight: 21 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
