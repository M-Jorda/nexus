import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { L } from '../../i18n';
import { signOut, unsentChanges } from '../../lib/sign-out';
import { KeyboardModal } from '../ui/Keyboard';
import { PasswordField } from '../ui/TextField';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteMe } from '../../api/user.api';
import { apiErrorCode } from '../../api/client';

// Mel, 2026-11-04 — « peut-on se déconnecter de son compte ? ». What it
// empties and keeps: lib/sign-out.ts.
export function AccountSection({ email }: { email: string | null }) {
  const theme = useTheme();
  const texts = L().socle.settings.account;
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function onSignOut(): Promise<void> {
    if (busy) return;
    setBusy(true);
    const unsent = await unsentChanges().catch(() => 0);
    setBusy(false);
    Alert.alert(texts.confirmTitle, unsent > 0 ? texts.confirmUnsent(unsent) : texts.confirmBody, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: texts.signOut,
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          void signOut().finally(() => setBusy(false));
        },
      },
    ]);
  }

  return (
    <View style={styles.wrap}>
      {email ? <Text style={[styles.email, { color: theme.colors.inkPrimary }]}>{email}</Text> : null}
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{texts.hint}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        style={({ pressed }) => [
          styles.button,
          { borderColor: theme.colors.danger, borderRadius: theme.rounded.md },
          (pressed || busy) && styles.pressed,
        ]}
        onPress={() => void onSignOut()}
      >
        <Icon name="logOut" size={18} color={theme.colors.danger} />
        <Text style={[styles.buttonText, { color: theme.colors.danger }]}>{busy ? texts.working : texts.signOut}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        style={({ pressed }) => [styles.deleteLink, pressed && styles.pressed]}
        onPress={() => setDeleting(true)}
      >
        <Text style={[styles.deleteText, { color: theme.colors.inkSecondary }]}>{texts.delete}</Text>
      </Pressable>
      <DeleteAccountSheet open={deleting} onClose={() => setDeleting(false)} />
    </View>
  );
}

// Mel, 2026-11-04 — « Supprimer mon compte » (RGPD): everything, on the
// server (apps/api/src/services/account-service.ts), then the phone emptied
// as at a sign-out. The password, typed again, says it is really wanted.
function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const texts = L().socle.settings.account;
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  function close(): void {
    if (working) return;
    setPassword('');
    setError(null);
    onClose();
  }

  async function onDelete(): Promise<void> {
    if (working || !password) return;
    setWorking(true);
    setError(null);
    try {
      await deleteMe(password);
      await signOut(true);
      Alert.alert(texts.deletedTitle, texts.deletedBody);
    } catch (err) {
      const code = apiErrorCode(err);
      setError(
        code === 'WRONG_PASSWORD'
          ? texts.wrongPassword
          : code === 'OWNER_ACCOUNT'
            ? texts.ownerAccount
            : code === 'ERR_NETWORK' || code === 'ECONNABORTED'
              ? L().socle.login.unreachable
              : L().socle.login.failed,
      );
      setWorking(false);
    }
  }

  return (
    <KeyboardModal visible={open} transparent animationType="slide" onRequestClose={close}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={close}
      />
      <View
        accessibilityViewIsModal
        style={[styles.sheet, { backgroundColor: theme.colors.surfaceRaised, paddingBottom: insets.bottom + 16 }]}
      >
        <Text style={[styles.sheetTitle, { color: theme.colors.inkPrimary }]}>{texts.deleteTitle}</Text>
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{texts.deleteBody}</Text>
        <PasswordField
          value={password}
          onChangeText={setPassword}
          textContentType="password"
          accessibilityLabel={L().socle.login.passwordLabel}
          placeholder={L().socle.login.passwordLabel}
          placeholderTextColor={theme.colors.inkDisabled}
          onSubmitEditing={() => void onDelete()}
          style={[
            styles.input,
            {
              borderColor: theme.colors.borderHairline,
              borderRadius: theme.rounded.md,
              color: theme.colors.inkPrimary,
            },
          ]}
        />
        {error ? (
          <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: theme.colors.danger }]}>
            {error}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: working || !password }}
          disabled={working || !password}
          style={({ pressed }) => [
            styles.button,
            styles.filled,
            { backgroundColor: theme.colors.danger, borderColor: theme.colors.danger, borderRadius: theme.rounded.md },
            (pressed || working || !password) && styles.pressed,
          ]}
          onPress={() => void onDelete()}
        >
          <Text style={[styles.buttonText, { color: theme.colors.surfaceBase }]}>
            {working ? texts.working : texts.deleteConfirm}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.deleteLink} onPress={close}>
          <Text style={[styles.deleteText, { color: theme.colors.accentText }]}>{L().common.cancel}</Text>
        </Pressable>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  email: { fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  button: {
    minHeight: 48,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  buttonText: { fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  deleteLink: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 14, textDecorationLine: 'underline' },
  backdrop: { flex: 1 },
  sheet: { padding: 20, gap: 12, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  sheetTitle: { fontSize: 18, fontWeight: '700' },
  input: { minHeight: 52, borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  filled: { borderWidth: 0 },
});
