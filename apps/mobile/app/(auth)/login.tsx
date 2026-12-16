import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PasswordField, TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { Link, useRouter } from 'expo-router';
import { useAuthStore } from '../../src/store/auth.store';
import { useUiStore } from '../../src/store/ui.store';
import * as secureStore from '../../src/lib/secure-store';
import * as authApi from '../../src/api/auth.api';
import { apiErrorCode } from '../../src/api/client';
import { useTheme } from '../../src/theme/useTheme';
import { runSync } from '../../src/offline/sync-executor';
import { L } from '../../src/i18n';

export default function LoginScreen() {
  const router = useRouter();
  const theme = useTheme();
  const setSession = useAuthStore((state) => state.setSession);
  const pcBaseUrl = useUiStore((state) => state.pcBaseUrl);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function onSubmit(): Promise<void> {
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const result = await authApi.login(email, password);

      if ('requiresTOTP' in result) {
        // TOTP entry UI is not in this story's scope (Story 1.3's flow has
        // no mobile client yet) — surface a clear message rather than
        // silently failing.
        setErrorMessage(L().socle.login.twoFactor);
        return;
      }

      // Persist before updating the reactive auth store: Stack.Protected in
      // app/_layout.tsx redirects to (tabs) as soon as the store flips to
      // authenticated, so a SecureStore write failure after that point would
      // strand the app on an authenticated screen with no refresh token ever
      // persisted (silently logged out on the next app restart).
      await secureStore.setRefreshToken(result.refreshToken);
      setSession(result.accessToken, result.user);
      // Otherwise any record still pending_sync from before this login (e.g.
      // a reconnect-triggered sync that itself hit a 401 and forced this
      // re-login, per sync-executor.ts's runSync — access token expiry and a
      // stale/rotated refresh token both clear the session) stays stuck
      // until the next disconnect->reconnect transition, which may never
      // come while the device stays continuously online.
      void runSync();
      router.replace('/(tabs)');
    } catch (err) {
      const code = apiErrorCode(err);
      if (code === 'INVALID_CREDENTIALS') {
        setErrorMessage(L().socle.login.invalid);
      } else if (code === 'ERR_NETWORK' || code === 'ECONNABORTED') {
        setErrorMessage(L().socle.login.unreachable);
      } else {
        setErrorMessage(L().socle.login.failed);
      }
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

  // Mel, 2026-09-25: the login screen predated the v2 identity (uncoloured
  // text, no surface) — now the same look as the rest of the app.
  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>NEXUS</Text>
      <Text style={[styles.tagline, { color: theme.colors.inkSecondary }]}>{L().socle.login.tagline}</Text>

      <View
        style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
      >
        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().socle.login.email}</Text>
        <TextField
          style={input}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          accessibilityLabel="E-mail"
          placeholder={L().socle.hints.emailPlaceholder}
          placeholderTextColor={theme.colors.inkDisabled}
        />

        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().socle.login.password}</Text>
        <PasswordField
          style={input}
          value={password}
          onChangeText={setPassword}
          textContentType="password"
          accessibilityLabel={L().socle.login.passwordLabel}
          onSubmitEditing={() => void onSubmit()}
          returnKeyType="go"
        />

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
            {isSubmitting ? L().socle.login.signingIn : L().socle.login.signIn}
          </Text>
        </Pressable>
      </View>

      {/* Mel, 2026-11-04 (NEXUS Alpha): a friend's first time, with Mel's code. */}
      <Link href="/register" asChild>
        <Pressable accessibilityRole="link" style={styles.link}>
          <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{L().socle.register.link}</Text>
        </Pressable>
      </Link>

      <Link href="/settings" asChild>
        <Pressable accessibilityRole="link" style={styles.link}>
          <Text style={[styles.linkText, { color: theme.colors.accentText }]}>
            {L().socle.login.server(Boolean(pcBaseUrl))}
          </Text>
        </Pressable>
      </Link>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 24,
    justifyContent: 'center',
  },
  title: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 4,
    textAlign: 'center',
  },
  tagline: {
    fontSize: 15,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 32,
  },
  card: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.32,
    marginBottom: 6,
  },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 16,
    marginBottom: 16,
  },
  error: {
    fontSize: 13,
    marginBottom: 12,
  },
  button: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  disabled: {
    opacity: 0.6,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  link: {
    minHeight: 48,
    marginTop: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 15,
    fontWeight: '500',
  },
});
