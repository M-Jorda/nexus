import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type TextInput } from 'react-native';
import { TextField } from '../ui/TextField';
import { useRouter } from 'expo-router';
import type { SearchResult } from '@nexus/types';
import { useUiStore } from '../../store/ui.store';
import { useSearch } from '../../hooks/useSearch';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { formatEntryTimestamp } from '../../lib/format';
import { L } from '../../i18n';

// search-service.ts wraps matched terms in `\x01`/`\x02` sentinel bytes
// rather than literal markup (the snippet is the user's own note/dream
// text — XSS avoidance). Split
// into segments here and render each through RN's normal <Text>, which
// never interprets its children as markup in the first place.
const MATCH_START = '\x01';
const MATCH_END = '\x02';

interface SnippetSegment {
  text: string;
  matched: boolean;
}

function segmentSnippet(snippet: string): SnippetSegment[] {
  const segments: SnippetSegment[] = [];
  let rest = snippet;
  while (rest.length > 0) {
    const start = rest.indexOf(MATCH_START);
    if (start === -1) {
      segments.push({ text: rest, matched: false });
      break;
    }
    if (start > 0) {
      segments.push({ text: rest.slice(0, start), matched: false });
    }
    const end = rest.indexOf(MATCH_END, start + 1);
    if (end === -1) {
      segments.push({ text: rest.slice(start + 1), matched: false });
      break;
    }
    segments.push({ text: rest.slice(start + 1, end), matched: true });
    rest = rest.slice(end + 1);
  }
  return segments;
}

// Esprit → Recherche (Story 15.2); also rendered by the /search route.
// In Esprit the query is controlled by the space (it survives sub-tab
// switches and receives the Menu's "Aller à… ou rechercher" text); the
// standalone /search route leaves it uncontrolled and focuses the field.
export function SearchPane({
  query: controlledQuery,
  onQueryChange,
  autoFocus = false,
  focusKey,
}: {
  query?: string;
  onQueryChange?: (query: string) => void;
  autoFocus?: boolean;
  // Changes when Esprit's header search button is tapped: focus the field.
  focusKey?: number;
} = {}) {
  const theme = useTheme();
  const router = useRouter();
  const pcBaseUrl = useUiStore((state) => state.pcBaseUrl);
  const isOnline = pcBaseUrl !== null;
  const [ownQuery, setOwnQuery] = useState('');
  const query = controlledQuery ?? ownQuery;
  const setQuery = onQueryChange ?? setOwnQuery;
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (focusKey) inputRef.current?.focus();
  }, [focusKey]);
  const { data: results, isLoading, isFetching, isError } = useSearch(query, { enabled: isOnline });

  function openResult(result: SearchResult): void {
    router.push(result.type === 'note' ? `/notes/${result.id}` : `/dreams/${result.id}`);
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
      <View style={[styles.search, { backgroundColor: theme.colors.surfaceOverlay }]}>
        <Icon name="search" size={18} />
        <TextField
          ref={inputRef}
          value={query}
          onChangeText={setQuery}
          autoFocus={autoFocus}
          returnKeyType="search"
          accessibilityLabel={L().notes.searchPane.label}
          placeholder={L().notes.searchPane.placeholder}
          placeholderTextColor={theme.colors.inkSecondary}
          style={[styles.input, { color: theme.colors.inkPrimary }]}
        />
      </View>

      {!isOnline ? (
        <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>
          {L().notes.searchPane.needsServer}
        </Text>
      ) : query.trim().length === 0 ? (
        <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{L().notes.searchPane.hint}</Text>
      ) : isLoading || isFetching ? (
        <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>
          {L().notes.searchPane.searching}
        </Text>
      ) : isError ? (
        <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{L().notes.searchPane.error}</Text>
      ) : results && results.length === 0 ? (
        <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{L().notes.searchPane.none}</Text>
      ) : (
        <FlatList
          data={results ?? []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.type === 'note' ? L().notes.searchPane.note : L().notes.searchPane.dream}${item.label ? `, ${item.label}` : ''}. ${item.snippet.split(MATCH_START).join('').split(MATCH_END).join('')}. ${formatEntryTimestamp(item.createdAt)}`}
              style={[styles.row, { borderBottomColor: theme.colors.borderHairline }]}
              onPress={() => openResult(item)}
            >
              <View style={styles.rowHeader}>
                <Text
                  style={[
                    styles.typeBadge,
                    {
                      borderRadius: theme.rounded.full,
                      backgroundColor: theme.colors.surfaceOverlay,
                      color: theme.colors.inkSecondary,
                    },
                  ]}
                >
                  {item.type === 'note' ? L().notes.searchPane.note : L().notes.searchPane.dream}
                </Text>
                {item.label ? (
                  <Text style={[styles.label, { color: theme.colors.inkPrimary }]}>{item.label}</Text>
                ) : null}
              </View>
              <Text style={[styles.snippet, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
                {segmentSnippet(item.snippet).map((segment, index) =>
                  segment.matched ? (
                    <Text key={index} style={{ fontWeight: '700', color: theme.colors.inkPrimary }}>
                      {segment.text}
                    </Text>
                  ) : (
                    <Text key={index}>{segment.text}</Text>
                  ),
                )}
              </Text>
              <Text style={[styles.date, { color: theme.colors.inkSecondary }]}>
                {formatEntryTimestamp(item.createdAt)}
              </Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 8,
  },
  placeholderText: {
    fontSize: 15,
    textAlign: 'center',
    marginTop: 32,
  },
  row: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 4,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  typeBadge: {
    fontSize: 11,
    fontWeight: '600',
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  date: {
    fontSize: 12,
  },
  label: {
    fontSize: 15,
    fontWeight: '500',
    flexShrink: 1,
  },
  snippet: {
    fontSize: 13,
  },
});
