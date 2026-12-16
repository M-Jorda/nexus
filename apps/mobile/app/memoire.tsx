import { StyleSheet, View } from 'react-native';
import { SegmentedControl } from '../src/components/ui/SegmentedControl';
import { TasksPane } from '../src/components/memoire/TasksPane';
import { CardsPane } from '../src/components/memoire/CardsPane';
import { ApplicationsPane } from '../src/components/memoire/ApplicationsPane';
import { PeoplePane } from '../src/components/memoire/PeoplePane';
import { PlacesPane } from '../src/components/memoire/PlacesPane';
import { useSubTab } from '../src/hooks/useSubTab';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';

const TABS = ['taches', 'fiches', 'emplois', 'personnes', 'lieux'] as const;
// Read when shown, in the language in use.
const options = () => TABS.map((value) => ({ value, label: L().memoire.tabs[value] }));

// Mémoire space (Story 17.3, Mel 2026-09-25): what the AI filed from the
// dictations — tasks, knowledge cards, job applications (Story 18.3),
// people, places. Mel, 2026-09-28: out of the tab bar (its place went to
// Savoir), opened from the Menu; /memoire?tab=… links still land here.
export default function MemoireScreen() {
  const theme = useTheme();
  const [tab, setTab] = useSubTab(TABS, 'taches');

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
      <SegmentedControl options={options()} value={tab} onChange={setTab} />
      {tab === 'taches' ? <TasksPane /> : null}
      {tab === 'fiches' ? <CardsPane /> : null}
      {tab === 'emplois' ? <ApplicationsPane /> : null}
      {tab === 'personnes' ? <PeoplePane /> : null}
      {tab === 'lieux' ? <PlacesPane /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
