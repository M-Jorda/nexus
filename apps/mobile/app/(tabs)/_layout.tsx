import { Tabs } from 'expo-router';
import { SpaceTabBar } from '../../src/components/ui/SpaceTabBar';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';
import { useSendAppLocale } from '../../src/hooks/useUser';

// Story 15.2 (DL-V2-13): Accueil · Santé · Sport · Esprit · Menu, plus Mémoire
// since Story 17.3 (Mel, 2026-09-25). Every other
// destination is reached from the Menu grid; there is no "+" button. Each
// space draws its own header (SpaceHeader, with the sync dot that replaced
// the old tab badge and SyncStatusBar).
// Mel, 2026-09-26: the tabs follow the human body — Regard · Voies (the
// path, walked) · Cœur · Corps · Esprit · Tête ("garder en tête") · Menu.
// Routes keep their file names (/sante, /sport…). Mel, 2026-09-28: Tête left
// for the Menu; its place is Savoir (the lessons, topics and quizzes).
// Mel, 2026-10-10 — two worlds in one app (SpaceTabBar): Corps (Santé,
// Sport) and Esprit (Notes, Savoir) around a round switch, Regard and Cap
// common; the Menu opens from each screen's header (SpaceHeader).
export default function TabsLayout() {
  const theme = useTheme();
  useSendAppLocale();

  return (
    <Tabs
      // Android back retraces the spaces visited (e.g. Menu → Santé → back
      // returns to Menu) instead of always jumping to Accueil.
      backBehavior="history"
      tabBar={(props) => <SpaceTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        sceneStyle: { backgroundColor: theme.colors.surfaceBase },
      }}
    >
      {/* Mel, 2026-11-02: « possibilité de renommer » — it says what is on it. */}
      <Tabs.Screen name="index" options={{ title: L().socle.tabs.index }} />
      {/* Mel, 2026-10-10: « on peut mettre Cap » (the route stays `voies`). */}
      <Tabs.Screen name="voies" options={{ title: L().socle.tabs.voies }} />
      <Tabs.Screen name="sante" options={{ title: L().socle.tabs.sante }} />
      <Tabs.Screen name="sport" options={{ title: L().socle.tabs.sport }} />
      <Tabs.Screen name="esprit" options={{ title: L().socle.tabs.esprit }} />
      <Tabs.Screen name="savoir" options={{ title: L().socle.tabs.savoir }} />
      <Tabs.Screen name="menu" options={{ title: L().socle.tabs.menu }} />
    </Tabs>
  );
}
