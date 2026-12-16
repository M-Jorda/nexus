import { StyleSheet, View } from 'react-native';
import { SpaceHeader } from '../../src/components/ui/SpaceHeader';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { WorkoutsSegment } from '../../src/components/workouts/WorkoutsSegment';
import { ProgressionSegment } from '../../src/components/sport/ProgressionSegment';
import { RecoverySegment } from '../../src/components/sport/RecoverySegment';
import { ProgramSegment } from '../../src/components/sport/ProgramSegment';
import { useSubTab } from '../../src/hooks/useSubTab';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

const TABS = ['seances', 'progression', 'recuperation', 'programme'] as const;
// Read when shown, in the language in use.
const options = () =>
  [
    { value: 'seances', label: L().sport.tabs.sessions },
    { value: 'programme', label: L().sport.tabs.program },
  ] as const;

// Sport space (Story 15.2, DL-V2-18): Séances · Progrès · Récup · Programme
// (Mel, 2026-10-21: in place of Sorties and Activité, unused — the records
// and trends, the nights and resting heart rate, the week and the next
// session with the coach). Mel, 2026-11-02 — Progrès and Récup, rarely opened,
// are no longer segments: FormeCard, the Menu and `?tab=` links reach them, no
// segment highlighted meanwhile.
export default function SportScreen() {
  const theme = useTheme();
  const [tab, setTab] = useSubTab(TABS, 'seances');

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
      <SpaceHeader title={L().socle.tabs.sport} />
      <SegmentedControl options={options()} value={tab} onChange={setTab} />
      {tab === 'seances' ? (
        <WorkoutsSegment />
      ) : tab === 'progression' ? (
        <ProgressionSegment />
      ) : tab === 'recuperation' ? (
        <RecoverySegment />
      ) : (
        <ProgramSegment />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
