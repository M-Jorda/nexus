import { useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { SpaceHeader } from '../../src/components/ui/SpaceHeader';
import { TerreTile } from '../../src/components/accueil/TerreTile';
import { VideTile } from '../../src/components/accueil/VideTile';
import { VoyageurTile } from '../../src/components/accueil/VoyageurTile';
import { ProjectsSection } from '../../src/components/cap/ProjectsSection';
import { RegularityGrid } from '../../src/components/cap/RegularityGrid';
import { WeekPriorities, WeekReviewCard } from '../../src/components/cap/WeekCards';
import { ArrangeableStack } from '../../src/components/ui/ArrangeableStack';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Mel, 2026-09-26: the five rings of the Way (Musashi) in their own tab —
// Terre, Eau, Feu, Vent, Vide (Epics 21–25). Mel, 2026-10-10: only the
// Terre, the Feu and the Vide are used — the Eau and the Vent leave the tab
// (their screens and data stay, until the tab's redesign).
// Mel, 2026-10-10 — « on peut mettre Cap »: the tab becomes Cap, in three
// parts — Aujourd'hui (the week's priorities, the Terre, four weeks of
// regularity), Mes projets (several at once, the weight goal among them),
// Pause (the Vide, the week's review and next priorities). Since 2026-10-11
// each card is moved by Mel (ArrangeableStack).
export default function VoiesScreen() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  async function refresh(): Promise<void> {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['memoire'] }),
        queryClient.invalidateQueries({ queryKey: ['user', 'me'] }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.surfaceBase }]}>
      <SpaceHeader title={L().socle.tabs.voies} />
      {/* Mel, 2026-10-24: the week's priorities are typed here — the field
          scrolls above the keyboard. */}
      <KeyboardAwareScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      >
        {/* Mel, 2026-10-11: the cards in Mel's order (« Ranger les cartes »). */}
        <ArrangeableStack
          storageKey="cap"
          gap={9}
          first={['voyageur']}
          cards={[
            // Story 31.1: the traveller, at the top.
            { id: 'voyageur', name: L().voyageur.card, node: <VoyageurTile /> },
            { id: 'priorities', name: L().cap.tab.priorities, node: <WeekPriorities /> },
            { id: 'objectives', name: L().cap.tab.objectives, node: <TerreTile /> },
            { id: 'regularity', name: L().cap.tab.regularity, node: <RegularityGrid /> },
            {
              id: 'projects',
              name: L().cap.tab.projects,
              node: (
                <View style={styles.group}>
                  <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>
                    {L().cap.tab.projectsTitle}
                  </Text>
                  <ProjectsSection />
                </View>
              ),
            },
            { id: 'pause', name: L().cap.tab.pause, node: <VideTile /> },
            { id: 'week', name: L().cap.tab.week, node: <WeekReviewCard /> },
          ]}
        />
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 9 },
  section: { fontSize: 12, fontWeight: '800', letterSpacing: 1.4, marginTop: 10 },
  group: { gap: 9 },
});
