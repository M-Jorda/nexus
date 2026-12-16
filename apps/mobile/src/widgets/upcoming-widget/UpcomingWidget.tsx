import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { rounded, type ThemeColors } from '../../theme/tokens';
import type { WidgetItem } from '../calendar-widget/widget-data';
import { L } from '../../i18n';
import { formatDate } from '../../i18n/format';

const DOT_SIZE = 7;
const MAX_DOTS = 3;

function dayLabel(date: string, index: number): string {
  if (index === 0) return L().calendrier.widget.today;
  if (index === 1) return L().calendrier.widget.tomorrow;
  return formatDate(new Date(`${date}T12:00:00`), { weekday: 'short', day: 'numeric' });
}

// Mel, 2026-10-02 — the 7 coming days, one line each: the workouts as dots
// (full once done, a ring until then), then the other titles. A line opens
// the calendar on its day.
export function UpcomingWidget({
  days,
  colors,
}: {
  days: Array<{ date: string; items: WidgetItem[] }>;
  colors: ThemeColors;
}) {
  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        flexDirection: 'column',
        backgroundColor: colors.surfaceRaised,
        borderRadius: rounded.lg,
        paddingHorizontal: 12,
        paddingVertical: 8,
      }}
    >
      <TextWidget
        text={L().calendrier.widget.next7}
        style={{ fontSize: 13, fontWeight: 'bold', color: colors.inkSecondary }}
        clickAction="OPEN_URI"
        clickActionData={{ uri: 'nexus://calendar' }}
      />
      {days.map(({ date, items }, index) => {
        const workouts = items.filter((item) => item.workout);
        const others = items.filter((item) => !item.workout);
        return (
          <FlexWidget
            key={date}
            clickAction="OPEN_URI"
            clickActionData={{ uri: `nexus://calendar?date=${date}` }}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}
          >
            <TextWidget
              text={dayLabel(date, index)}
              maxLines={1}
              style={{
                fontSize: 12,
                width: 84,
                color: index === 0 ? colors.accentText : colors.inkSecondary,
                ...(index === 0 ? { fontWeight: 'bold' } : {}),
              }}
            />
            {workouts.length > 0 ? (
              <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', flexGap: 3, marginRight: 6 }}>
                {workouts.slice(0, MAX_DOTS).map((item, dot) => (
                  <FlexWidget
                    key={dot}
                    style={
                      item.done
                        ? {
                            width: DOT_SIZE,
                            height: DOT_SIZE,
                            borderRadius: DOT_SIZE / 2,
                            backgroundColor: colors.success,
                          }
                        : {
                            width: DOT_SIZE,
                            height: DOT_SIZE,
                            borderRadius: DOT_SIZE / 2,
                            borderWidth: 1,
                            borderColor: colors.success,
                          }
                    }
                  />
                ))}
              </FlexWidget>
            ) : null}
            <TextWidget
              text={
                items.length === 0
                  ? '—'
                  : [
                      ...workouts.map((item) => item.title),
                      ...others.map((item) => (item.time ? `${item.time} ${item.title}` : item.title)),
                    ].join(' · ')
              }
              maxLines={1}
              truncate="END"
              style={{ fontSize: 13, color: items.length === 0 ? colors.inkDisabled : colors.inkPrimary }}
            />
          </FlexWidget>
        );
      })}
    </FlexWidget>
  );
}
