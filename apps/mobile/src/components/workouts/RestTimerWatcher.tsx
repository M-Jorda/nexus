import { useEffect } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { useCountdownSounds, useRestSound } from '../../lib/rest-sound';
import { cancelRestEnd, scheduleRestEnd } from '../../notifications/rest-notification';
import { useRestTimerStore } from '../../store/rest-timer.store';
import { L } from '../../i18n';

// How long "Repos terminé." stays before the bar goes.
export const REST_DONE_MESSAGE_MS = 3000;
// Past this, the end was reached while JS was suspended (locked/background):
// no late beep when Mel comes back.
const LATE_BEEP_MS = 2000;

// Mel, 2026-09-28 — mounted once at the root: the end of a rest beeps on any
// screen, not only on the session's (DL-UX-15: a sound, no notification; the
// background sound is still deferred — deferred-work.md).
export function RestTimerWatcher() {
  const endsAt = useRestTimerStore((state) => state.endsAt);
  const beeps = useRestTimerStore((state) => state.beeps);
  const playSound = useRestSound();
  const countdown = useCountdownSounds();

  useEffect(() => {
    if (beeps && AppState.currentState === 'active') (beeps.kind === 'tick' ? countdown.tick : countdown.end)();
    // Once per beep.
  }, [beeps]);

  // Mel, 2026-10-06 — out of the app, a notification says the rest is over.
  useEffect(() => {
    if (endsAt === null) void cancelRestEnd();
    else void scheduleRestEnd(endsAt);
  }, [endsAt]);

  useEffect(() => {
    if (endsAt === null) return undefined;
    let doneTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(
      () => {
        AccessibilityInfo.announceForAccessibility(L().sport.bits.restOver);
        if (AppState.currentState === 'active' && Date.now() - endsAt < LATE_BEEP_MS) {
          playSound();
        }
        doneTimer = setTimeout(() => {
          // A rest started or extended meanwhile is not this one.
          const state = useRestTimerStore.getState();
          if (state.endsAt === endsAt) state.clear();
        }, REST_DONE_MESSAGE_MS);
      },
      Math.max(0, endsAt - Date.now()),
    );
    return () => {
      clearTimeout(timer);
      if (doneTimer) clearTimeout(doneTimer);
    };
  }, [endsAt, playSound]);

  return null;
}
