import type { WidgetTaskHandler } from 'react-native-android-widget';
import { renderCaptureWidget } from './capture-widget/widget-task-handler';
import { renderCalendarWidget } from './calendar-widget/widget-task-handler';
import { renderNutritionWidget } from './nutrition-widget/widget-task-handler';
import { renderUpcomingWidget } from './upcoming-widget/widget-task-handler';
import { recordWidgetTiming } from './widget-timings';

// Story 10.8: `registerWidgetTaskHandler` accepts exactly one handler for the
// whole app — this is the single registered entry point (see app/_layout.tsx),
// dispatching to each widget's own render logic by `widgetInfo.widgetName`
// (the value configured per-widget in app.json's react-native-android-widget
// plugin entry).
// Mel, 2026-09-30 ("le widget calendrier est vraiment lent"): each action's
// time, with the JS runtime's age, kept on the phone (widget-timings.ts) —
// release builds don't write console.log to logcat.
export const widgetTaskHandler: WidgetTaskHandler = async (props) => {
  const start = performance.now();
  try {
    return await dispatch(props);
  } finally {
    void recordWidgetTiming({
      at: Date.now(),
      action: `${props.widgetInfo.widgetName} ${props.widgetAction}${props.clickAction ? ` ${props.clickAction}` : ''}`,
      ms: Math.round(performance.now() - start),
      jsUpMs: Math.round(start),
    });
  }
};

const dispatch: WidgetTaskHandler = async (props) => {
  switch (props.widgetInfo.widgetName) {
    case 'CaptureWidget':
      return renderCaptureWidget(props);
    case 'CalendarWidget':
      return renderCalendarWidget(props);
    case 'NutritionWidget':
      return renderNutritionWidget(props);
    case 'UpcomingWidget':
      return renderUpcomingWidget(props);
    default:
      // Review fix: silently doing nothing here for an unrecognised
      // widgetName (a typo, or a new widget added to app.json without being
      // wired into this dispatcher) left no diagnostic trail at all.
      console.warn(`widget-task-handler: no renderer registered for widgetName "${props.widgetInfo.widgetName}"`);
      return undefined;
  }
};
