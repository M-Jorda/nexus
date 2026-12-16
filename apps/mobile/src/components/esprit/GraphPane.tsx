import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useUiStore } from '../../store/ui.store';
import { useGraphNodes } from '../../hooks/useGraph';
import { GraphCanvas, type NodeGroup } from '../../components/graph/GraphCanvas';
import { useNotesList } from '../../hooks/useNotes';
import { useNoteGenres } from '../../hooks/useNoteGenres';
import { genreColor } from '../../lib/genre-colors';
import { SegmentedControl } from '../ui/SegmentedControl';

import { GraphEntryDetailSheet } from '../../components/graph/GraphEntryDetailSheet';
import type { GraphNode } from '@nexus/types';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Read when shown, in the language in use.
const filters = () =>
  [
    { value: 'all', label: L().notes.graph.all },
    { value: 'note', label: L().notes.graph.notes },
    { value: 'dream', label: L().notes.graph.dreams },
  ] as const;

// Esprit → Graphe (Story 15.2); also rendered by the /graph route.
export function GraphPane() {
  const theme = useTheme();
  const router = useRouter();
  const pcBaseUrl = useUiStore((state) => state.pcBaseUrl);
  const isOnline = pcBaseUrl !== null;
  const { data, isLoading, isError } = useGraphNodes({ enabled: isOnline });
  const [typeFilter, setTypeFilter] = useState<'all' | 'note' | 'dream'>('all');
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  // Mel, 2026-10-05 — the notes gathered and coloured by genre.
  const { data: notes } = useNotesList();
  const { data: genres = [] } = useNoteGenres();
  const active = useMemo(() => genres.filter((genre) => genre.status === 'active'), [genres]);
  const groups = useMemo(() => {
    const byGenre = new Map(active.map((genre) => [genre.id, genre]));
    const map = new Map<string, NodeGroup>();
    for (const note of notes ?? []) {
      const genre = note.genreId ? byGenre.get(note.genreId) : undefined;
      if (genre) map.set(note.id, { key: genre.id, color: genreColor(genre.color, theme.scheme) });
    }
    return map;
  }, [notes, active, theme.scheme]);
  const groupOf = useCallback((node: GraphNode) => groups.get(node.id) ?? null, [groups]);

  // AC3: PC unreachable (never configured, or a request against it failed)
  // is a single full-screen informational state — no partial load, no
  // spinner, no retry affordance (unlike the Dashboard's isFetchError path).
  if (!isOnline || isError) {
    return (
      <View style={styles.placeholder}>
        <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{L().notes.graph.needsPc}</Text>
        <Pressable
          accessibilityRole="button"
          style={[styles.primaryButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
          onPress={() => router.push('/settings')}
        >
          <Text style={[styles.primaryButtonText, { color: theme.colors.accentForeground }]}>
            {L().notes.graph.settings}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (isLoading || !data) {
    // No spinner (AC3) — an empty canvas under the filter bar until data
    // arrives is preferable to a loading affordance the AC explicitly rules
    // out for the offline case; a connected fetch here is normally fast.
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
        <View style={styles.filterRow}>
          <SegmentedControl options={filters()} value={typeFilter} onChange={setTypeFilter} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
      <View style={styles.filterRow}>
        <SegmentedControl options={filters()} value={typeFilter} onChange={setTypeFilter} />
      </View>
      {active.length > 0 ? (
        <View style={styles.legend}>
          {active.map((genre) => (
            <View key={genre.id} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: genreColor(genre.color, theme.scheme) }]} />
              <Text style={[styles.legendText, { color: theme.colors.inkSecondary }]}>{genre.name}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {data.nodes.length === 0 ? (
        <View style={styles.placeholder}>
          <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{L().notes.graph.none}</Text>
        </View>
      ) : (
        <GraphCanvas
          nodes={data.nodes}
          edges={data.edges}
          typeFilter={typeFilter}
          onNodePress={setSelectedNode}
          groupOf={groups.size > 0 ? groupOf : undefined}
        />
      )}

      <GraphEntryDetailSheet node={selectedNode} onClose={() => setSelectedNode(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16, paddingBottom: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { fontSize: 12 },
  container: {
    flex: 1,
  },
  filterRow: {
    paddingTop: 4,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 16,
  },
  placeholderText: {
    fontSize: 15,
    textAlign: 'center',
  },
  primaryButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  primaryButtonText: {
    fontWeight: '500',
  },
});
