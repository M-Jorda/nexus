import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PasswordField } from '../ui/TextField';
import { AI_BY, aiRoute, geminiKeyChanged, type AiRoute } from '../../ai/ai-route';
import { checkGeminiKey, GeminiDirectError } from '../../ai/gemini-direct';
import { clearGeminiKey, getGeminiKey, setGeminiKey } from '../../lib/secure-store';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Réglages → IA (Mel, 2026-10-05): who answers right now, and Mel's Gemini
// key for when the PC is off — checked with Gemini before it is kept, then
// shown by its last 4 characters only.
export function AiSection() {
  const theme = useTheme();
  const [saved, setSaved] = useState<string | null>(null);
  const [route, setRoute] = useState<AiRoute | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void getGeminiKey().then(setSaved);
    void aiRoute().then(setRoute);
  }, []);

  async function save(): Promise<void> {
    const key = draft.trim();
    if (!key) return;
    setBusy(true);
    setMessage(null);
    try {
      await checkGeminiKey(key);
      await setGeminiKey(key);
      geminiKeyChanged(true);
      setSaved(key);
      setDraft('');
      setMessage(L().socle.ai.checked);
      setRoute(await aiRoute());
    } catch (err) {
      setMessage(err instanceof GeminiDirectError ? err.message : L().socle.ai.checkFailed);
    } finally {
      setBusy(false);
    }
  }

  async function remove(): Promise<void> {
    await clearGeminiKey();
    geminiKeyChanged(false);
    setSaved(null);
    setMessage(L().socle.ai.deleted);
    setRoute(await aiRoute());
  }

  const soft = { color: theme.colors.inkSecondary };
  return (
    <View style={styles.section}>
      <Text style={[styles.text, soft]}>{L().socle.ai.intro}</Text>
      {route ? (
        <Text style={[styles.label, { color: theme.colors.inkPrimary }]}>{L().socle.ai.now(AI_BY[route])}</Text>
      ) : null}
      <Text style={[styles.label, { color: theme.colors.inkPrimary }]}>
        {saved ? L().socle.ai.saved(saved.slice(-4)) : L().socle.ai.none}
      </Text>
      <PasswordField
        value={draft}
        onChangeText={setDraft}
        placeholder={saved ? L().socle.ai.replace : L().socle.ai.paste}
        placeholderTextColor={theme.colors.inkDisabled}
        style={[
          styles.input,
          { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary, borderRadius: theme.rounded.md },
        ]}
      />
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          disabled={busy || !draft.trim()}
          style={[
            styles.button,
            styles.flex,
            { borderRadius: theme.rounded.md, backgroundColor: theme.colors.accent },
            (busy || !draft.trim()) && styles.disabled,
          ]}
          onPress={() => void save()}
        >
          <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>
            {busy ? L().socle.ai.checking : L().socle.ai.check}
          </Text>
        </Pressable>
        {saved ? (
          <Pressable
            accessibilityRole="button"
            style={[
              styles.button,
              { borderRadius: theme.rounded.md, borderWidth: 1, borderColor: theme.colors.danger },
            ]}
            onPress={() => void remove()}
          >
            <Text style={[styles.buttonText, { color: theme.colors.danger }]}>{L().common.delete}</Text>
          </Pressable>
        ) : null}
      </View>
      {message ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, soft]}>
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
  input: { borderWidth: 1, minHeight: 48, paddingHorizontal: 12, fontSize: 15 },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  button: { minHeight: 48, padding: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontWeight: '500' },
  disabled: { opacity: 0.6 },
});
