import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import type { WeightLog } from '@nexus/types';
import { formatKg, todayDateKey } from '../../lib/format';
import {
  WEIGHT_RANGES,
  dailyWeighIns,
  daysInRange,
  niceTicks,
  shortWeekLabel,
  trailingAverages,
  weeklyAverages,
  weeksInRange,
  weightPace,
  weightProgress,
  type WeightPace,
  type CustomRange,
  type WeightRange,
} from '../../lib/weight-weeks';
import { SegmentedControl } from '../ui/SegmentedControl';
import { DateField } from '../ui/DateField';
import { addDaysKey } from '../../lib/week';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatDate } from '../../i18n/format';
import { formatWeight, toUnit } from '../../lib/units';

interface WeightChartProps {
  logs: WeightLog[];
  // Review addition: PersonalInfo.targetWeightKg previously had no reader
  // anywhere (write-only via the API) — this draws it as a dashed goal line
  // when set, the whole point of setting a target in the first place.
  targetWeightKg?: number | null;
  // Story 13.3: estimated weight on the days after the last weigh-in
  // (energy balance), drawn dashed from the last point.
  projection?: Array<{ date: string; weightKg: number }>;
}

const CHART_HEIGHT = 160;
const AXIS_WIDTH = 36;

type WeightView = 'tendance' | 'objectif';
const VIEWS = (): ReadonlyArray<{ value: WeightView; label: string }> => [
  { value: 'tendance', label: L().poids.chart.trend },
  { value: 'objectif', label: L().poids.chart.goal },
];
const PADDING_Y = 16;
const X_MARGIN = 3;
// Mel, 2026-10-11: from this many weigh-ins on the chart, the line is the
// 7-day trend and the weigh-ins faint dots around it (daily ups and downs
// drew a scribble over 3 weeks of daily weigh-ins).
const SMOOTH_FROM = 15;
const TREND_DAYS = 7;

// A hand-rolled SVG line chart, not a charting library — react-native-svg is
// already a dependency (used elsewhere), so this avoids pulling in
// victory-native (reanimated + skia) purely to plot a few dozen points at
// most for a single-user app. See project_eas_local_bundle_check memory:
// a new native dependency here means another ~1h20 EAS build to validate.
export function WeightChart({ logs: rawLogs, targetWeightKg, projection: allProjection = [] }: WeightChartProps) {
  const theme = useTheme();
  // Mel, 2026-09-29: far from the goal, a kilo lost vanished on a scale
  // stretched down to it. Tendance plots every weigh-in on a scale fitted to
  // them alone; Objectif keeps one point per week (the average of its
  // weigh-ins, Mel 2026-09-26) with the goal line and the projection.
  const [view, setView] = useState<WeightView>('tendance');
  const [period, setPeriod] = useState<WeightRange>('4w');
  // Mel, 2026-11-30: « de telle date à telle date » — the last 30 days at first.
  const [custom, setCustom] = useState<CustomRange>(() => ({
    from: addDaysKey(todayDateKey(), -30),
    to: todayDateKey(),
  }));
  // Mel, 2026-10-04: a touched point says its date and weight.
  const [selected, setSelected] = useState<number | null>(null);
  const [plotWidth, setPlotWidth] = useState(0);
  const selector = (
    <View style={styles.selector}>
      <SegmentedControl
        options={VIEWS()}
        value={view}
        onChange={(value) => {
          setView(value);
          setSelected(null);
        }}
      />
      <SegmentedControl
        options={WEIGHT_RANGES()}
        value={period}
        onChange={(value) => {
          setPeriod(value);
          setSelected(null);
        }}
      />
      {period === 'custom' ? (
        <View style={styles.customRange}>
          <View style={styles.customField}>
            <DateField
              label={L().poids.customRange.from}
              value={custom.from}
              maximumDate={custom.to}
              onChange={(from) => {
                setCustom((range) => ({ ...range, from }));
                setSelected(null);
              }}
            />
          </View>
          <View style={styles.customField}>
            <DateField
              label={L().poids.customRange.to}
              value={custom.to}
              minimumDate={custom.from}
              maximumDate={todayDateKey()}
              onChange={(to) => {
                setCustom((range) => ({ ...range, to }));
                setSelected(null);
              }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
  const today = todayDateKey();
  // One weigh-in per day, the last one entered (Mel, 2026-10-04).
  const allLogs = dailyWeighIns(rawLogs);
  // A single week's average is one point: 1 sem shows each weigh-in.
  const weekly = view === 'objectif' && period !== '1w';
  const logs = weekly
    ? weeksInRange(weeklyAverages(allLogs), period, today, custom).map((week) => ({ ...week, key: week.monday }))
    : daysInRange(allLogs, period, today, custom).map((log) => ({ ...log, monday: log.date, key: log.id }));
  // The estimate after the last weigh-in, in both views (Mel, 2026-10-04).
  // A range ended in the past shows no estimate.
  const projection = logs.length > 0 && !(period === 'custom' && custom.to < today) ? allProjection : [];
  const hasTarget = view === 'objectif' && targetWeightKg != null && Number.isFinite(targetWeightKg);
  const progress = weightProgress(allLogs, targetWeightKg);
  const pace = weightPace(allLogs, today, targetWeightKg);
  const paceText = pace ? paceSentence(pace, targetWeightKg ?? null, today) : null;
  const progressBar =
    progress || paceText ? (
      <View style={styles.progress}>
        {progress ? (
          <>
            <View style={[styles.progressTrack, { backgroundColor: theme.colors.surfaceOverlay }]}>
              <View
                style={[
                  styles.progressFill,
                  { backgroundColor: theme.colors.success, width: `${progress.fraction * 100}%` },
                ]}
              />
            </View>
            <Text style={[styles.legendText, { color: theme.colors.inkSecondary }]}>
              {progress.done >= 0
                ? L().poids.chart.lost(formatKg(progress.done), progress.losing)
                : L().poids.chart.wrongWay(formatKg(-progress.done), progress.losing)}
              {progress.remaining > 0 ? L().poids.chart.left(formatKg(progress.remaining)) : L().poids.chart.reached}
            </Text>
          </>
        ) : null}
        {paceText ? <Text style={[styles.paceText, { color: theme.colors.inkPrimary }]}>{paceText}</Text> : null}
      </View>
    ) : null;

  // Review fix: this used to bail out to a plain "add a second weigh-in"
  // message whenever there were fewer than 2 logs, even if a goal was
  // already set — hiding the one thing (the target) that's most useful to
  // see for someone who *just* set a goal and hasn't logged much yet. Only
  // the true zero-data and no-target cases fall back to a message now.
  if (logs.length === 0) {
    return (
      <View style={styles.empty}>
        {allLogs.length > 0 ? selector : null}
        <Text style={[styles.emptyText, { color: theme.colors.inkDisabled }]}>
          {allLogs.length > 0 ? L().poids.chart.noneInPeriod : L().poids.chart.none}
        </Text>
        {targetWeightKg != null ? (
          <Text
            style={[
              styles.legendText,
              styles.targetLegendText,
              { color: theme.colors.success },
              styles.emptyTargetText,
            ]}
          >
            {L().poids.tab.goal(formatKg(targetWeightKg as number))}
          </Text>
        ) : null}
      </View>
    );
  }
  if (logs.length < 2 && !hasTarget && projection.length === 0) {
    return (
      <View style={styles.empty}>
        {selector}
        <Text style={[styles.emptyText, { color: theme.colors.inkDisabled }]}>
          {allLogs.length > 1
            ? weekly
              ? L().poids.chart.oneWeek(formatKg(logs[0]!.weightKg))
              : L().poids.chart.oneWeighIn(formatKg(logs[0]!.weightKg))
            : L().poids.chart.addSecond}
        </Text>
        {progressBar}
      </View>
    );
  }

  const weights = [...logs.map((l) => l.weightKg), ...projection.map((p) => p.weightKg)];
  // The goal line must stay on-chart even if the target is above/below every
  // logged weight so far — extend the range to include it rather than
  // clipping it off the visible area.
  const rawMin = Math.min(...weights, ...(hasTarget ? [targetWeightKg as number] : []));
  const rawMax = Math.max(...weights, ...(hasTarget ? [targetWeightKg as number] : []));
  // Mel, 2026-10-04: graduated weights on the left (round values, thin
  // lines) instead of a min / max pair under the chart.
  // Mel, 2026-11-04: graduated in the unit shown (round lb in lb).
  const { low: min, high: max, ticks } = niceTicks(toUnit(rawMin), toUnit(rawMax));
  const range = max - min;
  const usableHeight = CHART_HEIGHT - PADDING_Y * 2;
  // A weight in kg; the ticks are already in the unit shown.
  const yUnit = (value: number) => PADDING_Y + usableHeight - ((value - min) / range) * usableHeight;
  const yOf = (kg: number) => yUnit(toUnit(kg));
  const targetY = hasTarget ? yOf(targetWeightKg as number) : null;

  // Review fix: spacing points by array index (i / (logs.length - 1))
  // rendered a 1-day gap and a 6-month gap identically — the x axis now
  // reflects actual elapsed time between weigh-ins instead. `logs` is
  // already date-ascending (useWeightLogs's sort), so the first/last entries
  // are the span's bounds. A single day (a zero-width span) would otherwise
  // divide by zero.
  const dayMs = (dateKey: string) => new Date(`${dateKey}T00:00:00Z`).getTime();
  const firstDay = dayMs(logs[0]!.date);
  const lastDay = Math.max(dayMs(logs[logs.length - 1]!.date), ...projection.map((p) => dayMs(p.date)));
  const daySpan = lastDay - firstDay || 1;
  // A margin on both sides, so the end points and their bubble aren't cut.
  const xOf = (dateKey: string) => X_MARGIN + ((dayMs(dateKey) - firstDay) / daySpan) * (100 - 2 * X_MARGIN);

  const smoothed = !weekly && logs.length >= SMOOTH_FROM;
  const trends = smoothed ? trailingAverages(allLogs, TREND_DAYS) : null;
  const lineKg = (log: { date: string; weightKg: number }) => trends?.get(log.date) ?? log.weightKg;
  const points = logs.map((log) => ({ x: xOf(log.date), y: yOf(lineKg(log)) }));
  const pathD = smoothed ? smoothPath(points) : points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  // Starts at the fitted weight of the last weigh-in (the projection's first
  // point), not the raw scale reading.
  const projectionD =
    projection.length > 1
      ? projection.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.date)} ${yOf(p.weightKg)}`).join(' ')
      : null;

  // What a touch can land on: each point, then the estimated days.
  const marks: Mark[] = [
    ...logs.map((log) => ({
      x: xOf(log.date),
      y: yOf(log.weightKg),
      kg: log.weightKg,
      label: weekly
        ? L().poids.chart.weekOf(shortWeekLabel(log.monday))
        : trends
          ? L().poids.chart.trendAt(dayLabel(log.date), formatKg(lineKg(log)))
          : dayLabel(log.date),
      estimated: false,
    })),
    ...projection.slice(1).map((p) => ({
      x: xOf(p.date),
      y: yOf(p.weightKg),
      kg: p.weightKg,
      label: L().poids.chart.estimated(dayLabel(p.date)),
      estimated: true,
    })),
  ];
  const mark = selected !== null ? marks[selected] : undefined;
  function onTouch(locationX: number): void {
    if (plotWidth <= 0) return;
    const x = (locationX / plotWidth) * 100;
    let nearest = 0;
    marks.forEach((candidate, index) => {
      if (Math.abs(candidate.x - x) < Math.abs(marks[nearest]!.x - x)) nearest = index;
    });
    setSelected(nearest === selected ? null : nearest);
  }

  const first = logs[0]!;
  const last = logs[logs.length - 1]!;
  // Smoothed: the trend's change, not two single weigh-ins'.
  const delta = Math.round((lineKg(last) - lineKg(first)) * 10) / 10;
  const middleDay = new Date(firstDay + daySpan / 2).toISOString().slice(0, 10);
  const lastShown = new Date(lastDay).toISOString().slice(0, 10);
  const bubbleWidth = trends ? 190 : 150;

  return (
    <View style={styles.container}>
      {selector}
      <Text accessibilityLiveRegion="polite" style={[styles.summary, { color: theme.colors.inkPrimary }]}>
        {formatWeight(last.weightKg)}{' '}
        {weekly ? L().poids.chart.thatWeek : L().poids.chart.on(shortWeekLabel(last.date))}
        {logs.length > 1
          ? L().poids.chart.overPeriod(`${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${formatKg(Math.abs(delta))}`)
          : ''}
      </Text>
      <View style={styles.chartRow}>
        <View style={[styles.axis, { height: CHART_HEIGHT }]}>
          {ticks.map((tick) => (
            <Text
              key={tick}
              style={[styles.tickText, { top: yUnit(tick) - 7, color: theme.colors.inkSecondary }]}
              numberOfLines={1}
            >
              {formatTick(tick)}
            </Text>
          ))}
        </View>
        <Pressable
          accessibilityRole="adjustable"
          accessibilityLabel={L().poids.chart.touch}
          style={styles.plot}
          onLayout={(event) => setPlotWidth(event.nativeEvent.layout.width)}
          onPress={(event) => onTouch(event.nativeEvent.locationX)}
        >
          <Svg width="100%" height={CHART_HEIGHT} viewBox={`0 0 100 ${CHART_HEIGHT}`} preserveAspectRatio="none">
            {ticks.map((tick) => (
              <Line
                key={tick}
                x1="0"
                y1={yUnit(tick)}
                x2="100"
                y2={yUnit(tick)}
                stroke={theme.colors.borderHairline}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {targetY !== null ? (
              <Line
                x1="0"
                y1={targetY}
                x2="100"
                y2={targetY}
                stroke={theme.colors.success}
                strokeWidth="1.5"
                strokeDasharray="4,3"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
            {mark ? (
              <Line
                x1={mark.x}
                y1="0"
                x2={mark.x}
                y2={CHART_HEIGHT}
                stroke={theme.colors.inkDisabled}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
            <Path
              d={pathD}
              stroke={theme.colors.accent}
              strokeWidth="2"
              fill="none"
              vectorEffect="non-scaling-stroke"
            />
            {projectionD ? (
              <Path
                d={projectionD}
                stroke={theme.colors.accent}
                strokeWidth="2"
                strokeDasharray="3,3"
                strokeOpacity={0.7}
                fill="none"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </Svg>
          {/* Dots drawn as views: in the stretched SVG a circle turns into an
              ellipse. */}
          {plotWidth > 0
            ? marks.map((point, index) =>
                point.estimated && index !== selected ? null : (
                  <View
                    key={index}
                    pointerEvents="none"
                    style={[
                      styles.dot,
                      smoothed && !point.estimated && styles.dotFaint,
                      index === selected && styles.dotSelected,
                      {
                        left: (point.x / 100) * plotWidth - (index === selected ? 5 : 3),
                        top: point.y - (index === selected ? 5 : 3),
                        backgroundColor: point.estimated ? theme.colors.surfaceRaised : theme.colors.accent,
                        borderColor: theme.colors.accent,
                      },
                    ]}
                  />
                ),
              )
            : null}
          {mark && plotWidth > 0 ? (
            <View
              pointerEvents="none"
              style={[
                styles.bubble,
                {
                  width: bubbleWidth,
                  left: Math.min(Math.max(0, (mark.x / 100) * plotWidth - bubbleWidth / 2), plotWidth - bubbleWidth),
                  top: mark.y > CHART_HEIGHT / 2 ? 2 : CHART_HEIGHT - 44,
                  backgroundColor: theme.colors.surfaceOverlay,
                  borderColor: theme.colors.borderHairline,
                },
              ]}
            >
              <Text style={[styles.bubbleKg, { color: theme.colors.inkPrimary }]}>
                {mark.estimated ? '≈ ' : ''}
                {formatWeight(mark.kg)}
              </Text>
              <Text style={[styles.bubbleDate, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
                {mark.label}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>
      <View style={[styles.legend, styles.dates]}>
        <Text style={[styles.legendText, { color: theme.colors.inkSecondary }]}>{shortWeekLabel(first.date)}</Text>
        <Text style={[styles.legendText, { color: theme.colors.inkSecondary }]}>{shortWeekLabel(middleDay)}</Text>
        <Text style={[styles.legendText, { color: theme.colors.inkSecondary }]}>{shortWeekLabel(lastShown)}</Text>
      </View>
      <View style={[styles.legend, styles.dates]}>
        <Text style={[styles.legendText, { color: theme.colors.inkDisabled }]}>
          {weekly ? L().poids.chart.weekly : smoothed ? L().poids.chart.smoothed : L().poids.chart.each}
          {projection.length > 1 ? L().poids.chart.dotted : ''}
        </Text>
        {hasTarget ? (
          <Text style={[styles.legendText, styles.targetLegendText, { color: theme.colors.successText }]}>
            {L().poids.tab.goal(formatKg(targetWeightKg as number))}
          </Text>
        ) : null}
      </View>
      {progressBar}
    </View>
  );
}

interface Mark {
  x: number;
  y: number;
  kg: number;
  label: string;
  estimated: boolean;
}

// "jeu. 2 oct."
function dayLabel(dateKey: string): string {
  return formatDate(`${dateKey}T00:00:00Z`, {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

// A smooth curve through the points (Catmull-Rom as cubic Béziers): the
// trend reads as a line, not as steps.
function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length < 3) return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${p2.x} ${p2.y}`;
  }
  return d;
}

// "79,5"
function formatTick(kg: number): string {
  return String(Math.round(kg * 100) / 100).replace('.', L().common.decimal);
}

// Mel, 2026-10-04: "à ce rythme, tu atteindras ton objectif vers le …".
function paceSentence(pace: WeightPace, targetKg: number | null, today: string): string {
  const perWeek = `${pace.kgPerWeek > 0 ? '+' : pace.kgPerWeek < 0 ? '−' : '±'}${formatKg(Math.abs(pace.kgPerWeek))}`;
  const rhythm = L().poids.chart.rhythm(perWeek);
  if (targetKg == null) return rhythm;
  if (pace.reachDate === 'reached') return `${rhythm}${L().poids.chart.goalReached(formatKg(targetKg))}`;
  if (pace.reachDate === null) {
    return Math.abs(pace.kgPerWeek) < 0.05 ? `${rhythm}${L().poids.chart.stable}` : `${rhythm}${L().poids.chart.away}`;
  }
  const days = (Date.parse(pace.reachDate) - Date.parse(today)) / 86_400_000;
  if (days > 730) return `${rhythm}${L().poids.chart.overTwoYears(formatKg(targetKg))}`;
  const when = formatDate(`${pace.reachDate}T00:00:00Z`, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    ...(pace.reachDate.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
  });
  const weeks = Math.round(days / 7);
  return `${rhythm}${L().poids.chart.reachBy(formatKg(targetKg), when, weeks)}`;
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  selector: {
    alignSelf: 'stretch',
    marginHorizontal: -16,
  },
  customRange: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
  },
  customField: {
    flex: 1,
  },
  progress: {
    alignSelf: 'stretch',
    marginTop: 12,
    gap: 6,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  summary: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  dates: {
    marginLeft: AXIS_WIDTH,
  },
  chartRow: {
    flexDirection: 'row',
  },
  axis: {
    width: AXIS_WIDTH,
  },
  tickText: {
    position: 'absolute',
    right: 6,
    fontSize: 11,
  },
  plot: {
    flex: 1,
  },
  dot: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.5,
  },
  dotFaint: {
    opacity: 0.35,
    borderWidth: 0,
  },
  dotSelected: {
    width: 10,
    height: 10,
    borderRadius: 5,
    opacity: 1,
    borderWidth: 1.5,
  },
  bubble: {
    position: 'absolute',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  bubbleKg: {
    fontSize: 14,
    fontWeight: '700',
  },
  bubbleDate: {
    fontSize: 11,
  },
  paceText: {
    fontSize: 13,
  },
  legendText: {
    fontSize: 12,
  },
  // Colour applied inline from theme.colors.success (matches the goal line).
  targetLegendText: {
    fontWeight: '500',
  },
  empty: {
    paddingHorizontal: 16,
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
  },
  emptyTargetText: {
    marginTop: 8,
  },
});
