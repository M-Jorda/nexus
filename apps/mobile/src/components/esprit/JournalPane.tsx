import { Alert, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { AiAction } from '@nexus/types';
import { useAiActions, useUndoAiAction } from '../../hooks/useMemoire';
import { formatEntryTimestamp } from '../../lib/format';
import { EmptyState, MemoireOffline } from '../memoire/MemoireBits';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

interface Group {
  key: string;
  noteId: string | null;
  excerpt: string | null;
  createdAt: string;
  data: AiAction[];
}

// Actions arrive newest first; one sort writes all of a note's actions at
// once, so consecutive rows with the same source note form one group.
function groupByNote(actions: AiAction[]): Group[] {
  const groups: Group[] = [];
  for (const action of actions) {
    const last = groups[groups.length - 1];
    if (last && last.noteId !== null && last.noteId === action.sourceNoteId) {
      last.data.push(action);
    } else {
      groups.push({
        key: action.id,
        noteId: action.sourceNoteId,
        excerpt: action.sourceNoteExcerpt,
        createdAt: action.createdAt,
        data: [action],
      });
    }
  }
  return groups;
}

function entityRoute(action: AiAction): string | null {
  switch (action.entityType) {
    case 'task':
      return '/memoire?tab=taches';
    case 'card':
      return `/cards/${action.entityId}`;
    case 'person':
      return `/people/${action.entityId}`;
    case 'place':
      return `/places/${action.entityId}`;
    default:
      // A fact has no screen of its own; its dictation is the group header.
      return null;
  }
}

// Esprit → Journal (Story 17.4, FR-42): "Ce que l'IA a fait", grouped by
// dictation, each action undoable. Undoing a created person or place removes
// its card and its facts, so that one asks first; everything else is one tap.
export function JournalPane() {
  const theme = useTheme();
  const router = useRouter();
  const { data: actions, isError, refetch, isRefetching } = useAiActions();
  const undo = useUndoAiAction();

  function onUndo(action: AiAction): void {
    const run = () =>
      undo.mutate(action.id, {
        onError: () => Alert.alert(L().common.error, L().notes.journal.undoFailed),
      });
    if (action.action === 'create' && (action.entityType === 'person' || action.entityType === 'place')) {
      Alert.alert(L().notes.journal.undoTitle, L().notes.journal.undoBody(action.summary), [
        { text: L().notes.journal.keep, style: 'cancel' },
        { text: L().common.delete, style: 'destructive', onPress: run },
      ]);
      return;
    }
    run();
  }

  if (!actions && isError) {
    return <MemoireOffline />;
  }

  return (
    <SectionList
      sections={groupByNote(actions ?? [])}
      keyExtractor={(action) => action.id}
      contentContainerStyle={styles.listContent}
      stickySectionHeadersEnabled={false}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
      ListEmptyComponent={<EmptyState text={L().notes.journal.empty} />}
      renderSectionHeader={({ section }) => (
        <Pressable
          accessibilityRole={section.noteId ? 'button' : 'text'}
          accessibilityHint={section.noteId ? L().notes.journal.openDictation : undefined}
          disabled={!section.noteId}
          style={styles.header}
          onPress={() => section.noteId && router.push(`/notes/${section.noteId}`)}
        >
          <Text style={[styles.headerText, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
            {section.excerpt
              ? `« ${section.excerpt}${section.excerpt.length >= 60 ? '…' : ''} »`
              : L().notes.journal.deleted}
          </Text>
          <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
            {formatEntryTimestamp(section.createdAt)}
          </Text>
        </Pressable>
      )}
      renderItem={({ item: action }) => {
        const undone = action.status === 'undone';
        const route = undone ? null : entityRoute(action);
        return (
          <View style={[styles.row, { borderBottomColor: theme.colors.borderHairline }]}>
            <Pressable
              accessibilityRole={route ? 'button' : 'text'}
              disabled={!route}
              style={styles.rowMain}
              onPress={() => route && router.push(route)}
            >
              <Text
                style={[
                  styles.summary,
                  { color: undone ? theme.colors.inkSecondary : theme.colors.inkPrimary },
                  undone && styles.undone,
                ]}
              >
                {action.summary}
              </Text>
              {undone ? (
                <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().notes.journal.undone}</Text>
              ) : null}
            </Pressable>
            {action.status === 'applied' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={L().notes.journalUndo.undo(action.summary)}
                disabled={undo.isPending && !undo.isPaused}
                style={styles.undoButton}
                onPress={() => onUndo(action)}
              >
                <Text style={[styles.undoText, { color: theme.colors.accentText }]}>{L().common.cancel}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  header: {
    paddingTop: 16,
    paddingBottom: 4,
    gap: 2,
  },
  headerText: {
    fontSize: 14,
    fontStyle: 'italic',
  },
  meta: {
    fontSize: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderBottomWidth: 1,
  },
  rowMain: {
    flex: 1,
    paddingVertical: 8,
  },
  summary: {
    fontSize: 15,
  },
  undone: {
    textDecorationLine: 'line-through',
  },
  undoButton: {
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
