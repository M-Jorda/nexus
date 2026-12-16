import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { downloadFrenchModel, frenchModelInstalled } from '../../lib/local-dictation';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Réglages → Dictée hors ligne (Mel, 2026-09-26): away from the PC, a
// dictation is transcribed by the phone — on the device itself once the
// French speech model is installed (no network needed at all), else by
// Google's online recognition.
export function DictationSection() {
  const theme = useTheme();
  const [installed, setInstalled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void frenchModelInstalled().then(setInstalled);
  }, []);

  async function download(): Promise<void> {
    setBusy(true);
    try {
      const status = await downloadFrenchModel();
      setMessage((L().socle.dictation as Record<string, string>)[status] ?? status);
      setInstalled(await frenchModelInstalled());
    } catch {
      setMessage(L().socle.dictation.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.section}>
      <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>
        Loin du PC, le téléphone transcrit ta dictée lui-même ; l’IA la reprend à ton retour.
      </Text>
      <Text style={[styles.label, { color: theme.colors.inkPrimary }]}>
        {installed === null
          ? L().socle.dictation.checking
          : installed
            ? L().socle.dictation.installed
            : L().socle.dictation.missing}
      </Text>
      {installed === false ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={[
            styles.button,
            { borderRadius: theme.rounded.md, backgroundColor: theme.colors.accent },
            busy && styles.disabled,
          ]}
          onPress={() => void download()}
        >
          <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>
            {L().socle.dictation.download}
          </Text>
        </Pressable>
      ) : null}
      {message ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: theme.colors.inkSecondary }]}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  label: { fontSize: 13, fontWeight: '500' },
  text: { fontSize: 14 },
  hint: { fontSize: 12 },
  button: { minHeight: 48, padding: 12, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  buttonText: { fontWeight: '500' },
  disabled: { opacity: 0.6 },
});
