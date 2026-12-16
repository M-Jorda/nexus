import { requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { CaptureWidget } from './CaptureWidget';
import { widgetVariants } from '../widget-colors';
import type { AppearancePref } from '../../lib/appearance-prefs';

// Story 10.7: this widget is display-only (its only interaction is the
// `OPEN_URI` click action on CaptureWidget, handled natively before this task
// even runs — see CaptureWidget.tsx's comment). There is no WIDGET_CLICK
// branch to handle here and no database access: every action that renders
// the widget (added/updated/resized) just re-renders the same static JSX.
//
// Story 10.8: renamed from `widgetTaskHandler` and no longer registered
// directly — `registerWidgetTaskHandler` accepts exactly one handler for the
// whole app, so a second widget (CalendarWidget) means a single shared
// dispatcher (`widgets/widget-task-handler.tsx`) that calls this function
// instead of each widget registering its own.
export async function renderCaptureWidget(props: WidgetTaskHandlerProps): Promise<void> {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(await widgetVariants((colors) => <CaptureWidget colors={colors} />));
      break;
    case 'WIDGET_DELETED':
      break;
    default:
      break;
  }
}

// Story 15.1: re-render after Réglages → Apparence changes, so the widget
// doesn't keep the old palette until Android's next scheduled update.
export async function refreshCaptureWidget(pref?: AppearancePref): Promise<void> {
  const widget = await widgetVariants((colors) => <CaptureWidget colors={colors} />, pref);
  await requestWidgetUpdate({ widgetName: 'CaptureWidget', renderWidget: () => widget });
}
