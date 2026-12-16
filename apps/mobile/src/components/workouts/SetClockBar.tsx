import { useEffect, useRef, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDurationInput } from '../../lib/training-format';
import type { ClockMode } from '../../lib/training-prefs';
import { useRestTimerStore } from '../../store/rest-timer.store';
import { useSetClockStore } from '../../store/set-clock.store';
import type { SetClockHandle } from './SetRow';
import { useSessionClock } from './useSessionClock';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { L } from '../../i18n';

// Mel, 2026-11-02 — « cela prend de la place pour rien sur la séance »: one
// chrono per exercise instead of a button on each set, for the next set to do.
// It counts up, or down from the set's duration (the ⋯ menu's choice), and
// stays on the set it started on until it stops.
export function SetClockBar({
  clockKey,
  mode,
  setId,
  setIndex,
  lastSeconds,
  clocks,
  onWrite,
}: {
  // The exercise entry the chrono belongs to (it outlives the screen).
  clockKey: string;
  mode: ClockMode;
  setId: string | null;
  setIndex: number | null;
  // Last time's duration for this set (what the minuteur falls back on).
  lastSeconds: number | null;
  clocks: RefObject<Map<string, SetClockHandle>>;
  // Story 30.1: stores the time of a set whose row is not on screen.
  onWrite?: (setId: string, seconds: number) => void;
}) {
  const theme = useTheme();
  const run = useSetClockStore((state) => state.runs[clockKey] ?? null);
  const [error, setError] = useState<string | null>(null);
  const now = useSessionClock(run !== null, 250);

  // false: the set's row isn't there yet (the screen coming back) — the
  // chrono keeps running until it is.
  function stop(seconds: number): boolean {
    if (!run) return true;
    const handle = clocks.current.get(run.setId);
    if (handle) handle.write(seconds);
    else if (onWrite) onWrite(run.setId, seconds);
    else return false;
    useSetClockStore.getState().stop(clockKey);
    return true;
  }

  function press(): void {
    if (run) {
      // Stopped early: the time actually held.
      const held = Math.max(1, Math.round((Date.now() - run.start) / 1000));
      stop(run.target !== null ? Math.min(held, run.target) : held);
      return;
    }
    if (setId === null || setIndex === null) return;
    let target: number | null = null;
    if (mode === 'timer') {
      // The duration typed, else last time's.
      target = clocks.current.get(setId)?.typedSeconds() ?? lastSeconds;
      if (!target || target <= 0) {
        setError(L().sport.clock.needDuration);
        return;
      }
    }
    setError(null);
    useSetClockStore.getState().start(clockKey, { setId, index: setIndex, start: Date.now(), target });
  }

  // Mel, 2026-10-06 — the minuteur: a short beep at 3, 2 and 1, a long one
  // at zero, and the duration noted.
  const lastTick = useRef<number | null>(null);
  useEffect(() => {
    if (!run || run.target === null) {
      lastTick.current = null;
      return;
    }
    const left = Math.ceil(run.target - (now - run.start) / 1000);
    if (left <= 0) {
      // Ended while the screen was away: noted without a beep.
      if (stop(run.target) && left > -2) useRestTimerStore.getState().beep('end');
    } else if (left <= 3 && lastTick.current !== left) {
      lastTick.current = left;
      useRestTimerStore.getState().beep('tick');
    }
    // stop() only reads what these already change with.
  }, [now, run]);

  if (!run && setIndex === null) return null;

  const elapsed = run ? Math.max(0, now - run.start) / 1000 : 0;
  const shown = run?.target != null ? Math.max(0, Math.ceil(run.target - elapsed)) : Math.floor(elapsed);
  const index = run ? run.index : setIndex!;

  return (
    <View style={styles.wrapper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().sport.clock.toggle(!!run, mode === 'timer', index + 1)}
        style={[styles.button, { borderColor: run ? theme.colors.accent : theme.colors.borderHairline }]}
        onPress={press}
      >
        {run ? (
          <Icon name="stop" size={12} color={theme.colors.accentText} fill={theme.colors.accentText} />
        ) : (
          <Icon name={mode === 'timer' ? 'timer' : 'play'} size={14} color={theme.colors.inkPrimary} />
        )}
        <Text style={[styles.text, { color: run ? theme.colors.accentText : theme.colors.inkPrimary }]}>
          {run
            ? L().sport.clock.running(`${run.target !== null ? '−' : ''}${formatDurationInput(shown)}`, index + 1)
            : L().sport.clock.idle(mode === 'timer', index + 1)}
        </Text>
      </Pressable>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.error, { color: theme.colors.danger }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { paddingBottom: 6, paddingHorizontal: 4, gap: 2 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 8,
  },
  text: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  error: { fontSize: 12 },
});
