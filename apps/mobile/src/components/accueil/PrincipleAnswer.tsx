import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import type { Principle } from '@nexus/types';
import { useCreateNote } from '../../hooks/useNotes';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-10 — « si on veut on peut y répondre, mais pas nécessairement »:
// the day's question, an answer only on demand, kept as a note (the
// principle and the question on top), « Pour NEXUS » since 2026-10-12.
export function PrincipleAnswer({ principle }: { principle: Principle }) {
  const theme = useTheme();
  const createNote = useCreateNote();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(false);

  async function save(): Promise<void> {
    const answer = text.trim();
    if (!answer || createNote.isPending) return;
    try {
      // Mel, 2026-10-12: an answer to the app, « Pour NEXUS » (not to sort).
      await createNote.mutateAsync({
        content: `Principe ${principle.number} — ${principle.title}\n${principle.question}\n\n${answer}`,
        forApp: true,
      });
      setText('');
      setOpen(false);
      setSaved(true);
    } catch {
      Alert.alert(L().common.error, L().accueil.principle.failed);
    }
  }

  if (saved) {
    return <Text style={[styles.link, { color: theme.colors.inkSecondary }]}>{L().accueil.principle.kept}</Text>;
  }
  if (!open) {
    return (
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setOpen(true)}>
        <Text style={[styles.link, { color: theme.colors.accentText }]}>{L().accueil.principle.answer}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.box}>
      <TextField
        accessibilityLabel={L().accueil.principle.label}
        value={text}
        onChangeText={setText}
        placeholder={L().accueil.principle.placeholder}
        placeholderTextColor={theme.colors.inkDisabled}
        multiline
        autoFocus
        textAlignVertical="top"
        style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
      />
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" style={styles.cancel} onPress={() => setOpen(false)}>
          <Text style={{ color: theme.colors.inkSecondary }}>{L().accueil.principle.later}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={!text.trim() || createNote.isPending}
          style={[styles.save, { backgroundColor: theme.colors.accent }, !text.trim() && styles.disabled]}
          onPress={() => void save()}
        >
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().accueil.principle.keep}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 13, fontWeight: '600', marginBottom: 4 },
  box: { gap: 8, marginBottom: 4 },
  input: { minHeight: 72, borderWidth: 1, borderRadius: 12, padding: 10, fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  cancel: { minHeight: 40, paddingHorizontal: 12, justifyContent: 'center' },
  save: { minHeight: 40, paddingHorizontal: 16, borderRadius: 10, justifyContent: 'center' },
  saveText: { fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.4 },
});
