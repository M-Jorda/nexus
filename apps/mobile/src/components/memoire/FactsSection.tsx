import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { useRouter } from 'expo-router';
import type { FactSubject } from '../../offline/memoire-repo';
import { useAddFact, useDeleteFact, useFacts } from '../../hooks/useMemoire';
import { formatEntryTimestamp } from '../../lib/format';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { AiBadge } from './MemoireBits';
import { L } from '../../i18n';

// "Ce que je sais" on a Person's or a Place's card (Story 17.3, FR-35):
// newest first; tap opens the dictation it came from; long-press deletes.
export function FactsSection({ subject }: { subject: FactSubject }) {
  const theme = useTheme();
  const router = useRouter();
  const { data: facts, isError } = useFacts(subject);
  const addFact = useAddFact();
  const deleteFact = useDeleteFact();
  const [text, setText] = useState('');

  function add(): void {
    const trimmed = text.trim();
    if (!trimmed || addFact.isPending) {
      return;
    }
    addFact.mutate({ ...subject, text: trimmed }, { onSuccess: () => setText('') });
  }

  function confirmDelete(id: string, factText: string): void {
    Alert.alert(L().memoire.facts.deleteTitle, factText, [
      { text: L().common.cancel, style: 'cancel' },
      { text: L().common.delete, style: 'destructive', onPress: () => deleteFact.mutate(id) },
    ]);
  }

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>{L().memoire.facts.title}</Text>
      {!facts && isError ? (
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().memoire.facts.needsPc}</Text>
      ) : !facts || facts.length === 0 ? (
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().memoire.facts.nothing}</Text>
      ) : (
        facts.map((fact) => (
          <Pressable
            key={fact.id}
            accessibilityRole="button"
            accessibilityHint={fact.sourceNoteId ? L().memoire.facts.hintSource : L().memoire.facts.hint}
            style={[styles.factRow, { borderBottomColor: theme.colors.borderHairline }]}
            onPress={() => (fact.sourceNoteId ? router.push(`/notes/${fact.sourceNoteId}`) : undefined)}
            onLongPress={() => confirmDelete(fact.id, fact.text)}
          >
            <Text style={[styles.factText, { color: theme.colors.inkPrimary }]}>{fact.text}</Text>
            <View style={styles.metaRow}>
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                {formatEntryTimestamp(fact.createdAt)}
              </Text>
              {fact.origin === 'ai' ? <AiBadge /> : null}
            </View>
          </Pressable>
        ))
      )}
      <View style={[styles.field, { borderColor: theme.colors.borderHairline }]}>
        <TextField
          value={text}
          onChangeText={setText}
          onSubmitEditing={add}
          returnKeyType="done"
          placeholder={L().memoire.facts.add}
          placeholderTextColor={theme.colors.inkSecondary}
          accessibilityLabel={L().memoire.facts.newLabel}
          style={[styles.input, { color: theme.colors.inkPrimary }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().memoire.facts.addLabel}
          disabled={!text.trim()}
          style={[styles.iconButton, !text.trim() && styles.disabled]}
          onPress={add}
        >
          <Icon name="plus" size={20} color={theme.colors.accentText} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 8,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.32,
    marginBottom: 4,
  },
  factRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    minHeight: 48,
  },
  factText: {
    fontSize: 15,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  meta: {
    fontSize: 12,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    marginTop: 8,
    paddingLeft: 12,
    borderWidth: 1,
    borderRadius: 14,
  },
  input: {
    flex: 1,
    minHeight: 48,
    fontSize: 14,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
});
