import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Note, NoteGenre } from '@nexus/types';
import { useNotesList } from '../../hooks/useNotes';
import {
  useClassifyNow,
  useGenreAction,
  useNoteGenres,
  useRereadOldNotes,
  useSortNow,
} from '../../hooks/useNoteGenres';
import { genrePlan, hasOldGenres } from '../../lib/five-genres';
import { formatEntryTimestamp } from '../../lib/format';
import { genreColor } from '../../lib/genre-colors';
import { CaptureSheet } from '../capture/CaptureSheet';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { ComposeField } from './ComposeField';
import { EntryList } from './EntryList';
import { L } from '../../i18n';

type Filter = 'all' | 'high' | 'none' | 'originals' | string;

// The AI sort went live on this day (API catch-up-service.ts): older notes
// are never sorted, so they don't wait for it.
const SORT_SINCE = Date.parse('2026-09-25T00:00:00Z');

const rank = (note: Note) => (note.importance === 'high' ? 0 : 1);

// When a note was written — for a fiche, its latest note (Mel, 2026-10-17).
function latestOf(note: Note, createdOf: ReadonlyMap<string, string>): string {
  return (note.sourceIds ?? []).reduce((latest, id) => {
    const at = createdOf.get(id) ?? '';
    return at > latest ? at : latest;
  }, note.createdAt);
}

// Esprit → Notes (Story 15.2): the notes list from the former Capture tab.
// The compose row replaces the removed "+" button and opens the capture
// sheet (text or voice, note or dream). Mel, 2026-10-05 — the important
// notes first, filtered by genre (the AI's, coloured, named); the notes
// written only to feed the app hidden unless asked; what's waiting for Mel
// (genres proposed, notes to file) on top. Mel, 2026-10-17: Mel's notes go
// « Pour NEXUS » once the AI has summed them up in a fiche — the fiches are
// what the list shows, each where its latest note would be.
export function NotesPane({ onSearch }: { onSearch: () => void }) {
  const theme = useTheme();
  const router = useRouter();
  const query = useNotesList();
  const { data: genres = [] } = useNoteGenres();
  const classify = useClassifyNow();
  const sortNow = useSortNow();
  const [sheet, setSheet] = useState<'text' | 'voice' | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const onQuickCapture = () => setSheet('text');

  const byId = useMemo(() => new Map(genres.map((genre) => [genre.id, genre])), [genres]);
  const active = genres.filter((genre) => genre.status === 'active');
  const proposed = genres.filter((genre) => genre.status === 'proposed');
  const notes = query.data ?? [];
  // Mel, 2026-10-06 — waiting for the AI (not on the PC yet, or not sorted).
  const toSort = notes.filter(
    (note) =>
      note.pendingSync ||
      (note.sortedAt === null && !note.pendingTranscription && Date.parse(note.createdAt) >= SORT_SINCE),
  ).length;
  const toFile = notes.filter((note) => !note.archivedAt && (note.genreProposal?.options.length ?? 0) > 0);
  // Mel, 2026-11-02 — one place for what the list doesn't show: the notes
  // written for the app or summed up in a fiche, and the archived ones.
  const originals = notes.filter((note) => note.importance === 'app' || note.archivedAt).length;
  const starred = notes.some((note) => note.importance === 'high' && !note.archivedAt);
  const unfiled = notes.some((note) => !note.genreId && note.importance !== 'app' && !note.archivedAt);
  const genreAction = useGenreAction();
  const reread = useRereadOldNotes();

  // A fiche stands where its latest note would; Mel's notes summed up in one.
  const createdOf = useMemo(() => new Map(notes.map((note) => [note.id, note.createdAt])), [notes]);
  const summed = useMemo(() => new Set(notes.flatMap((note) => note.sourceIds ?? [])), [notes]);
  const visible = useMemo(() => {
    const kept = notes.filter((note) => {
      if (filter === 'originals') return note.importance === 'app' || !!note.archivedAt;
      if (note.archivedAt || note.importance === 'app') return false;
      if (filter === 'high') return note.importance === 'high';
      if (filter === 'none') return !note.genreId;
      if (filter !== 'all') return note.genreId === filter;
      return true;
    });
    // The important ones lead, then the newest (a fiche by its latest note).
    return kept
      .map((note, index) => ({ note, index, at: latestOf(note, createdOf) }))
      .sort((a, b) => rank(a.note) - rank(b.note) || b.at.localeCompare(a.at) || a.index - b.index)
      .map(({ note }) => note);
  }, [notes, filter, createdOf]);

  const soft = theme.colors.inkSecondary;
  const chip = (value: Filter, label: string, genre?: NoteGenre) => {
    const selected = filter === value;
    const colour = genre ? genreColor(genre.color, theme.scheme) : null;
    return (
      <Pressable
        key={value}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        onPress={() => setFilter(selected && value !== 'all' ? 'all' : value)}
        style={[
          styles.chip,
          { borderColor: colour ?? theme.colors.borderHairline },
          selected && { backgroundColor: colour ?? theme.colors.accent, borderColor: colour ?? theme.colors.accent },
        ]}
      >
        {colour && !selected ? <View style={[styles.dot, { backgroundColor: colour }]} /> : null}
        <Text
          style={[
            styles.chipText,
            {
              color: selected
                ? genre
                  ? theme.colors.surfaceBase
                  : theme.colors.accentForeground
                : theme.colors.inkPrimary,
            },
          ]}
        >
          {label}
        </Text>
      </Pressable>
    );
  };

  const banner = (label: string, onPress: () => void, busy = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={[styles.banner, { backgroundColor: theme.colors.surfaceOverlay }, busy && styles.busy]}
    >
      <Text style={[styles.bannerText, { color: theme.colors.inkPrimary }]}>{label}</Text>
      <Icon name="chevronRight" size={18} color={theme.colors.accentText} />
    </Pressable>
  );

  // Mel, 2026-10-12 — the files kept on the PC (a contract, a ticket): read
  // by the AI, filed « Pour NEXUS ». Mel, 2026-10-21: a small folder, not a
  // whole line.
  const filesChip = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={L().notes.list.files}
      onPress={() => router.push('/files')}
      style={[styles.chip, { borderColor: theme.colors.borderHairline }]}
    >
      <Icon name="folder" size={14} color={soft} />
    </Pressable>
  );

  const header = (
    <View style={styles.header}>
      {/* Mel, 2026-11-02 — Notes is first for finding something again. */}
      <Pressable
        accessibilityRole="search"
        accessibilityLabel={L().notes.list.search}
        style={[styles.search, { backgroundColor: theme.colors.surfaceOverlay }]}
        onPress={onSearch}
      >
        <Icon name="search" size={16} color={soft} />
        <Text style={[styles.searchText, { color: soft }]}>{L().notes.list.searchHint}</Text>
      </Pressable>
      {hasOldGenres(genres)
        ? banner(
            genreAction.isPending ? L().notes.list.sortingGenres : L().notes.list.fiveGenres,
            () =>
              genreAction.mutate(async (api) => {
                for (const step of genrePlan(genres)) {
                  await api.update(step.keep, { name: step.name, description: step.description });
                  for (const id of step.merge) await api.merge(id, step.keep);
                }
              }),
            genreAction.isPending,
          )
        : null}
      {active.length > 0 && !hasOldGenres(genres) && !reread.done
        ? banner(
            reread.isPending ? L().notes.list.rereading : L().notes.list.reread,
            () => reread.mutate(),
            reread.isPending,
          )
        : null}
      {reread.isError ? (
        <Text style={[styles.meta, { color: theme.colors.danger }]}>{L().notes.list.rereadNeedsPc}</Text>
      ) : null}
      {genres.length === 0 && notes.length > 0
        ? banner(
            classify.isPending || classify.waiting ? L().notes.list.reading : L().notes.list.classify,
            () => classify.mutate(),
            classify.isPending || classify.waiting,
          )
        : null}
      {active.length === 0 && proposed.length > 0
        ? banner(L().notes.list.proposed(proposed.length), () => router.push('/notes/genres'))
        : null}
      {toSort > 0 || sortNow.isPending || sortNow.waiting
        ? banner(
            sortNow.isPending || sortNow.waiting ? L().notes.list.working : L().notes.list.toSort(toSort),
            () => sortNow.mutate(),
            sortNow.isPending || sortNow.waiting,
          )
        : null}
      {sortNow.isError ? (
        <Text style={[styles.meta, { color: theme.colors.danger }]}>{L().notes.list.noAi}</Text>
      ) : null}
      {active.length > 0 && toFile.length > 0
        ? banner(L().notes.list.toFile(toFile.length), () => router.push('/notes/sort'))
        : null}
      {classify.isError ? (
        <Text style={[styles.meta, { color: theme.colors.danger }]}>{L().notes.list.noAi}</Text>
      ) : null}
      {active.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {filesChip}
          {chip('all', L().notes.list.all)}
          {starred ? chip('high', L().notes.list.important) : null}
          {active.map((genre) => chip(genre.id, genre.name, genre))}
          {unfiled ? chip('none', L().notes.list.noGenre) : null}
          {originals > 0 ? chip('originals', L().notes.list.originals(originals)) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().notes.list.manageGenres}
            onPress={() => router.push('/notes/genres')}
            style={[styles.chip, { borderColor: theme.colors.borderHairline }]}
          >
            <Icon name="settings" size={14} color={soft} />
          </Pressable>
        </ScrollView>
      ) : (
        <View style={[styles.chips, styles.row]}>{filesChip}</View>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <ComposeField
        placeholder={L().notes.list.newNote}
        icon="mic"
        iconLabel={L().notes.list.dictate}
        onPress={onQuickCapture}
        onIconPress={() => setSheet('voice')}
      />
      <EntryList
        query={{ ...query, data: query.data ? visible : undefined }}
        href={(note) => `/notes/${note.id}`}
        emptyText={filter === 'all' ? L().notes.list.emptyAll : L().notes.list.empty}
        ctaLabel={L().notes.list.newNoteCta}
        onCta={onQuickCapture}
        header={header}
        leading={(note) => {
          const genre = note.genreId ? byId.get(note.genreId) : undefined;
          return (
            <View
              style={[
                styles.bar,
                { backgroundColor: genre ? genreColor(genre.color, theme.scheme) : theme.colors.borderHairline },
              ]}
            />
          );
        }}
      >
        {(note) => {
          const genre = note.genreId ? byId.get(note.genreId) : undefined;
          return (
            <>
              {note.pendingTranscription ? (
                <Text style={[styles.pendingTranscription, { color: soft }]}>
                  {L().notes.list.pendingTranscription}
                </Text>
              ) : (
                <Text
                  style={[
                    styles.content,
                    { color: theme.colors.inkPrimary },
                    note.importance === 'high' && styles.important,
                  ]}
                  numberOfLines={note.importance === 'high' ? 2 : 1}
                >
                  {note.importance === 'high' ? '★ ' : ''}
                  {note.content}
                </Text>
              )}
              <Text style={[styles.meta, { color: soft }]}>
                {formatEntryTimestamp(latestOf(note, createdOf))}
                {genre ? ` · ${genre.name}` : ''}
                {note.sourceIds?.length
                  ? L().notes.list.fiche(note.sourceIds.length)
                  : summed.has(note.id)
                    ? L().notes.list.summed
                    : ''}
                {/* Story 28.1: the AI works on the PC — say what the note waits for
                    (the sort takes minutes: older notes, from before it, say nothing). */}
                {note.pendingSync
                  ? L().notes.list.pendingSync
                  : note.sortedAt === null && Date.now() - Date.parse(note.createdAt) < DAY_MS
                    ? L().notes.list.unsorted
                    : (note.genreProposal?.options.length ?? 0) > 0
                      ? L().notes.list.unfiled
                      : ''}
              </Text>
            </>
          );
        }}
      </EntryList>
      <CaptureSheet open={sheet !== null} startVoice={sheet === 'voice'} onClose={() => setSheet(null)} />
    </View>
  );
}

const DAY_MS = 86_400_000;

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  searchText: { fontSize: 14 },
  container: { flex: 1 },
  header: { gap: 8, paddingHorizontal: 8, paddingBottom: 8 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  bannerText: { fontSize: 14, fontWeight: '600', flex: 1 },
  busy: { opacity: 0.6 },
  chips: { gap: 6, paddingVertical: 2 },
  row: { flexDirection: 'row' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 34,
  },
  chipText: { fontSize: 13, fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2, minHeight: 32 },
  content: { fontSize: 15 },
  important: { fontWeight: '700' },
  pendingTranscription: { fontSize: 15, fontStyle: 'italic' },
  meta: { fontSize: 12, marginTop: 2 },
});
