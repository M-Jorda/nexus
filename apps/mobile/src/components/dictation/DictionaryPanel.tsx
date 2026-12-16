import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { addToDictionary, corrections, removeFromDictionary, useDictionary } from '../../lib/dictionary';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-11-03 — under the evening's transcript: each word Mel corrected
// is offered to the dictionary (« nexusse → NEXUS »), a word can be added by
// hand, and the dictionary's words can be removed. Gemini gets them next time
// (src/lib/dictionary.ts).
export function DictionaryPanel({ before, after }: { before: string; after: string }) {
  const colors = useTheme().colors;
  const words = useDictionary();
  const [typed, setTyped] = useState('');
  const known = (heard: string, word: string) =>
    words.some((entry) => entry.word === word && entry.heard.includes(heard.toLocaleLowerCase('fr-FR')));
  const changes = corrections(before, after);

  return (
    <View style={[styles.panel, { borderColor: colors.borderHairline }]}>
      {changes.length > 0 ? (
        <>
          <Text style={[styles.label, { color: colors.inkSecondary }]}>{L().dictee.dictionary.corrections}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {changes.map((change) => {
              const added = known(change.heard, change.word);
              return (
                <Pressable
                  key={`${change.heard}→${change.word}`}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: added }}
                  accessibilityLabel={L().dictee.dictionary.change(change.heard, change.word, added)}
                  disabled={added}
                  style={[styles.chip, { borderColor: added ? colors.borderHairline : colors.accent }]}
                  onPress={() => addToDictionary(change.word, change.heard)}
                >
                  <Text style={[styles.chipText, { color: colors.inkPrimary }]}>
                    <Text style={{ color: colors.inkSecondary }}>{change.heard}</Text> → {change.word}
                  </Text>
                  <Text style={[styles.chipAction, { color: added ? colors.successText : colors.accentText }]}>
                    {added ? L().dictee.dictionary.added : L().dictee.dictionary.add}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      ) : null}

      <View style={styles.addRow}>
        <TextField
          value={typed}
          onChangeText={setTyped}
          placeholder={L().dictee.dictionary.addWord}
          placeholderTextColor={colors.inkDisabled}
          accessibilityLabel={L().dictee.dictionary.addWord}
          returnKeyType="done"
          onSubmitEditing={() => {
            addToDictionary(typed);
            setTyped('');
          }}
          style={[styles.input, { borderColor: colors.borderHairline, color: colors.inkPrimary }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().dictee.dictionary.addThis}
          disabled={!typed.trim()}
          style={[styles.addButton, { borderColor: colors.accent }, !typed.trim() && styles.disabled]}
          onPress={() => {
            addToDictionary(typed);
            setTyped('');
          }}
        >
          <Text style={[styles.chipAction, { color: colors.accentText }]}>{L().dictee.dictionary.addShort}</Text>
        </Pressable>
      </View>

      {words.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Text style={[styles.label, styles.inline, { color: colors.inkSecondary }]}>DICO ({words.length})</Text>
          {words.map((entry) => (
            <Pressable
              key={entry.word}
              accessibilityRole="button"
              accessibilityLabel={L().dictee.dictionary.remove(entry.word)}
              style={[styles.word, { backgroundColor: colors.surfaceOverlay }]}
              onPress={() => removeFromDictionary(entry.word)}
            >
              <Text style={[styles.wordText, { color: colors.inkPrimary }]}>{entry.word} ×</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderTopWidth: 1, paddingTop: 10, gap: 8 },
  label: { fontSize: 12, fontWeight: '600', letterSpacing: 0.5 },
  inline: { alignSelf: 'center' },
  chips: { gap: 8, alignItems: 'center' },
  chip: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, gap: 2, minHeight: 44 },
  chipText: { fontSize: 14 },
  chipAction: { fontSize: 13, fontWeight: '600' },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, fontSize: 15 },
  addButton: { minHeight: 44, borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  word: { borderRadius: 10, paddingHorizontal: 10, minHeight: 36, justifyContent: 'center' },
  wordText: { fontSize: 14 },
});
