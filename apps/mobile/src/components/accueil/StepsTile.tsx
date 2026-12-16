import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActivityWeek } from '../../hooks/useWeight';
import { useWeekSwipe } from '../../hooks/useWeekSwipe';
import { useMe, useUpdatePersonalInfo } from '../../hooks/useUser';
import { useUiStore } from '../../store/ui.store';
import { weekdayLetters, formatNumber, shortDayLabel } from '../../lib/display';
import { todayDateKey } from '../../lib/format';
import { addDaysKey, mondayOfKey, weekKeys, weekLabel } from '../../lib/week';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { Tile } from './Tile';
import { L } from '../../i18n';

const DEFAULT_GOAL = 10_000;
const CHART_HEIGHT = 72;

// Mel, 2026-09-26 — today's steps against the daily goal, and the week's
// steps as bars (‹ › or a swipe to browse previous weeks, "Cette semaine"
// to come back). Tap the goal to change it. Mel, 2026-10-17: tap a day's
// bar to see its steps in big (tap it again, or « Aujourd'hui », to come back).
export function StepsTile() {
  const theme = useTheme();
  const today = todayDateKey();
  const hasPc = useUiStore((state) => state.pcBaseUrl) !== null;
  const [monday, setWeek] = useState(() => mondayOfKey(today));
  // The day shown in big: null for today.
  const [selected, setSelected] = useState<string | null>(null);
  const setMonday = (next: string | ((current: string) => string)) => {
    setSelected(null);
    setWeek(next);
  };
  const [editing, setEditing] = useState(false);
  const { data: me } = useMe();
  const goal = me?.personalInfo?.stepsGoal ?? DEFAULT_GOAL;
  const keys = weekKeys(monday);
  const { data: rows } = useActivityWeek(monday, keys[6]!, { enabled: hasPc });
  const { data: thisWeek } = useActivityWeek(mondayOfKey(today), addDaysKey(mondayOfKey(today), 6), { enabled: hasPc });
  const steps = new Map((rows ?? []).map((row) => [row.date, row.steps ?? 0]));
  const todaySteps = (thisWeek ?? []).find((row) => row.date === today)?.steps ?? 0;
  const shownDay = selected && selected !== today ? selected : null;
  const shownSteps = shownDay ? (steps.get(shownDay) ?? 0) : todaySteps;
  const isCurrentWeek = monday === mondayOfKey(today);
  const max = Math.max(goal * 1.2, ...keys.map((key) => steps.get(key) ?? 0));
  const counted = keys.filter((key) => key <= today && (steps.get(key) ?? 0) > 0);
  const average =
    counted.length > 0 ? counted.reduce((sum, key) => sum + (steps.get(key) ?? 0), 0) / counted.length : 0;
  const reached = counted.filter((key) => (steps.get(key) ?? 0) >= goal).length;
  // Never past this week: there are no steps in the future.
  const swipeHandlers = useWeekSwipe(
    () => setMonday((current) => (current === mondayOfKey(todayDateKey()) ? current : addDaysKey(current, 7))),
    () => setMonday((current) => addDaysKey(current, -7)),
  );

  if (!hasPc) {
    return null;
  }

  return (
    <Tile
      label={L().accueil.cards.steps}
      right={<Icon name="footprints" size={16} />}
      accessibilityLabel={L().accueil.steps.spoken(
        formatNumber(todaySteps),
        formatNumber(goal),
        isCurrentWeek ? L().accueil.steps.thisWeek : weekLabel(monday),
        formatNumber(average),
        reached,
      )}
      accessibilityActions={[
        { name: 'previous', label: L().accueil.steps.previous },
        ...(isCurrentWeek
          ? []
          : [
              { name: 'next', label: L().accueil.steps.next },
              { name: 'thisWeek', label: L().accueil.steps.backToThisWeek },
            ]),
        { name: 'goal', label: L().accueil.steps.changeGoal },
      ]}
      onAccessibilityAction={(event) => {
        const name = event.nativeEvent.actionName;
        if (name === 'previous') setMonday(addDaysKey(monday, -7));
        if (name === 'next' && !isCurrentWeek) setMonday(addDaysKey(monday, 7));
        if (name === 'thisWeek') setMonday(mondayOfKey(today));
        if (name === 'goal') setEditing(true);
      }}
    >
      {shownDay ? (
        <View style={styles.dayLine}>
          <Text style={[styles.dayName, { color: theme.colors.accentText }]}>{shortDayLabel(shownDay)}</Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setSelected(null)}>
            <Text style={[styles.thisWeekText, { color: theme.colors.accentText }]}>{L().accueil.steps.today}</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.today}>
        <Text style={[styles.big, { color: theme.colors.inkPrimary }]}>{formatNumber(shownSteps)}</Text>
        <Pressable hitSlop={8} onPress={() => setEditing(true)}>
          <Text style={[styles.goalText, { color: theme.colors.inkSecondary }]}>
            / {formatNumber(goal)} <Text style={{ color: theme.colors.accentText }}>{L().accueil.steps.goal}</Text>
          </Text>
        </Pressable>
      </View>
      <View style={[styles.progress, { backgroundColor: theme.colors.surfaceOverlay }]}>
        <View
          style={[
            styles.progressFill,
            { width: `${Math.min(100, Math.round((shownSteps / goal) * 100))}%`, backgroundColor: theme.colors.accent },
          ]}
        />
      </View>

      <View {...swipeHandlers}>
        <View style={styles.weekHeader}>
          <Pressable hitSlop={8} style={styles.arrow} onPress={() => setMonday(addDaysKey(monday, -7))}>
            <Icon name="chevronLeft" size={20} color={theme.colors.accentText} />
          </Pressable>
          <Text style={[styles.weekTitle, { color: theme.colors.inkSecondary }]}>
            {isCurrentWeek ? L().accueil.steps.thisWeek : weekLabel(monday)}
          </Text>
          <Pressable
            hitSlop={8}
            disabled={isCurrentWeek}
            style={[styles.arrow, isCurrentWeek && styles.disabled]}
            onPress={() => setMonday(addDaysKey(monday, 7))}
          >
            <Icon name="chevronRight" size={20} color={theme.colors.accentText} />
          </Pressable>
        </View>
        <View style={styles.chart}>
          <View
            style={[
              styles.goalLine,
              { bottom: 16 + (goal / max) * CHART_HEIGHT, backgroundColor: theme.colors.inkSecondary },
            ]}
          />
          {keys.map((key, index) => {
            const value = steps.get(key) ?? 0;
            const isToday = key === today;
            const isShown = key === (shownDay ?? today);
            const future = key > today;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={`${shortDayLabel(key)} : ${formatNumber(value)} pas`}
                accessibilityState={{ selected: isShown, disabled: future }}
                disabled={future}
                style={styles.column}
                onPress={() => setSelected(isShown || isToday ? null : key)}
              >
                <View style={styles.barArea}>
                  <View
                    style={[
                      styles.bar,
                      {
                        height: Math.max(value > 0 ? 3 : 0, Math.round((value / max) * CHART_HEIGHT)),
                        backgroundColor: value >= goal ? theme.colors.accent : theme.colors.inkSecondary,
                        opacity: key > today ? 0 : 1,
                      },
                    ]}
                  />
                </View>
                <Text
                  style={[
                    styles.letter,
                    { color: isShown ? theme.colors.accentText : theme.colors.inkSecondary },
                    isShown && { backgroundColor: theme.colors.surfaceOverlay },
                  ]}
                >
                  {weekdayLetters()[index]}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
          {counted.length === 0 ? L().accueil.steps.none : L().accueil.steps.week(formatNumber(average), reached)}
        </Text>
        {!isCurrentWeek ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().accueil.steps.backToThisWeek}
            hitSlop={8}
            style={[styles.thisWeek, { borderColor: theme.colors.accent }]}
            onPress={() => setMonday(mondayOfKey(today))}
          >
            <Text style={[styles.thisWeekText, { color: theme.colors.accentText }]}>{L().accueil.steps.thisWeek}</Text>
          </Pressable>
        ) : null}
      </View>
      <GoalSheet open={editing} goal={goal} onClose={() => setEditing(false)} />
    </Tile>
  );
}

function GoalSheet({ open, goal, onClose }: { open: boolean; goal: number; onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const update = useUpdatePersonalInfo();
  const [text, setText] = useState(String(goal));
  const [error, setError] = useState<string | null>(null);

  function save(): void {
    const value = Number(text.replace(/\s/g, ''));
    if (!Number.isInteger(value) || value < 1000 || value > 100_000) {
      setError('Entre 1 000 et 100 000 pas.');
      return;
    }
    // Shown at once, sent when the PC answers (useUser.ts).
    update.mutate(
      { stepsGoal: value },
      { onError: () => Alert.alert(L().accueil.steps.goalTitle, L().accueil.steps.goalRefused) },
    );
    onClose();
  }

  return (
    <KeyboardModal
      visible={open}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      onShow={() => {
        setText(String(goal));
        setError(null);
      }}
    >
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <KeyboardSheet
        restPadding={insets.bottom}
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            borderColor: theme.colors.borderHairline,
            paddingBottom: 16,
          },
        ]}
      >
        <Text style={[styles.sheetTitle, { color: theme.colors.inkPrimary }]}>{L().accueil.steps.goalSheet}</Text>
        <TextField
          value={text}
          onChangeText={setText}
          keyboardType="number-pad"
          accessibilityLabel={L().accueil.steps.goalTitle}
          style={[
            styles.input,
            {
              color: theme.colors.inkPrimary,
              borderColor: theme.colors.borderHairline,
              backgroundColor: theme.colors.surfaceBase,
            },
          ]}
        />
        {error ? <Text style={[styles.meta, { color: theme.colors.danger }]}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          style={[styles.save, { backgroundColor: theme.colors.accent }]}
          onPress={save}
        >
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
        </Pressable>
      </KeyboardSheet>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  today: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 4 },
  big: { fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  goalText: { fontSize: 14 },
  progress: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 6 },
  progressFill: { height: 8, borderRadius: 4 },
  weekHeader: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  arrow: { width: 40, height: 32, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.3 },
  weekTitle: { flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '600' },
  chart: { flexDirection: 'row', height: CHART_HEIGHT + 16, marginTop: 4 },
  goalLine: { position: 'absolute', left: 0, right: 0, height: 1, opacity: 0.6 },
  column: { flex: 1, alignItems: 'center' },
  barArea: { height: CHART_HEIGHT, justifyContent: 'flex-end' },
  bar: { width: 14, borderRadius: 4 },
  letter: {
    fontSize: 11,
    fontWeight: '700',
    height: 16,
    lineHeight: 16,
    minWidth: 20,
    textAlign: 'center',
    borderRadius: 8,
    overflow: 'hidden',
  },
  dayLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  dayName: { fontSize: 13, fontWeight: '700' },
  meta: { fontSize: 12, marginTop: 4 },
  thisWeek: {
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginTop: 8,
  },
  thisWeekText: { fontSize: 13, fontWeight: '600' },
  backdrop: { flex: 1 },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, padding: 16, gap: 12 },
  sheetTitle: { fontSize: 18, fontWeight: '600' },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 18 },
  save: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontSize: 16, fontWeight: '600' },
});
