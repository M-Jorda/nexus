import { requestWidgetUpdate, type WidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { DEFAULT_STEPS_GOAL } from '@nexus/types';
import { NutritionWidget } from './NutritionWidget';
import { nutritionWidgetData, type NutritionWidgetData } from './widget-data';
import { widgetVariants } from '../widget-colors';
import type { AppearancePref } from '../../lib/appearance-prefs';

const EMPTY: NutritionWidgetData = {
  eaten: 0,
  goal: null,
  exercise: 0,
  budget: null,
  level: 'ok',
  macros: null,
  burned: null,
  steps: null,
  stepsGoal: DEFAULT_STEPS_GOAL,
};

// Mel, 2026-09-30 — reads the phone's own data (it can run headless: Android's
// periodic update, or right after a reboot).
async function buildNutritionWidget(size: Pick<WidgetInfo, 'width' | 'height'>, pref?: AppearancePref) {
  let data = EMPTY;
  try {
    data = await nutritionWidgetData();
  } catch (err) {
    // A failed read must not throw out of the shared dispatcher.
    console.error('NutritionWidget: failed to read the day', err);
  }
  return widgetVariants(
    (colors) => <NutritionWidget data={data} colors={colors} width={size.width} height={size.height} />,
    pref,
  );
}

export async function renderNutritionWidget(props: WidgetTaskHandlerProps): Promise<void> {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(await buildNutritionWidget(props.widgetInfo));
      break;
    default:
      break;
  }
}

// After a meal, a watch reading, or leaving the app: the widget doesn't wait
// for Android's next update (30 min at best).
export async function refreshNutritionWidget(pref?: AppearancePref): Promise<void> {
  await requestWidgetUpdate({
    widgetName: 'NutritionWidget',
    renderWidget: (info) => buildNutritionWidget(info, pref),
  });
}
