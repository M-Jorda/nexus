import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardDismissArea } from '../src/components/ui/KeyboardDismiss';
import { AppState, Platform } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { isUnreachable, useAuthStore } from '../src/store/auth.store';
import { useUiStore } from '../src/store/ui.store';
import * as secureStore from '../src/lib/secure-store';
import * as authApi from '../src/api/auth.api';
import { startNetworkMonitor, stopNetworkMonitor } from '../src/offline/network-monitor';
import { startSyncExecutor, stopSyncExecutor } from '../src/offline/sync-executor';
import { sweepExerciseCatalog } from '../src/training/catalog-sweep';
import { purgeLocalDreams } from '../src/offline/notes-repo';
import { useSyncStore } from '../src/store/sync.store';
import { KeyboardLift } from '../src/components/ui/Keyboard';
import { useTheme } from '../src/theme/useTheme';
import { useAppearanceStore } from '../src/store/appearance.store';
import { L } from '../src/i18n';
import { useLocaleStore } from '../src/store/locale.store';
import { useSessionPauseStore } from '../src/store/session-pause.store';
import { useConsentStore } from '../src/store/consent.store';
import { ConsentScreen } from '../src/components/socle/ConsentScreen';
import { startDemo } from '../src/demo/start';
import { DemoFrame } from '../src/demo/DemoFrame';
import { WebBack } from '../src/components/ui/WebBack';
import { useSpaceStore } from '../src/store/space.store';
import { SyncDot } from '../src/components/ui/SyncDot';
import { ReminderSync } from '../src/notifications/ReminderSync';
import { RestTimerWatcher } from '../src/components/workouts/RestTimerWatcher';
import { ShareIntentProvider } from 'expo-share-intent';
import { SharedToNexus } from '../src/components/share/SharedToNexus';
import { refreshNutritionWidget } from '../src/widgets/nutrition-widget/widget-task-handler';
import { onHealthRecorded, recordHealthLocally } from '../src/offline/health-sync';
import { onXpChanged, syncXp } from '../src/offline/xp-repo';
import { PERSIST_MAX_AGE, queryClient, queryPersister, shouldKeepQuery } from '../src/lib/query-client';

SplashScreen.preventAutoHideAsync();

// The widgets' task handler is registered in index.js (2026-09-30).

export default function RootLayout() {
  const theme = useTheme();
  const isAuthenticated = useAuthStore((state) => state.signedIn);
  // A new language draws every screen again, once.
  const appLocale = useLocaleStore((state) => state.locale);
  // …and so does a new weight unit (kg / lb).
  const appUnit = useLocaleStore((state) => state.unit);
  const consented = useConsentStore((state) => state.accepted);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    async function bootstrap(): Promise<void> {
      try {
        // Story 15.1: load Réglages → Apparence before the first frame, so the
        // app never flashes the wrong scheme (never throws: dark on failure).
        // Mel, 2026-11-04: the language chosen in Réglages, read together
        // with the appearance (no wait added; never throws: the phone's).
        // Mel, 2026-11-04: and « Avant de commencer » accepted (NEXUS Alpha).
        await Promise.all([
          useAppearanceStore.getState().hydrate(),
          useLocaleStore.getState().hydrate(),
          useSessionPauseStore.getState().hydrate(),
          useConsentStore.getState().hydrate(),
        ]);
        // Mel, 2026-10-10: the world NEXUS opens on (never throws: Corps).
        await useSpaceStore.getState().hydrate();
        try {
          await useUiStore.getState().hydrate();
        } catch {
          // Non-fatal: UI settings (e.g. pcBaseUrl) stay at their defaults.
          // Must not skip the auth rehydration below, and must not strand
          // the app on the splash screen (guaranteed by the outer finally).
        }

        // AC1 vs AC3: no stored refresh token -> stay unauthenticated (AC1's
        // cold-start-to-login path). A stored token -> attempt a silent
        // refresh (AC3); success populates the store, failure leaves it empty
        // and clears the stale token so the guard falls through to login.
        // Mel, 2026-11-07 — the web demo: a sample account in memory, no server.
        if (await startDemo()) return;
        const storedRefreshToken = await secureStore.getRefreshToken();
        if (storedRefreshToken) {
          try {
            const { accessToken, refreshToken } = await authApi.refresh(storedRefreshToken);
            useAuthStore.setState({ accessToken, signedIn: true });
            await secureStore.setRefreshToken(refreshToken);
          } catch (err) {
            if (isUnreachable(err)) {
              // Offline start (PC out of reach): stay signed in on the
              // phone's data; the first request back home refreshes.
              useAuthStore.setState({ signedIn: true });
            } else {
              useAuthStore.getState().clearSession();
              await secureStore.clearRefreshToken();
            }
          }
        }
      } finally {
        setIsReady(true);
      }
    }

    void bootstrap();
  }, []);

  // Connectivity tracking runs for the whole app lifetime, independent of
  // auth state — sync-executor.ts (Story 10.3) is what decides whether a
  // reconnect event actually triggers a sync attempt.
  useEffect(() => {
    startNetworkMonitor();
    return () => stopNetworkMonitor();
  }, []);

  // The executor itself only fires on a reconnect event, but it must not be
  // registered (and must not act) while logged out — there's no access
  // token to authenticate the sync request with.
  useEffect(() => {
    if (isAuthenticated) {
      startSyncExecutor();
      // Mel, 2026-10-06: every exercise matched with free-exercise-db, once a
      // day, after the launch's own work (training/catalog-sweep.ts).
      const sweep = setTimeout(() => {
        void sweepExerciseCatalog().catch(() => undefined);
        // Mel, 2026-10-10: the dreams are gone (once).
        void purgeLocalDreams().catch(() => undefined);
      }, 20_000);
      // Story 10.1 AC4: pending records survive a force-close/relaunch —
      // the tab badge (Story 10.4 AC4) must reflect them immediately on
      // cold start, not only after the next sync attempt.
      void useSyncStore.getState().refreshPendingCount();
      return () => {
        clearTimeout(sweep);
        stopSyncExecutor();
      };
    }
    return undefined;
  }, [isAuthenticated]);

  // Mel, 2026-09-30 — the calories widget catches up when NEXUS is left
  // (meals, the watch, goals changed in the app).
  // Coming back to it, the watch is read again (at most every 5 minutes).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') void refreshNutritionWidget().catch(() => undefined);
      if (state === 'active') {
        void recordHealthLocally();
        // Story 31.1: the journey's gains, read again on return.
        void syncXp();
      }
    });
    return () => subscription.remove();
  }, []);

  // A watch reading kept on the phone: what is built on it shows it now —
  // steps, the energy estimate (calories burned, exercise), the widget.
  useEffect(
    () =>
      onHealthRecorded(() => {
        void queryClient.invalidateQueries({ queryKey: ['activity'] });
        void queryClient.invalidateQueries({ queryKey: ['weight'] });
        void queryClient.invalidateQueries({ queryKey: ['health'] });
        void queryClient.invalidateQueries({ queryKey: ['outings'] });
        void refreshNutritionWidget().catch(() => undefined);
      }),
    [],
  );

  // Story 31.1: a scan that wrote gains: the traveller's screens read again.
  useEffect(() => onXpChanged(() => void queryClient.invalidateQueries({ queryKey: ['xp'] })), []);

  useEffect(() => {
    if (isReady) {
      void SplashScreen.hideAsync();
    }
  }, [isReady]);

  // Root view background follows the scheme — no white flash behind screen
  // transitions or the keyboard in dark mode.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.colors.surfaceBase);
  }, [theme.colors.surfaceBase]);

  if (!isReady) {
    return null;
  }

  // Navigator chrome (tab/stack headers, scene containers) uses React
  // Navigation's own theme — light DefaultTheme unless given one, which left
  // the tabs white in "Sombre". Derived from our tokens so it follows Apparence.
  const baseNavTheme = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...baseNavTheme,
    colors: {
      ...baseNavTheme.colors,
      primary: theme.colors.accentText,
      background: theme.colors.surfaceBase,
      card: theme.colors.surfaceRaised,
      text: theme.colors.inkPrimary,
      border: theme.colors.borderHairline,
      notification: theme.colors.accent,
    },
  };

  // Mel, 2026-11-04 (NEXUS Alpha): « Avant de commencer » first, alone.
  if (!consented) {
    return (
      <SafeAreaProvider>
        <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
        <ConsentScreen />
      </SafeAreaProvider>
    );
  }

  // Mel, 2026-10-10: drag-and-drop lists (react-native-reorderable-list)
  // need the gesture handler's root.
  // Mel, 2026-10-12: « Partager » → NEXUS (expo-share-intent), first of all.
  // The tree as is; the web demo puts it in its frame (src/demo/DemoFrame.tsx).
  const app = (
    <ShareIntentProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardDismissArea>
          <SafeAreaProvider>
            <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
            <PersistQueryClientProvider
              client={queryClient}
              persistOptions={{
                persister: queryPersister,
                maxAge: PERSIST_MAX_AGE,
                dehydrateOptions: {
                  shouldDehydrateQuery: shouldKeepQuery,
                  shouldDehydrateMutation: (mutation) => mutation.state.isPaused,
                },
              }}
              // Writes queued before a restart are sent as soon as the PC answers.
              onSuccess={() => void queryClient.resumePausedMutations()}
            >
              {/* Story 17.5: local reminders, while logged in. */}
              {/* Notifications: the phone only (not the web demo). */}
              {isAuthenticated && Platform.OS !== 'web' ? <ReminderSync /> : null}
              {isAuthenticated ? <SharedToNexus /> : null}
              {/* A workout rest beeps on any screen (Mel, 2026-09-28). */}
              <RestTimerWatcher />
              <ThemeProvider value={navTheme}>
                {/* Mel, 2026-10-11: no field under the keyboard, whatever screen it is on. */}
                <KeyboardLift>
                  <Stack
                    key={`${appLocale}-${appUnit}`}
                    screenOptions={{
                      contentStyle: { backgroundColor: theme.colors.surfaceBase },
                      headerStyle: { backgroundColor: theme.colors.surfaceRaised },
                      headerTintColor: theme.colors.accentText,
                      headerTitleStyle: { color: theme.colors.inkPrimary },
                      // DL-V2-24: the sync dot on every screen that has a header.
                      headerRight: () => <SyncDot />,
                      // Mel, 2026-11-07 — the web demo: a screen reloaded or opened by its
                      // address has no history; its arrow then goes home instead of nowhere.
                      ...(Platform.OS === 'web' ? { headerLeft: () => <WebBack /> } : {}),
                    }}
                  >
                    <Stack.Protected guard={isAuthenticated}>
                      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                      <Stack.Screen name="notes/[id]" options={{ title: L().common.screens['notes/[id]'] }} />
                      <Stack.Screen name="dreams/[id]" options={{ title: L().common.screens['dreams/[id]'] }} />
                      <Stack.Screen name="dreams/new" options={{ title: L().common.screens['dreams/new'] }} />
                      <Stack.Screen name="habits/index" options={{ title: L().common.screens['habits/index'] }} />
                      <Stack.Screen name="habits/[id]" options={{ title: L().common.screens['habits/[id]'] }} />
                      <Stack.Screen name="calendar/index" options={{ title: L().common.screens['calendar/index'] }} />
                      <Stack.Screen name="memoire" options={{ title: L().common.screens['memoire'] }} />
                      <Stack.Screen name="digest" options={{ title: L().common.screens['digest'] }} />
                      <Stack.Screen
                        name="digest-article"
                        options={{ title: L().common.screens['digest-article'] }}
                      />
                      <Stack.Screen name="learning/index" options={{ title: L().common.screens['learning/index'] }} />
                      <Stack.Screen name="learning/[id]" options={{ title: L().common.screens['learning/[id]'] }} />
                      <Stack.Screen name="learning/quiz" options={{ title: L().common.screens['learning/quiz'] }} />
                      <Stack.Screen name="learning/ask" options={{ title: L().common.screens['learning/ask'] }} />
                      <Stack.Screen
                        name="learning/glossary"
                        options={{ title: L().common.screens['learning/glossary'] }}
                      />
                      <Stack.Screen
                        name="learning/mastery"
                        options={{ title: L().common.screens['learning/mastery'] }}
                      />
                      <Stack.Screen name="learning/espana" options={{ title: L().common.screens['learning/espana'] }} />
                      <Stack.Screen name="learning/flash" options={{ title: L().common.screens['learning/flash'] }} />
                      <Stack.Screen name="learning/test" options={{ title: L().common.screens['learning/test'] }} />
                      <Stack.Screen name="notes/genres" options={{ title: L().common.screens['notes/genres'] }} />
                      <Stack.Screen name="notes/sort" options={{ title: L().common.screens['notes/sort'] }} />
                      <Stack.Screen name="graph/index" options={{ title: L().common.screens['graph/index'] }} />
                      <Stack.Screen
                        name="training-profile"
                        options={{ title: L().common.screens['training-profile'] }}
                      />
                      <Stack.Screen name="examen" options={{ title: L().common.screens['examen'] }} />
                      <Stack.Screen name="plan" options={{ title: L().common.screens['plan'] }} />
                      <Stack.Screen name="journal/[date]" options={{ title: L().common.screens['journal/[date]'] }} />
                      <Stack.Screen name="journal/profile" options={{ title: L().common.screens['journal/profile'] }} />
                      <Stack.Screen name="people/index" options={{ title: L().common.screens['people/index'] }} />
                      <Stack.Screen name="people/new" options={{ title: L().common.screens['people/new'] }} />
                      <Stack.Screen name="people/[id]" options={{ title: L().common.screens['people/[id]'] }} />
                      <Stack.Screen name="nutrition/ingredient-search" />
                      <Stack.Screen name="nutrition/barcode-scan" options={{ headerShown: false }} />
                      <Stack.Screen
                        name="nutrition/photo-meal"
                        options={{ title: L().common.screens['nutrition/photo-meal'] }}
                      />
                      <Stack.Screen name="workouts/[id]" options={{ title: L().common.screens['workouts/[id]'] }} />
                      <Stack.Screen name="outings/[id]" options={{ title: L().common.screens['outings/[id]'] }} />
                      <Stack.Screen name="exercises/[id]" options={{ title: L().common.screens['exercises/[id]'] }} />
                      <Stack.Screen name="form-check/[id]" options={{ title: L().common.screens['form-check/[id]'] }} />
                      <Stack.Screen name="health/activity" options={{ title: L().common.screens['health/activity'] }} />
                      <Stack.Screen
                        name="nutrition/recipes"
                        options={{ title: L().common.screens['nutrition/recipes'] }}
                      />
                      <Stack.Screen
                        name="nutrition/recipe-edit"
                        options={{ title: L().common.screens['nutrition/recipe-edit'] }}
                      />
                      <Stack.Screen name="profile" options={{ title: L().common.screens['profile'] }} />
                      <Stack.Screen name="search" options={{ title: L().common.screens['search'] }} />
                      <Stack.Screen name="chat" options={{ title: L().common.screens['chat'] }} />
                      <Stack.Screen name="cards/[id]" options={{ title: L().common.screens['cards/[id]'] }} />
                      <Stack.Screen name="cards/edit" options={{ title: L().common.screens['cards/edit'] }} />
                      <Stack.Screen name="places/[id]" options={{ title: L().common.screens['places/[id]'] }} />
                      <Stack.Screen name="places/edit" options={{ title: L().common.screens['places/edit'] }} />
                      <Stack.Screen
                        name="applications/[id]"
                        options={{ title: L().common.screens['applications/[id]'] }}
                      />
                      <Stack.Screen
                        name="applications/edit"
                        options={{ title: L().common.screens['applications/edit'] }}
                      />
                      <Stack.Screen
                        name="revision/[eventId]"
                        options={{ title: L().common.screens['revision/[eventId]'] }}
                      />
                      <Stack.Screen name="coach" options={{ title: L().common.screens['coach'] }} />
                      <Stack.Screen name="socle/[id]" options={{ title: L().common.screens['socle/[id]'] }} />
                      <Stack.Screen name="battle" options={{ title: L().common.screens['battle'] }} />
                      <Stack.Screen name="vent" options={{ title: L().common.screens['vent'] }} />
                      <Stack.Screen name="vide" options={{ title: L().common.screens['vide'] }} />
                    </Stack.Protected>
                    <Stack.Protected guard={!isAuthenticated}>
                      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                    </Stack.Protected>
                    <Stack.Screen name="settings/index" options={{ title: L().common.screens['settings/index'] }} />
                    <Stack.Screen
                      name="settings/old-look"
                      options={{ title: L().common.screens['settings/old-look'] }}
                    />
                    {/* Mel, 2026-11-04 — « Bug et retour », logged out too (from Réglages). */}
                    <Stack.Screen name="feedback" options={{ title: L().common.screens['feedback'] }} />
                    <Stack.Screen
                      name="feedback-received"
                      options={{ title: L().common.screens['feedback-received'] }}
                    />
                    {/* Mel, 2026-11-07 — the résumé's QR code, from Accueil (NEXUS only). */}
                    <Stack.Screen name="resume" options={{ title: L().common.screens['resume'] }} />
                    <Stack.Screen name="assistant" options={{ title: L().common.screens['assistant'] }} />
                    <Stack.Screen name="files" options={{ title: L().common.screens['files'] }} />
                    {/* Story 10.7 review fix: registered outside both Stack.Protected
            groups (like settings/index above) so the widget's deep link
            always reaches this transparentModal regardless of auth state —
            it was previously nested inside the isAuthenticated group, so a
            logged-out tap silently landed on the login screen instead of
            the small floating capture card, contradicting this file's own
            "must be reachable by deep link independent of auth/tab state"
            intent (Story 10.7 Dev Notes). useCreateNote()'s offline
            fallback needs no auth token, so capture still works logged out. */}
                    <Stack.Screen
                      name="widget-capture"
                      options={{
                        presentation: 'transparentModal',
                        headerShown: false,
                        animation: 'fade',
                        // The screen's own backdrop is a translucent scrim (its root
                        // View) — the Stack-level contentStyle above would otherwise
                        // paint an opaque surfaceBase behind it, defeating
                        // transparentModal.
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                    {/* Story 17.6: the one-gesture dictation (tile, app shortcut,
            widget) — same placement/rationale as widget-capture below. */}
                    <Stack.Screen name="dictate" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
                    {/* Story 10.8: same placement/rationale as widget-capture above —
            must be reachable by deep link regardless of auth state. */}
                    <Stack.Screen
                      name="widget-new-event"
                      options={{
                        presentation: 'transparentModal',
                        headerShown: false,
                        animation: 'fade',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                  </Stack>
                </KeyboardLift>
              </ThemeProvider>
            </PersistQueryClientProvider>
          </SafeAreaProvider>
        </KeyboardDismissArea>
      </GestureHandlerRootView>
    </ShareIntentProvider>
  );
  return <DemoFrame>{app}</DemoFrame>;
}
