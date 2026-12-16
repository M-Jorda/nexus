import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useWorkoutsList } from '../../hooks/useTraining';
import { weekDays } from '../../lib/display';
import { todayDateKey } from '../../lib/format';
import { isInProgress } from '../../lib/training-format';
import { headline, percentHeadline, routineSeries, type SessionMeasure } from '../../lib/session-progress';
import { useSessionMeasureStore } from '../../store/session-measure.store';
import { MeasurePill } from '../sport/MeasurePill';
import { SessionChart, SessionLegend } from '../sport/SessionChart';
import { Tile } from './Tile';
import { TileMessage } from './TileMessage';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const measureWord = (measure: SessionMeasure): string => L().accueil.seances.measures[measure];

const NEXT_MEASURE: Record<SessionMeasure, SessionMeasure> = { volume: 'force', force: 'percent', percent: 'volume' };

function formatSigned(value: number): string {
  const rounded = Math.round(value);
  return rounded > 0 ? `+${rounded}` : rounded < 0 ? `−${Math.abs(rounded)}` : '0';
}

// Mel, 2026-10-21: a few % either way is a normal day, not a drop.
const STABLE_PERCENT = 3;

function formatChange(change: number): string {
  const rounded = Math.round(change);
  if (Math.abs(rounded) < STABLE_PERCENT) return '≈ stable';
  return `${rounded > 0 ? '↗' : '↘'} ${Math.abs(rounded)} %`;
}

// Accueil → Séances (Stories 15.3 + 15.4, DL-V2-16/17): how each routine
// progresses session after session in the chosen measure (Vol · Force · %),
// computed from the local sessions (offline). The pill changes the measure
// in place; the rest of the tile opens Sport, or resumes a running session.
export function SeancesTile() {
  const theme = useTheme();
  const router = useRouter();
  const measure = useSessionMeasureStore((state) => state.measure);
  const chooseMeasure = useSessionMeasureStore((state) => state.choose);
  const { data: workouts, isLoading, isError, refetch } = useWorkoutsList();
  const all = useMemo(() => workouts ?? [], [workouts]);
  const series = useMemo(() => routineSeries(all, measure), [all, measure]);
  const days = weekDays(todayDateKey());
  const weekCount = all.filter(
    (workout) =>
      workout.date >= days[0]! &&
      workout.date <= days[6]! &&
      !isInProgress(workout) &&
      workout.exercises.some((exercise) => exercise.sets.some((set) => set.completedAt !== null)),
  ).length;
  const running = all.find(isInProgress) ?? null;
  const openSport = () => router.navigate({ pathname: '/sport', params: { tab: 'seances', n: String(Date.now()) } });
  const pill = <MeasurePill />;

  if (isError && !workouts) {
    return (
      <Tile
        label={L().accueil.cards.seances}
        accessibilityLabel={L().accueil.loadFailedLabel(L().accueil.cards.seances)}
        onPress={() => void refetch()}
      >
        <TileMessage text={L().accueil.seances.loadFailed} action={L().common.retry} />
      </Tile>
    );
  }
  if (!isLoading && all.length === 0) {
    const text = L().accueil.seances.none;
    return (
      <Tile
        label={L().accueil.cards.seances}
        accessibilityLabel={`${L().accueil.cards.seances}. ${text}`}
        onPress={openSport}
      >
        <TileMessage text={text} accent />
      </Tile>
    );
  }

  const top = measure === 'percent' ? percentHeadline(series) : headline(series, todayDateKey());
  const onPress = running ? () => router.push(`/workouts/${running.id}`) : openSport;
  let spokenHead = L().accueil.seances.noData;
  if (top?.first) {
    spokenHead = L().accueil.seances.first(top.routine);
  } else if (top && measure === 'percent') {
    spokenHead = L().accueil.seances.percentSince(top.routine, formatSigned(top.change));
  } else if (top) {
    const rounded = Math.round(top.change);
    const over = top.trend ? L().accueil.seances.over4Weeks : '';
    spokenHead =
      Math.abs(rounded) < STABLE_PERCENT
        ? L().accueil.seances.stable(measureWord(measure), over, top.routine)
        : L().accueil.seances.moved(measureWord(measure), rounded > 0, Math.abs(rounded), over, top.routine);
  }
  const spoken = `${L().accueil.seances.spoken(spokenHead, weekCount)}${running ? L().accueil.seances.runningSpoken(running.name) : ''}`;

  return (
    <Tile
      label={L().accueil.cards.seances}
      right={pill}
      accessibilityLabel={spoken}
      accessibilityActions={[{ name: 'nextMeasure', label: L().accueil.seances.nextMeasure }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'nextMeasure') chooseMeasure(NEXT_MEASURE[measure]);
      }}
      onPress={onPress}
    >
      {isLoading ? (
        <Text style={[styles.figure, { color: theme.colors.inkSecondary }]}>…</Text>
      ) : top ? (
        <>
          <Text
            style={[
              styles.figure,
              // A drop in grey: a sign to read, not a failure.
              { color: top.change <= -STABLE_PERCENT ? theme.colors.inkSecondary : theme.colors.accentText },
            ]}
            numberOfLines={1}
          >
            {top.first
              ? L().accueil.seances.firstShort
              : measure === 'percent'
                ? `${formatSigned(top.change)} %`
                : `${formatChange(top.change)}${top.trend ? L().accueil.seances.weeks4 : ''}`}
            <Text style={[styles.routine, { color: theme.colors.inkSecondary }]}> {top.routine}</Text>
          </Text>
          <SessionChart series={series} height={56} />
          {running ? (
            <Text style={[styles.caption, { color: theme.colors.accentText }]} numberOfLines={1}>
              En cours : {running.name}
            </Text>
          ) : (
            <SessionLegend series={series} />
          )}
        </>
      ) : (
        <View>
          <TileMessage text={L().accueil.seances.noDataShown} />
          {running ? (
            <Text style={[styles.caption, { color: theme.colors.accentText }]} numberOfLines={1}>
              En cours : {running.name}
            </Text>
          ) : null}
        </View>
      )}
    </Tile>
  );
}

const styles = StyleSheet.create({
  figure: {
    fontSize: 20,
    fontWeight: '800',
  },
  routine: {
    fontSize: 11,
    fontWeight: '400',
  },
  caption: {
    fontSize: 11,
    marginTop: 4,
  },
});
