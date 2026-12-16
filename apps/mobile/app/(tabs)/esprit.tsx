import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SpaceHeader } from '../../src/components/ui/SpaceHeader';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { NotesPane } from '../../src/components/esprit/NotesPane';
import { GraphPane } from '../../src/components/esprit/GraphPane';
import { SearchPane } from '../../src/components/esprit/SearchPane';
import { ChatPane } from '../../src/components/esprit/ChatPane';
import { JournalPane } from '../../src/components/esprit/JournalPane';
import { DiaryPane } from '../../src/components/esprit/DiaryPane';
import { useSubTab } from '../../src/hooks/useSubTab';
import { Icon } from '../../src/components/ui/Icon';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

const TABS = ['notes', 'graphe', 'recherche', 'chat', 'intime', 'journal'] as const;
// Read when shown, in the language in use.
const options = () =>
  [
    { value: 'notes', label: L().notes.tabs.notes },
    { value: 'graphe', label: L().notes.tabs.graph },
    { value: 'chat', label: L().notes.tabs.chat },
    // Mel, 2026-10-06: the journal (life notes) — what the AI did moved to the
    // header (key `journal` kept for the links).
    { value: 'intime', label: L().notes.tabs.diary },
  ] as const;

// Esprit space (Story 15.2, DL-V2-18): Notes · Graphe · Chat · (Rêves
// removed, Mel 2026-10-10: « supprimer l'onglet rêves… garde rien »)
// Journal (Stories 16.2, 17.4). Recherche is no longer a segment (six would
// not fit) — the header's search button opens it, and `?tab=recherche` links
// still work; no segment is highlighted while it's open.
export default function EspritScreen() {
  const theme = useTheme();
  const [tab, setTab] = useSubTab(TABS, 'notes');
  const { q, n } = useLocalSearchParams<{ q?: string; n?: string }>();
  // Held here so the typed search survives sub-tab switches; a Menu search
  // (new `n`) replaces it, and it is never re-applied from the old param.
  const [searchQuery, setSearchQuery] = useState(q ?? '');
  const [focusKey, setFocusKey] = useState(0);

  // Only the header's search button focuses the field (and opens the
  // keyboard); coming back to Recherche by hand must not.
  useEffect(() => {
    if (tab !== 'recherche') setFocusKey(0);
  }, [tab]);

  useEffect(() => {
    if (q) setSearchQuery(q);
  }, [q, n]);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
      <SpaceHeader
        title={L().socle.tabs.esprit}
        right={
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().notes.aiDid}
              hitSlop={12}
              onPress={() => setTab('journal')}
            >
              <Icon name="brainCircuit" size={22} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().notes.search}
              hitSlop={12}
              onPress={() => {
                setTab('recherche');
                setFocusKey((key) => key + 1);
              }}
            >
              <Icon name="search" size={22} />
            </Pressable>
          </View>
        }
      />
      <SegmentedControl options={options()} value={tab} onChange={setTab} />
      {tab === 'notes' ? (
        <NotesPane
          onSearch={() => {
            setTab('recherche');
            setFocusKey((key) => key + 1);
          }}
        />
      ) : null}
      {tab === 'graphe' ? <GraphPane /> : null}
      {tab === 'recherche' ? (
        <SearchPane query={searchQuery} onQueryChange={setSearchQuery} focusKey={focusKey} />
      ) : null}
      {tab === 'chat' ? <ChatPane /> : null}
      {tab === 'intime' ? <DiaryPane /> : null}
      {tab === 'journal' ? <JournalPane /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 20 },
});
