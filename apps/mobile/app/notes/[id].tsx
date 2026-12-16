import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { Note } from '@nexus/types';
import { useDeleteNote, useNote, useNotesList } from '../../src/hooks/useNotes';
import { useResortNote, useSetNoteChoice } from '../../src/hooks/useNoteGenres';
import { CategoryChip } from '../../src/components/ui/CategoryChip';
import { NoteEditModal } from '../../src/components/capture/NoteEditModal';
import { NotePlace } from '../../src/components/esprit/NotePlace';
import { NoteChecklist } from '../../src/components/esprit/NoteChecklist';
import { formatEntryTimestamp } from '../../src/lib/format';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

export default function NoteDetailScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { data: note, isLoading, isError } = useNote(id ?? '');
  const deleteNote = useDeleteNote();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const resort = useResortNote();
  const setChoice = useSetNoteChoice();

  // Mel, 2026-10-06 — what the AI drew from it was wrong (a dinner filed as
  // a task): undone, and the note read again.
  function onResort(): void {
    if (!note || resort.isPending) return;
    Alert.alert(L().notes.note.resortTitle, L().notes.note.resortBody, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().notes.note.resort,
        onPress: () =>
          resort.mutate(note.id, {
            onSuccess: () => Alert.alert(L().notes.note.started, L().notes.note.startedBody),
            onError: () => Alert.alert(L().notes.note.pcAway, L().notes.note.pcAwayBody),
          }),
      },
    ]);
  }

  function onDelete(): void {
    if (!note || deleteNote.isPending) {
      return;
    }
    Alert.alert(L().notes.note.deleteTitle, L().common.irreversible, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () => {
          deleteNote.mutate(note.id, {
            onSuccess: () => router.back(),
            onError: () => Alert.alert(L().common.error, L().common.deleteFailed),
          });
        },
      },
    ]);
  }

  if (isLoading) {
    return (
      <View style={styles.center}>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().common.loading}</Text>
      </View>
    );
  }

  if (isError || !note) {
    return (
      <View style={styles.center}>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().notes.note.notFound}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.chips}>
        {note.tags.map((tag) => (
          <CategoryChip key={tag} label={tag} />
        ))}
      </View>
      {/* Mel, 2026-10-21 — its "- [ ]" lines as boxes to tick. */}
      <NoteChecklist note={note} />
      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{formatEntryTimestamp(note.createdAt)}</Text>
      {/* Mel, 2026-10-05 — its place in Esprit. */}
      <NotePlace note={note} />
      {/* Mel, 2026-10-17 — a fiche and the notes it sums up. */}
      <FicheLinks note={note} />

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          style={[styles.editButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
          onPress={() => setIsEditOpen(true)}
        >
          <Text style={[styles.editButtonText, { color: theme.colors.accentForeground }]}>{L().notes.note.edit}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={deleteNote.isPending}
          style={[styles.deleteButton, { borderRadius: theme.rounded.md }]}
          onPress={onDelete}
        >
          <Text style={[styles.deleteButtonText, { color: theme.colors.danger }]}>
            {deleteNote.isPending ? L().common.deleting : L().common.delete}
          </Text>
        </Pressable>
      </View>

      {/* Mel, 2026-10-10 — « archiver des notes qui ne me servent plus »:
          out of the list, kept and searchable. */}
      <Pressable
        accessibilityRole="button"
        disabled={setChoice.isPending}
        style={styles.resort}
        onPress={() =>
          setChoice.mutate(
            { id: note.id, choice: { archived: !note.archivedAt } },
            { onSuccess: () => (note.archivedAt ? undefined : router.back()) },
          )
        }
      >
        <Text style={[styles.resortText, { color: theme.colors.accentText }]}>
          {note.archivedAt ? L().notes.note.unarchive : L().notes.note.archive}
        </Text>
      </Pressable>

      {/* A fiche is never sorted: Mel's notes are (no task made twice). */}
      {note.pendingTranscription || note.sourceIds?.length ? null : (
        <Pressable accessibilityRole="button" disabled={resort.isPending} style={styles.resort} onPress={onResort}>
          <Text style={[styles.resortText, { color: theme.colors.accentText }]}>
            {resort.isPending ? L().notes.note.sending : L().notes.note.resortButton}
          </Text>
        </Pressable>
      )}

      <NoteEditModal open={isEditOpen} note={note} onClose={() => setIsEditOpen(false)} />
    </ScrollView>
  );
}

// Mel, 2026-10-17 — « l'IA fait une note raccourcie et explicite de ma
// note »: a fiche shows the notes it was written from; one of Mel's notes,
// the fiche that sums it up.
function FicheLinks({ note }: { note: Note }) {
  const theme = useTheme();
  const router = useRouter();
  const { data: notes = [] } = useNotesList();
  const sources = note.sourceIds?.length
    ? notes.filter((other) => note.sourceIds!.includes(other.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    : [];
  const fiche = note.sourceIds?.length ? undefined : notes.find((other) => other.sourceIds?.includes(note.id));
  const shown = fiche ? [fiche] : sources;
  if (!note.sourceIds?.length && !fiche) return null;
  const count = note.sourceIds?.length ?? 0;
  return (
    <View style={[styles.links, { borderColor: theme.colors.borderHairline }]}>
      <Text style={[styles.linksTitle, { color: theme.colors.inkSecondary }]}>
        {fiche ? L().notes.note.inFiche : L().notes.note.ficheFrom(count)}
      </Text>
      {shown.map((other) => (
        <Pressable
          key={other.id}
          accessibilityRole="button"
          style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}
          onPress={() => router.push(`/notes/${other.id}`)}
        >
          <Text style={[styles.linkText, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
            {other.content}
          </Text>
          <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
            {formatEntryTimestamp(other.createdAt)}
          </Text>
        </Pressable>
      ))}
      {!fiche && shown.length < count ? (
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
          {count - shown.length} note{count - shown.length > 1 ? 's' : ''} supprimée
          {count - shown.length > 1 ? 's' : ''}.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  links: { borderTopWidth: 1, marginTop: 16, paddingTop: 12, gap: 4 },
  linksTitle: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1, marginBottom: 4 },
  link: { minHeight: 48, justifyContent: 'center', paddingVertical: 6 },
  linkText: { fontSize: 14 },
  container: {
    flex: 1,
  },
  content: {
    padding: 24,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginBottom: 12,
  },
  meta: {
    fontSize: 12,
  },
  resort: { minHeight: 48, justifyContent: 'center', alignItems: 'center', marginTop: 12 },
  resortText: { fontSize: 15, fontWeight: '600' },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 24,
  },
  editButton: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignSelf: 'flex-start',
  },
  editButtonText: {
    fontWeight: '500',
  },
  deleteButton: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignSelf: 'flex-start',
  },
  deleteButtonText: {
    fontWeight: '500',
  },
});
