import { requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { todayDateKey } from '../../lib/format';
import { upcomingDays, type WidgetItem } from '../calendar-widget/widget-data';
import { widgetVariants } from '../widget-colors';
import type { AppearancePref } from '../../lib/appearance-prefs';
import { UpcomingWidget } from './UpcomingWidget';

// Mel, 2026-10-02 — reads the phone's own data (it can run headless).
async function buildUpcomingWidget(pref?: AppearancePref) {
  const today = todayDateKey();
  let days: Array<{ date: string; items: WidgetItem[] }> = [];
  try {
    days = await upcomingDays(today);
  } catch (err) {
    // A failed read must not throw out of the shared dispatcher.
    console.error('UpcomingWidget: failed to read the week', err);
  }
  return widgetVariants((colors) => <UpcomingWidget days={days} colors={colors} />, pref);
}

export async function renderUpcomingWidget(props: WidgetTaskHandlerProps): Promise<void> {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(await buildUpcomingWidget());
      break;
    default:
      break;
  }
}

export async function refreshUpcomingWidget(pref?: AppearancePref): Promise<void> {
  await requestWidgetUpdate({ widgetName: 'UpcomingWidget', renderWidget: () => buildUpcomingWidget(pref) });
}
