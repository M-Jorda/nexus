import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { isValidFirstName } from '@nexus/types';
import { PasswordField, TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { useAuthStore } from '../../src/store/auth.store';
import { useUiStore } from '../../src/store/ui.store';
import * as secureStore from '../../src/lib/secure-store';
import * as authApi from '../../src/api/auth.api';
import { apiErrorCode } from '../../src/api/client';
import { useTheme } from '../../src/theme/useTheme';
import { runSync } from '../../src/offline/sync-executor';
import { L } from '../../src/i18n';

// The server's rule (apps/api/src/schemas/auth-schema.ts).
const MIN_PASSWORD = 12;

// Mel, 2026-11-04 (NEXUS Alpha) — « les users peuvent créer un compte lors de
// la première connexion ? »: with the invitation code Mel gives (one account
// per code), then signed in at once, as after the login.
export default function RegisterScreen() {
  const router = useRouter();
  const theme = useTheme();
  const setSession = useAuthStore((state) => state.setSession);
  const pcBaseUrl = useUiStore((state) => state.pcBaseUrl);
  const texts = L().socle.register;

  const [inviteCode, setInviteCode] = useState('');
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function localError(): string | null {
    const name = firstName.trim().replace(/ +/g, ' ');
    if (!inviteCode.trim()) return texts.codeMissing;
    if (!name || !isValidFirstName(name)) return texts.nameRule;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return texts.emailRule;
    if (password.length < MIN_PASSWORD) return texts.passwordRule(MIN_PASSWORD);
    if (password !== again) return texts.passwordsDiffer;
    return null;
  }

  async function onSubmit(): Promise<void> {
    if (isSubmitting) return;
    const problem = localError();
    setErrorMessage(problem);
    if (problem) return;
    setIsSubmitting(true);
    try {
      const result = await authApi.register({
        inviteCode: inviteCode.trim(),
        firstName: firstName.trim().replace(/ +/g, ' '),
        email: email.trim(),
        password,
      });
      // As the login: the token kept before the store flips (login.tsx).
      await secureStore.setRefreshToken(result.refreshToken);
      setSession(result.accessToken, result.user);
      void runSync();
      router.replace('/(tabs)');
    } catch (err) {
      const code = apiErrorCode(err);
      const known: Record<string, string> = {
        INVITE_INVALID: texts.codeInvalid,
        INVITE_EXPIRED: texts.codeExpired,
        INVITE_USED: texts.codeUsed,
        EMAIL_TAKEN: texts.emailTaken,
        VALIDATION_ERROR: texts.checkFields,
        RATE_LIMIT_EXCEEDED: texts.tooMany,
      };
      setErrorMessage(
        (code && known[code]) ||
          (code === 'ERR_NETWORK' || code === 'ECONNABORTED' ? L().socle.login.unreachable : L().socle.login.failed),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const input = [
    styles.input,
    {
      backgroundColor: theme.colors.surfaceBase,
      borderColor: theme.colors.borderHairline,
      color: theme.colors.inkPrimary,
    },
  ];
  const label = (text: string) => <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{text}</Text>;

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{texts.title}</Text>
      <Text style={[styles.tagline, { color: theme.colors.inkSecondary }]}>{texts.intro}</Text>

      <View
        style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
      >
        {label(texts.code)}
        <TextField
          style={input}
          value={inviteCode}
          onChangeText={setInviteCode}
          autoCapitalize="characters"
          autoCorrect={false}
          accessibilityLabel={texts.codeLabel}
          placeholder="ALEX-20261205-7F3K9QWM"
          placeholderTextColor={theme.colors.inkDisabled}
        />
        {label(texts.firstName)}
        <TextField
          style={input}
          value={firstName}
          onChangeText={setFirstName}
          autoCapitalize="words"
          textContentType="givenName"
          accessibilityLabel={texts.firstNameLabel}
        />
        {label(L().socle.login.email)}
        <TextField
          style={input}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          accessibilityLabel="E-mail"
        />
        {label(L().socle.login.password)}
        <PasswordField
          style={input}
          value={password}
          onChangeText={setPassword}
          textContentType="newPassword"
          accessibilityLabel={L().socle.login.passwordLabel}
        />
        {label(texts.again)}
        <PasswordField
          style={input}
          value={again}
          onChangeText={setAgain}
          textContentType="newPassword"
          accessibilityLabel={texts.againLabel}
          onSubmitEditing={() => void onSubmit()}
          returnKeyType="go"
        />
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{texts.passwordRule(MIN_PASSWORD)}</Text>

        {errorMessage ? (
          <Text accessibilityLiveRegion="polite" style={[styles.error, { color: theme.colors.danger }]}>
            {errorMessage}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: theme.colors.accent }, isSubmitting && styles.disabled]}
          onPress={() => void onSubmit()}
          disabled={isSubmitting}
        >
          <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>
            {isSubmitting ? texts.creating : texts.create}
          </Text>
        </Pressable>
      </View>

      <Pressable accessibilityRole="link" style={styles.link} onPress={() => router.back()}>
        <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{texts.haveAccount}</Text>
      </Pressable>
      <Link href="/settings" asChild>
        <Pressable accessibilityRole="link" style={styles.link}>
          <Text style={[styles.linkText, { color: theme.colors.inkSecondary }]}>
            {L().socle.login.server(Boolean(pcBaseUrl))}
          </Text>
        </Pressable>
      </Link>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '800', textAlign: 'center' },
  tagline: { fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 6, marginBottom: 24 },
  card: { borderWidth: 1, borderRadius: 20, padding: 20 },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginBottom: 6 },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16, marginBottom: 16 },
  hint: { fontSize: 12, lineHeight: 17, marginTop: -8, marginBottom: 12 },
  error: { fontSize: 13, marginBottom: 12 },
  button: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  disabled: { opacity: 0.6 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  link: { minHeight: 48, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 15, fontWeight: '500' },
});
