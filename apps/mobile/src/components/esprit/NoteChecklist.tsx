import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Note } from '@nexus/types';
import { useUpdateNote } from '../../hooks/useNotes';
import {
  checklistLines,
  clearTicked,
  hasBoxes,
  isShoppingList,
  looksLikeList,
  toBoxes,
  toggleLine,
} from '../../lib/checklist';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-21 — « cocher un article au magasin, vider les achetés »: a
// note's text, its "- [ ] item" lines as boxes to tick (lib/checklist.ts);
// a list written with dashes can become boxes, the shopping list grows by
// voice. Without boxes, the text as before.
export function NoteChecklist({ note }: { note: Note }) {
  const theme = useTheme();
  const router = useRouter();
  const update = useUpdateNote();
  const save = (content: string) => {
    if (content !== note.content) update.mutate({ id: note.id, content });
  };
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };
  const link = { color: theme.colors.accentText };
  const boxes = hasBoxes(note.content);
  const ticked = boxes ? checklistLines(note.content).filter((line) => line.kind === 'box' && line.checked).length : 0;
  const shopping = isShoppingList(note.content) && !note.archivedAt;

  return (
    <View style={styles.wrap}>
      {boxes ? (
        checklistLines(note.content).map((line) =>
          line.kind === 'text' ? (
            line.text.trim() ? (
              <Text key={line.index} style={[styles.text, ink]}>
                {line.text}
              </Text>
            ) : null
          ) : (
            <Pressable
              key={line.index}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: line.checked }}
              accessibilityLabel={line.text}
              disabled={update.isPending}
              onPress={() => save(toggleLine(note.content, line.index))}
              style={styles.box}
            >
              <Text style={[styles.mark, line.checked ? soft : link]}>{line.checked ? '☑' : '☐'}</Text>
              <Text style={[styles.item, line.checked ? [soft, styles.done] : ink]}>{line.text}</Text>
            </Pressable>
          ),
        )
      ) : (
        <Text style={[styles.text, ink]}>{note.content}</Text>
      )}

      <View style={styles.actions}>
        {ticked > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => save(clearTicked(note.content))} style={styles.action}>
            <Text style={[styles.actionText, link]}>Vider les cochés ({ticked})</Text>
          </Pressable>
        ) : null}
        {looksLikeList(note.content) ? (
          <Pressable accessibilityRole="button" onPress={() => save(toBoxes(note.content))} style={styles.action}>
            <Text style={[styles.actionText, link]}>{L().notes.capture.toChecklist}</Text>
          </Pressable>
        ) : null}
        {shopping ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/dictate', params: { mode: 'courses' } })}
            style={styles.action}
          >
            <Text style={[styles.actionText, link]}>{L().notes.capture.addByVoice}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 16, gap: 2 },
  text: { fontSize: 15, lineHeight: 22 },
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  mark: { fontSize: 20 },
  item: { flex: 1, fontSize: 15, lineHeight: 21 },
  done: { textDecorationLine: 'line-through' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 6 },
  action: { minHeight: 40, justifyContent: 'center' },
  actionText: { fontSize: 14, fontWeight: '600' },
});
