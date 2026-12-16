import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { buildMonthMatrix, weekdayLabels } from '../../lib/calendar';
import { layoutWeek, type ViewOccurrence } from '../../lib/calendar-view';
import { useTheme } from '../../theme/useTheme';
import { todayDateKey } from '../../lib/format';
import { zodiacSign, zodiacTint, type ZodiacSign } from '../../lib/zodiac';
import { Flag } from './Flag';
import { ZodiacGlyph } from './ZodiacGlyph';
import { L } from '../../i18n';

const MAX_LANES = 3;
const DAY_NUMBER_HEIGHT = 20;
const LANE_HEIGHT = 16;
const MORE_HEIGHT = 12;
// Mel, 2026-10-02 — workouts are dots under the day's number, not bars: full
// once done, a ring until then.
const DOT_SIZE = 7;
const DOT_ROW_HEIGHT = 10;
const MAX_DOTS = 3;
// Mel, 2026-10-23 — each sign's drawing, faint behind its days (a sign seen
// for less than a week in the grid has none: it would spill over the next).
const GLYPH_SIZE = 96;
const GLYPH_MIN_DAYS = 7;
const GRID_PADDING = 4;

// Mel, 2026-09-27 — the month as weeks: the days (the touch targets), then
// the week's bars on top — a multi-day event is one bar across its days, in
// the day order (importance, then length; see calendar-view.ts::layoutWeek).
// One row per week with flex: 1 cells: a single wrapping row overflowed by a
// fraction of a pixel and pushed each Sunday under "Lun".
export function CalendarMonthGrid({
  monthDate,
  selectedDateKey,
  occurrences,
  onSelectDay,
}: {
  monthDate: Date;
  selectedDateKey: string;
  // Already in the day order (compareOccurrences).
  occurrences: ViewOccurrence[];
  onSelectDay: (dateKey: string) => void;
}) {
  const theme = useTheme();
  const today = todayDateKey();
  const cells = buildMonthMatrix(monthDate);
  const workouts = occurrences.filter((occurrence) => occurrence.rule.kind === 'workout');
  const others = occurrences.filter((occurrence) => occurrence.rule.kind !== 'workout');
  const workoutsOn = (dateKey: string) =>
    workouts.filter((occurrence) => occurrence.start <= dateKey && occurrence.end >= dateKey);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  // The weeks' heights vary with their bars: measured, to centre the drawings.
  const [weekBoxes, setWeekBoxes] = useState<Record<number, { y: number; height: number }>>({});
  const [gridWidth, setGridWidth] = useState(0);
  const signs = cells.map((cell) => zodiacSign(cell.dateKey));
  // The grid's days in runs of one sign (two or three runs a month).
  const runs: Array<{ sign: ZodiacSign; indexes: number[] }> = [];
  signs.forEach((sign, index) => {
    const last = runs[runs.length - 1];
    if (last && last.sign === sign) last.indexes.push(index);
    else runs.push({ sign, indexes: [index] });
  });
  const cellWidth = (gridWidth - 2 * GRID_PADDING) / 7;
  const glyphs = runs.flatMap(({ sign, indexes }) => {
    const boxes = indexes.map((index) => weekBoxes[Math.floor(index / 7)]);
    if (indexes.length < GLYPH_MIN_DAYS || gridWidth === 0 || boxes.some((box) => !box)) return [];
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const x = GRID_PADDING + (mean(indexes.map((index) => index % 7)) + 0.5) * cellWidth;
    const y = mean(boxes.map((box) => box!.y + box!.height / 2));
    return [{ sign, left: x - GLYPH_SIZE / 2, top: y - GLYPH_SIZE / 2 }];
  });

  return (
    <View>
      <View style={styles.weekdayRow}>
        {weekdayLabels().map((label) => (
          <Text key={label} style={[styles.weekdayLabel, { color: theme.colors.inkSecondary }]}>
            {label}
          </Text>
        ))}
      </View>
      <View style={styles.grid} onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {glyphs.map((glyph) => (
            <View key={glyph.sign.name} style={[styles.glyph, { left: glyph.left, top: glyph.top }]}>
              <ZodiacGlyph
                sign={glyph.sign}
                size={GLYPH_SIZE}
                color={zodiacTint(glyph.sign.element, theme.scheme, 'drawing')}
              />
            </View>
          ))}
        </View>
        {weeks.map((week, row) => {
          const { bars, hidden } = layoutWeek(others, week[0]!.dateKey, MAX_LANES);
          const lanes = bars.reduce((max, bar) => Math.max(max, bar.lane + 1), 0);
          // The dots' row, only in a week that has a workout.
          const dotRow = week.some((cell) => workoutsOn(cell.dateKey).length > 0) ? DOT_ROW_HEIGHT : 0;
          const top = DAY_NUMBER_HEIGHT + dotRow;
          const height = top + Math.max(2, lanes) * LANE_HEIGHT + (hidden.some(Boolean) ? MORE_HEIGHT : 0) + 4;
          return (
            <View
              key={week[0]!.dateKey}
              style={[styles.week, { minHeight: height }]}
              onLayout={(event) => {
                const { y, height: measured } = event.nativeEvent.layout;
                setWeekBoxes((boxes) =>
                  boxes[row]?.y === y && boxes[row]?.height === measured
                    ? boxes
                    : { ...boxes, [row]: { y, height: measured } },
                );
              }}
            >
              {week.map((cell, col) => {
                const isSelected = cell.dateKey === selectedDateKey;
                const sign = signs[row * 7 + col]!;
                return (
                  <Pressable
                    key={cell.dateKey}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected, disabled: !cell.inCurrentMonth }}
                    accessibilityLabel={`${cell.date.getDate()}${L().calendrier.screen.cell(workoutsOn(cell.dateKey).length, hidden[col] ?? 0)}, ${sign.name}`}
                    disabled={!cell.inCurrentMonth}
                    style={[
                      styles.cell,
                      {
                        borderColor: theme.colors.borderHairline,
                        backgroundColor: zodiacTint(sign.element, theme.scheme, 'day'),
                      },
                      !cell.inCurrentMonth && styles.cellOutside,
                    ]}
                    onPress={() => onSelectDay(cell.dateKey)}
                  >
                    <Text
                      style={[
                        styles.dayNumber,
                        { color: theme.colors.inkPrimary },
                        !cell.inCurrentMonth && { color: theme.colors.inkDisabled },
                        isSelected && [styles.dayNumberSelected, { color: theme.colors.accentText }],
                      ]}
                    >
                      {cell.date.getDate()}
                    </Text>
                    {isSelected ? (
                      <View pointerEvents="none" style={[styles.selectedRing, { borderColor: theme.colors.accent }]} />
                    ) : null}
                    {dotRow > 0 ? (
                      <View style={[styles.dots, { top: DAY_NUMBER_HEIGHT }]}>
                        {workoutsOn(cell.dateKey)
                          .slice(0, MAX_DOTS)
                          .map((occurrence) => {
                            const ahead = cell.inCurrentMonth && cell.dateKey >= today;
                            return (
                              <View
                                key={occurrence.key}
                                style={[
                                  styles.dot,
                                  occurrence.done
                                    ? { backgroundColor: theme.colors.success }
                                    : {
                                        borderWidth: 1.5,
                                        borderColor: ahead ? theme.colors.success : theme.colors.inkDisabled,
                                      },
                                ]}
                              />
                            );
                          })}
                      </View>
                    ) : null}
                    {hidden[col] ? (
                      <Text
                        style={[styles.more, { color: theme.colors.inkSecondary, top: top + MAX_LANES * LANE_HEIGHT }]}
                      >
                        +{hidden[col]}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                {bars.map((bar) => (
                  <View
                    key={bar.occurrence.key}
                    style={[
                      styles.bar,
                      {
                        top: top + bar.lane * LANE_HEIGHT,
                        left: `${(bar.col / 7) * 100}%`,
                        width: `${(bar.span / 7) * 100}%`,
                        backgroundColor: bar.occurrence.rule.color ?? theme.colors.accent,
                        borderTopLeftRadius: bar.continuesBefore ? 0 : 4,
                        borderBottomLeftRadius: bar.continuesBefore ? 0 : 4,
                        borderTopRightRadius: bar.continuesAfter ? 0 : 4,
                        borderBottomRightRadius: bar.continuesAfter ? 0 : 4,
                        opacity: bar.occurrence.done ? 0.45 : 1,
                      },
                    ]}
                  >
                    {bar.occurrence.rule.flag ? <Flag country={bar.occurrence.rule.flag} height={8} /> : null}
                    <Text numberOfLines={1} style={[styles.barText, bar.occurrence.done && styles.barTextDone]}>
                      {bar.occurrence.rule.title}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dots: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: DOT_ROW_HEIGHT,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 3,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
  },
  weekdayRow: {
    flexDirection: 'row',
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
  },
  grid: {
    paddingHorizontal: GRID_PADDING,
  },
  week: {
    flexDirection: 'row',
  },
  cell: {
    flex: 1,
    paddingTop: 3,
    paddingHorizontal: 2,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cellOutside: {
    opacity: 0.3,
  },
  dayNumber: {
    fontSize: 12,
    height: DAY_NUMBER_HEIGHT - 3,
  },
  dayNumberSelected: {
    fontWeight: '700',
  },
  selectedRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 1.5,
    borderRadius: 4,
  },
  glyph: {
    position: 'absolute',
  },
  more: {
    position: 'absolute',
    left: 3,
    fontSize: 9,
  },
  bar: {
    position: 'absolute',
    height: LANE_HEIGHT - 2,
    paddingHorizontal: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  barText: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '600',
  },
  barTextDone: {
    textDecorationLine: 'line-through',
  },
});
