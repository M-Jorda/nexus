import { FlexWidget, OverlapWidget, TextWidget } from 'react-native-android-widget';
import type { ColorProp } from 'react-native-android-widget';
import { occursOn, type HolidayCountry } from '@nexus/types';
// Widgets are plain functions rendered outside the app's component tree by
// react-native-android-widget — they cannot call useTheme(). Their colors
// come from widget-colors.ts (the stored Apparence preference), passed in.
import { rounded, type ThemeColors } from '../../theme/tokens';
import { buildMonthMatrix, monthLabel, weekdayLabels } from '../../lib/calendar';
import { layoutWeek, type ViewOccurrence, type WeekBar } from '../../lib/calendar-view';
import { BANDS } from '../../components/calendar/Flag';

const HEADER_HEIGHT = 36;
const WEEKDAYS_HEIGHT = 16;
const PADDING = 8;
// The app's grid (CalendarMonthGrid.tsx): the day's number, the workouts'
// dots, then up to 3 lanes of bars and a "+N".
const DAY_NUMBER_HEIGHT = 20;
const LANE_HEIGHT = 15;
const MORE_HEIGHT = 11;
const MAX_LANES = 3;
// Mel, 2026-10-02: a workout is a dot, not a title, in the month's cells.
const DOT_SIZE = 6;
const DOT_ROW_HEIGHT = 9;
const MAX_DOTS = 3;

export interface CalendarWidgetProps {
  month: Date;
  today: string;
  // The grid's range, in the day order, the Mémoire tasks included.
  occurrences: ViewOccurrence[];
  colors: ThemeColors;
  // The widget's size on the home screen, in dp.
  width: number;
  height: number;
}

// "#RRGGBB" at `alpha`: a done bar is faded, as in the app (opacity 0.45).
function faded(color: string, alpha: number): ColorProp {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!match) return color as ColorProp;
  const [r, g, b] = match.slice(1).map((hex) => parseInt(hex, 16)) as [number, number, number];
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Flag.tsx's bands, as widget views.
function WidgetFlag({ country, height }: { country: HolidayCountry; height: number }) {
  const { direction, bands } = BANDS[country];
  return (
    <FlexWidget
      style={{
        width: Math.round(height * 1.5),
        height,
        flexDirection: direction,
        marginRight: 3,
        borderRadius: 1,
        borderWidth: 0.5,
        borderColor: '#00000033',
      }}
    >
      {bands.map(([color, weight], index) => (
        <FlexWidget
          key={index}
          style={{
            flex: weight,
            ...(direction === 'row' ? { height: 'match_parent' } : { width: 'match_parent' }),
            backgroundColor: color as ColorProp,
          }}
        />
      ))}
    </FlexWidget>
  );
}

// The month as the calendar screen draws it (Mel, 2026-10-07: "the same
// way as the app's calendar"): each week's days, then its bars on top — a
// multi-day event one bar across its days, in the domain's color, in the day
// order (layoutWeek); holidays with their flag, workouts as dots, "+N" past
// the lanes. ‹ › switch months and select the 1st, as in the app; the month
// title comes back to today; "+" adds an event (widget-new-event). The month
// takes the whole widget and a day opens the app's calendar on it (Mel,
// 2026-10-11: « enlever la partie ouvrante en bas » — the day's list is gone).
export function CalendarWidget({ month, today, occurrences, colors, width, height }: CalendarWidgetProps) {
  const cells = buildMonthMatrix(month);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const weekHeight = (height - PADDING * 2 - HEADER_HEIGHT - WEEKDAYS_HEIGHT) / weeks.length;
  const narrow = width / 7 < 44;
  // Mel, 2026-10-10 — « le widget affiche mal les anniversaires, tâches »: a
  // widget's row shares only the room left after each child's own width, so
  // a bar with a long title took more than its days and pushed the others.
  // Every column — days, dots, bars, gaps — is this many pixels wide.
  const colWidth = Math.floor((width - PADDING * 2) / 7);
  const workouts = occurrences.filter((occurrence) => occurrence.rule.kind === 'workout');
  const others = occurrences.filter((occurrence) => occurrence.rule.kind !== 'workout');
  const workoutsOn = (day: string) => workouts.filter((occurrence) => occursOn(occurrence, day));

  const headerButton = (text: string, clickAction: string, data?: Record<string, unknown>) => (
    <FlexWidget
      clickAction={clickAction}
      {...(data ? { clickActionData: data } : {})}
      style={{ width: 40, height: HEADER_HEIGHT, alignItems: 'center', justifyContent: 'center' }}
    >
      <TextWidget text={text} style={{ fontSize: 20, fontWeight: 'bold', color: colors.accentText }} />
    </FlexWidget>
  );

  // Full once done; a ring until then (grey when the day is over or outside
  // the month).
  const workoutDot = (occurrence: ViewOccurrence, ahead: boolean) => (
    <FlexWidget
      key={occurrence.key}
      style={
        occurrence.done
          ? { width: DOT_SIZE, height: DOT_SIZE, borderRadius: DOT_SIZE / 2, backgroundColor: colors.success }
          : {
              width: DOT_SIZE,
              height: DOT_SIZE,
              borderRadius: DOT_SIZE / 2,
              borderWidth: 1,
              borderColor: ahead ? colors.success : colors.inkDisabled,
            }
      }
    />
  );

  const bar = (item: WeekBar) => {
    const { rule } = item.occurrence;
    const color = rule.color ?? colors.accent;
    return (
      <FlexWidget
        key={item.occurrence.key}
        style={{ width: colWidth * item.span, height: 'match_parent', paddingHorizontal: 1, paddingTop: 1 }}
      >
        <FlexWidget
          style={{
            width: 'match_parent',
            height: 'match_parent',
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 3,
            backgroundColor: item.occurrence.done ? faded(color, 0.45) : (color as ColorProp),
            borderTopLeftRadius: item.continuesBefore ? 0 : 4,
            borderBottomLeftRadius: item.continuesBefore ? 0 : 4,
            borderTopRightRadius: item.continuesAfter ? 0 : 4,
            borderBottomRightRadius: item.continuesAfter ? 0 : 4,
          }}
        >
          {rule.flag ? <WidgetFlag country={rule.flag} height={7} /> : null}
          <TextWidget
            text={item.occurrence.done ? `✓ ${rule.title}` : rule.title}
            maxLines={1}
            truncate="END"
            style={{ fontSize: narrow ? 8 : 9, fontWeight: 'bold', color: '#FFFFFF' }}
          />
        </FlexWidget>
      </FlexWidget>
    );
  };

  // One lane of a week: its bars, and spacers on the days it leaves free.
  const lane = (bars: WeekBar[], index: number) => {
    const row: ReturnType<typeof bar>[] = [];
    let col = 0;
    for (const item of bars.filter((b) => b.lane === index).sort((a, b) => a.col - b.col)) {
      if (item.col > col) row.push(<FlexWidget key={`gap-${col}`} style={{ width: colWidth * (item.col - col) }} />);
      row.push(bar(item));
      col = item.col + item.span;
    }
    if (col < 7) row.push(<FlexWidget key={`gap-${col}`} style={{ width: colWidth * (7 - col) }} />);
    return (
      <FlexWidget key={index} style={{ flexDirection: 'row', width: 'match_parent', height: LANE_HEIGHT }}>
        {row}
      </FlexWidget>
    );
  };

  const week = (days: typeof cells, row: number) => {
    const hasDots = days.some((cell) => workoutsOn(cell.dateKey).length > 0);
    const dotRow = hasDots ? DOT_ROW_HEIGHT : 0;
    // As many lanes as the week's height holds, up to the app's 3.
    const maxLanes = Math.max(
      0,
      Math.min(MAX_LANES, Math.floor((weekHeight - DAY_NUMBER_HEIGHT - dotRow - MORE_HEIGHT) / LANE_HEIGHT)),
    );
    const { bars, hidden } = layoutWeek(others, days[0]!.dateKey, maxLanes);
    const lanes = bars.reduce((max, item) => Math.max(max, item.lane + 1), 0);
    return (
      <FlexWidget key={row} style={{ width: 'match_parent', flex: 1 }}>
        <OverlapWidget style={{ width: 'match_parent', height: 'match_parent' }}>
          {/* The days: the touch targets, under the bars. */}
          <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', height: 'match_parent' }}>
            {days.map((cell) => {
              const isToday = cell.dateKey === today;
              const color = isToday
                ? colors.accentForeground
                : !cell.inCurrentMonth
                  ? colors.inkDisabled
                  : colors.inkPrimary;
              // As in the app, the other months' days are not touchable.
              const click = !cell.inCurrentMonth
                ? {}
                : { clickAction: 'OPEN_URI', clickActionData: { uri: `nexus://calendar?date=${cell.dateKey}` } };
              return (
                <FlexWidget
                  key={cell.dateKey}
                  {...click}
                  style={{
                    width: colWidth,
                    height: 'match_parent',
                    paddingLeft: 2,
                    paddingTop: 1,
                    borderWidth: 0.5,
                    borderColor: colors.borderHairline,
                  }}
                >
                  <FlexWidget
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 9,
                      alignItems: 'center',
                      justifyContent: 'center',
                      ...(isToday ? { backgroundColor: colors.accent } : {}),
                    }}
                  >
                    <TextWidget
                      text={String(cell.date.getDate())}
                      style={{ fontSize: 11, color, ...(isToday ? { fontWeight: 'bold' } : {}) }}
                    />
                  </FlexWidget>
                </FlexWidget>
              );
            })}
          </FlexWidget>
          {/* The bars and dots, untouchable: a touch reaches the day below. */}
          <FlexWidget style={{ flexDirection: 'column', width: 'match_parent', height: 'match_parent' }}>
            <FlexWidget style={{ width: 'match_parent', height: DAY_NUMBER_HEIGHT }} />
            {hasDots ? (
              <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', height: DOT_ROW_HEIGHT }}>
                {days.map((cell) => (
                  <FlexWidget
                    key={cell.dateKey}
                    style={{
                      width: colWidth,
                      flexDirection: 'row',
                      justifyContent: 'center',
                      alignItems: 'center',
                      flexGap: 2,
                    }}
                  >
                    {workoutsOn(cell.dateKey)
                      .slice(0, MAX_DOTS)
                      .map((occurrence) => workoutDot(occurrence, cell.inCurrentMonth && cell.dateKey >= today))}
                  </FlexWidget>
                ))}
              </FlexWidget>
            ) : null}
            {maxLanes === 0 ? (
              // Too small for bars: a dot per day that has something.
              <FlexWidget style={{ flexDirection: 'row', width: 'match_parent' }}>
                {days.map((cell, col) => (
                  <FlexWidget key={cell.dateKey} style={{ width: colWidth, alignItems: 'center' }}>
                    <TextWidget
                      text={hidden[col] ? '•' : ' '}
                      style={{ fontSize: 10, color: cell.inCurrentMonth ? colors.accentText : colors.inkDisabled }}
                    />
                  </FlexWidget>
                ))}
              </FlexWidget>
            ) : null}
            {/* No fragment (<>…</>) in a widget: build-widget-tree calls each
                element's type as a function, a fragment throws and the
                widget stays blank (2026-10-02). */}
            {Array.from({ length: lanes }, (_, index) => lane(bars, index))}
            {maxLanes > 0 && hidden.some(Boolean) ? (
              <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', height: MORE_HEIGHT }}>
                {hidden.map((count, col) => (
                  <FlexWidget key={col} style={{ width: colWidth, paddingLeft: 3 }}>
                    <TextWidget text={count ? `+${count}` : ' '} style={{ fontSize: 9, color: colors.inkSecondary }} />
                  </FlexWidget>
                ))}
              </FlexWidget>
            ) : null}
          </FlexWidget>
        </OverlapWidget>
      </FlexWidget>
    );
  };

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        flexDirection: 'column',
        backgroundColor: colors.surfaceRaised,
        borderRadius: rounded.lg,
        padding: PADDING,
      }}
    >
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        {headerButton('‹', 'PREV_MONTH')}
        <FlexWidget
          clickAction="THIS_MONTH"
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: HEADER_HEIGHT }}
        >
          <TextWidget text={monthLabel(month)} style={{ fontSize: 15, fontWeight: 'bold', color: colors.inkPrimary }} />
        </FlexWidget>
        {headerButton('›', 'NEXT_MONTH')}
        {headerButton('+', 'OPEN_URI', { uri: 'nexus://widget-new-event' })}
      </FlexWidget>

      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', height: WEEKDAYS_HEIGHT }}>
        {weekdayLabels().map((label) => (
          <FlexWidget key={label} style={{ width: colWidth, alignItems: 'center' }}>
            <TextWidget
              text={narrow ? label.slice(0, 1) : label}
              style={{ fontSize: 11, fontWeight: 'bold', color: colors.inkSecondary }}
            />
          </FlexWidget>
        ))}
      </FlexWidget>

      {weeks.map(week)}
    </FlexWidget>
  );
}
