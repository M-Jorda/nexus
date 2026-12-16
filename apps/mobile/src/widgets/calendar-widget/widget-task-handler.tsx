import { requestWidgetUpdate, type WidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { todayDateKey } from '../../lib/format';
import { addMonths, buildMonthMatrix } from '../../lib/calendar';
import { CalendarWidget } from './CalendarWidget';
import { refreshUpcomingWidget } from '../upcoming-widget/widget-task-handler';
import { calendarOccurrences, getWidgetMonth, setWidgetMonth, type WidgetCalendar } from './widget-data';
import { widgetVariants } from '../widget-colors';
import type { AppearancePref } from '../../lib/appearance-prefs';

// Story 10.8, month view since 2026-09-25: always reads local data (see
// widget-data.ts) — this can run fully headless (Android's periodic
// WIDGET_UPDATE, or WIDGET_ADDED right after a reboot). Laid out for the
// widget's actual size (Mel, 2026-09-29: titles when big).
async function buildCalendarWidget(size: Pick<WidgetInfo, 'width' | 'height'>, pref?: AppearancePref) {
  const month = await getWidgetMonth();
  const today = todayDateKey();
  const cells = buildMonthMatrix(month);
  let calendar: WidgetCalendar = { occurrences: [], domains: new Map() };
  try {
    calendar = await calendarOccurrences(cells[0]!.dateKey, cells[cells.length - 1]!.dateKey);
  } catch (err) {
    // A local read failure must not throw out of the shared dispatcher (it
    // would abort the other widget's render batched in the same task).
    console.error('CalendarWidget: failed to read the month', err);
  }

  return widgetVariants(
    (colors) => (
      <CalendarWidget
        month={month}
        today={today}
        occurrences={calendar.occurrences}
        colors={colors}
        width={size.width}
        height={size.height}
      />
    ),
    pref,
  );
}

export async function renderCalendarWidget(props: WidgetTaskHandlerProps): Promise<void> {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
      // A new widget starts on the current month.
      await setWidgetMonth(null).catch(() => undefined);
      props.renderWidget(await buildCalendarWidget(props.widgetInfo));
      break;
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(await buildCalendarWidget(props.widgetInfo));
      break;
    case 'WIDGET_CLICK': {
      const month = await getWidgetMonth();
      if (props.clickAction === 'PREV_MONTH' || props.clickAction === 'NEXT_MONTH') {
        await setWidgetMonth(addMonths(month, props.clickAction === 'PREV_MONTH' ? -1 : 1));
      }
      if (props.clickAction === 'THIS_MONTH') await setWidgetMonth(null);
      props.renderWidget(await buildCalendarWidget(props.widgetInfo));
      break;
    }
    default:
      break;
  }
}

// Android clamps `updatePeriodMillis` to 30 minutes: the app refreshes the
// widget itself after an event or task change (useEvents.ts mutations,
// ReminderSync) and after an Apparence change. Each placed widget is laid
// out for its own size.
export async function refreshCalendarWidget(pref?: AppearancePref): Promise<void> {
  // The 7 coming days read the same data (Mel, 2026-10-02).
  void refreshUpcomingWidget(pref).catch(() => undefined);
  await requestWidgetUpdate({
    widgetName: 'CalendarWidget',
    renderWidget: (info) => buildCalendarWidget(info, pref),
  });
}
