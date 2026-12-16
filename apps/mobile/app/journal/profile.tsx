import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { journalApi } from '../../src/api/journal.api';
import { cachedProfile, rememberProfile } from '../../src/ai/journal-here';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Mel, 2026-10-06 — what the PC's Claude knows of Mel from the journal:
// readable, correctable (Claude keeps Mel's corrections), refreshed after
// each Sunday summary or on demand. Online only: it lives on the PC.
export default function JournalProfileScreen() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  // Mel, 2026-10-12: kept on the phone each time it is read, so Gemini knows
  // it away from the PC (src/ai/journal-here.ts) — and so does this screen.
  const { data: read, isLoading } = useQuery({
    queryKey: ['journal', 'profile'],
    queryFn: async () => {
      try {
        const fromPc = await journalApi.profile();
        await rememberProfile(fromPc?.content ?? null);
        return { profile: fromPc, away: false };
      } catch {
        const kept = await cachedProfile();
        return { profile: kept ? { content: kept, updatedAt: '' } : null, away: true };
      }
    },
  });
  const profile = read?.profile ?? null;
  const isError = read?.away ?? false;
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? profile?.content ?? '';
  const save = useMutation({
    mutationFn: () => journalApi.saveProfile(text),
    onSuccess: async () => {
      setDraft(null);
      await queryClient.invalidateQueries({ queryKey: ['journal', 'profile'] });
    },
  });
  const refresh = useMutation({
    mutationFn: journalApi.refreshProfile,
    onSuccess: async () => {
      setDraft(null);
      await queryClient.invalidateQueries({ queryKey: ['journal', 'profile'] });
    },
  });

  const button = (label: string, onPress: () => void, busy: boolean, primary = true) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      style={[
        styles.button,
        primary ? { backgroundColor: theme.colors.accent } : { borderColor: theme.colors.accent, borderWidth: 1.5 },
        busy && styles.busy,
      ]}
      onPress={onPress}
    >
      {busy ? (
        <ActivityIndicator color={primary ? theme.colors.accentForeground : theme.colors.accentText} />
      ) : (
        <Text style={[styles.buttonText, { color: primary ? theme.colors.accentForeground : theme.colors.accentText }]}>
          {label}
        </Text>
      )}
    </Pressable>
  );

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().journal.profileHint}</Text>
      {isLoading ? <ActivityIndicator color={theme.colors.accentText} /> : null}
      {isError ? <Text style={[styles.hint, { color: theme.colors.danger }]}>{L().journal.profileAway}</Text> : null}
      {!isLoading && !isError && !profile && draft === null ? (
        <Text style={[styles.hint, { color: theme.colors.inkPrimary }]}>{L().journal.profileEmpty}</Text>
      ) : null}
      {!isError ? (
        <TextField
          accessibilityLabel={L().journal.profileLabel}
          value={text}
          onChangeText={setDraft}
          multiline
          textAlignVertical="top"
          placeholder={L().journal.profilePlaceholder}
          placeholderTextColor={theme.colors.inkDisabled}
          style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
        />
      ) : profile ? (
        <Text style={[styles.hint, { color: theme.colors.inkPrimary }]}>{profile.content}</Text>
      ) : null}
      <View style={styles.actions}>
        {draft !== null ? button(L().journal.saveCorrections, () => save.mutate(), save.isPending) : null}
        {button(
          refresh.isPending ? L().journal.rereading : L().journal.update,
          () => refresh.mutate(),
          refresh.isPending,
          draft === null,
        )}
      </View>
      {save.isError || refresh.isError ? (
        <Text style={[styles.hint, { color: theme.colors.danger }]}>{L().journal.unavailable}</Text>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 48 },
  hint: { fontSize: 14, lineHeight: 20 },
  input: { minHeight: 320, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15, lineHeight: 22 },
  actions: { gap: 10 },
  button: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
  busy: { opacity: 0.6 },
});
