import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import type { GraphNode } from '@nexus/types';
import { useNote } from '../../hooks/useNotes';
import { useDream } from '../../hooks/useDreams';
import { CategoryChip } from '../ui/CategoryChip';
import { formatEntryTimestamp } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

export function GraphEntryDetailSheet({ node, onClose }: { node: GraphNode | null; onClose: () => void }) {
  const theme = useTheme();
  const noteId = node?.type === 'note' ? node.id : '';
  const dreamId = node?.type === 'dream' ? node.id : '';
  const { data: note, isLoading: isNoteLoading } = useNote(noteId, { enabled: noteId !== '' });
  const { data: dream, isLoading: isDreamLoading } = useDream(dreamId, { enabled: dreamId !== '' });

  const isLoading = node?.type === 'note' ? isNoteLoading : isDreamLoading;

  return (
    <KeyboardModal transparent animationType="slide" visible={node !== null} onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: theme.colors.surfaceRaised, borderTopLeftRadius: theme.rounded.lg, borderTopRightRadius: theme.rounded.lg }]}>
        <ScrollView contentContainerStyle={styles.content}>
          {isLoading && <Text style={[styles.loading, { color: theme.colors.inkSecondary }]}>{L().socle.hints.loading}</Text>}

          {!isLoading && node?.type === 'note' && note && (
            <>
              <View style={styles.chipRow}>
                {note.tags.map((tag) => (
                  <CategoryChip key={tag} label={tag} />
                ))}
              </View>
              <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{note.content}</Text>
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{formatEntryTimestamp(note.createdAt)}</Text>
            </>
          )}

          {!isLoading && node?.type === 'dream' && dream && (
            <>
              {dream.title && <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{dream.title}</Text>}
              <View style={styles.chipRow}>
                {dream.emotions.map((emotion) => (
                  <CategoryChip key={emotion} label={emotion} />
                ))}
              </View>
              <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{dream.narrative}</Text>
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{formatEntryTimestamp(dream.createdAt)}</Text>
            </>
          )}
        </ScrollView>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  sheet: {
    maxHeight: '70%',
  },
  content: {
    padding: 24,
    paddingBottom: 40,
  },
  loading: {
    fontSize: 15,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  body: {
    fontSize: 15,
    marginBottom: 16,
  },
  meta: {
    fontSize: 12,
  },
});
