import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TextField } from '../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../src/components/ui/Keyboard';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';
import { appInfo, FEEDBACK_KINDS, sendFeedback, type FeedbackKind } from '../src/lib/feedback';

// Mel, 2026-11-04 (NEXUS Alpha) — « Bug et retour », from the Menu and from
// Réglages (reachable logged out too). What it sends: lib/feedback.ts.
export default function FeedbackScreen() {
  const theme = useTheme();
  const router = useRouter();
  const texts = L().socle.feedback;
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [withInfo, setWithInfo] = useState(true);
  const [sending, setSending] = useState(false);

  async function onSend(): Promise<void> {
    if (sending) return;
    if (!message.trim()) {
      Alert.alert(texts.title, texts.empty);
      return;
    }
    setSending(true);
    const sent = await sendFeedback(kind, message, withInfo);
    setSending(false);
    if (!sent) {
      Alert.alert(L().common.error, texts.failed);
      return;
    }
    Alert.alert(texts.thanksTitle, sent === 'server' ? texts.thanks : texts.thanksShared);
    router.back();
  }

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.intro, { color: theme.colors.inkSecondary }]}>{texts.intro}</Text>

      <View accessibilityRole="radiogroup" style={styles.kinds}>
        {FEEDBACK_KINDS.map((value) => {
          const checked = kind === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              style={({ pressed }) => [
                styles.kind,
                {
                  borderColor: checked ? theme.colors.accent : theme.colors.borderHairline,
                  backgroundColor: checked ? theme.colors.surfaceOverlay : theme.colors.surfaceRaised,
                  borderRadius: theme.rounded.md,
                },
                pressed && styles.pressed,
              ]}
              onPress={() => setKind(value)}
            >
              <Text
                style={[
                  styles.kindText,
                  { color: checked ? theme.colors.accentText : theme.colors.inkPrimary },
                  checked && styles.kindChecked,
                ]}
              >
                {texts.kinds[value]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <TextField
        value={message}
        onChangeText={setMessage}
        multiline
        maxLength={5_000}
        accessibilityLabel={texts.messageLabel}
        placeholder={texts.placeholder[kind]}
        placeholderTextColor={theme.colors.inkDisabled}
        style={[
          styles.input,
          { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md, color: theme.colors.inkPrimary },
        ]}
      />

      <View style={styles.infoRow}>
        <Text style={[styles.infoLabel, { color: theme.colors.inkPrimary }]}>{texts.withInfo}</Text>
        <Switch value={withInfo} onValueChange={setWithInfo} accessibilityLabel={texts.withInfo} />
      </View>
      {withInfo ? <Text style={[styles.info, { color: theme.colors.inkSecondary }]}>{appInfo()}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: sending }}
        style={({ pressed }) => [
          styles.send,
          { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
          (pressed || sending) && styles.pressed,
        ]}
        onPress={() => void onSend()}
      >
        <Text style={[styles.sendText, { color: theme.colors.accentForeground }]}>{texts.send}</Text>
      </Pressable>
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{texts.how}</Text>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  intro: { fontSize: 15, lineHeight: 21 },
  kinds: { flexDirection: 'row', gap: 8 },
  kind: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  kindText: { fontSize: 14 },
  kindChecked: { fontWeight: '700' },
  input: { borderWidth: 1, padding: 12, fontSize: 15, minHeight: 160, textAlignVertical: 'top' },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48 },
  infoLabel: { flex: 1, fontSize: 14 },
  info: { fontSize: 12, lineHeight: 17 },
  send: { minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  sendText: { fontSize: 16, fontWeight: '700' },
  hint: { fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.7 },
});
