import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { occursOn } from '@nexus/types';
import { useCalendarRange } from '../../hooks/useEvents';
import { buildOccurrences } from '../../lib/calendar-view';
import { useWeekSwipe } from '../../hooks/useWeekSwipe';
import { useAccueilCard } from './AccueilCardContext';
import { dayOfMonth, weekdayLetters, weekDays } from '../../lib/display';
import { todayDateKey } from '../../lib/format';
import { addDaysKey, weekLabel } from '../../lib/week';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { dayKeyDate, formatDate } from '../../i18n/format';

// One occurrence on one of the days it covers (Mel, 2026-09-27: recurrences,
// multi-day events, birthdays and holidays show here too).
interface DayItem {
  date: string;
  title: string;
  allDay: boolean;
  startTime: string | null;
}

function timeLabel(event: DayItem): string {
  // "9:00", not "09:00" (DESIGN.md: "ven. Dentiste 9:00").
  return event.allDay || !event.startTime
    ? L().accueil.calendar.allDay
    : event.startTime.slice(0, 5).replace(/^0(\d)/, '$1');
}

function byTime(a: DayItem, b: DayItem): number {
  if (a.date !== b.date) return a.date.localeCompare(b.date);
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  return (a.startTime ?? '').localeCompare(b.startTime ?? '');
}

// DESIGN.md v2 → Calendar card: the week strip (today in accent, a dot under
// days with events), today's next event, then the week's highlights. Local
// first (works offline); the whole card opens the calendar (DL-V2-15).
// Mel, 2026-09-27: swiping left/right shows the next/previous week, with a
// button back to this one.
export function CalendarCard() {
  const theme = useTheme();
  const router = useRouter();
  const today = todayDateKey();
  const { onLongPress } = useAccueilCard();
  const [weekOffset, setWeekOffset] = useState(0);
  const isCurrentWeek = weekOffset === 0;
  const days = weekDays(addDaysKey(today, weekOffset * 7));
  const swipeHandlers = useWeekSwipe(
    () => setWeekOffset((offset) => offset + 1),
    () => setWeekOffset((offset) => offset - 1),
  );
  const { data: calendar, isLoading } = useCalendarRange(days[0]!, days[6]!);
  const occurrences = calendar ? buildOccurrences(calendar, days[0]!, days[6]!) : [];
  const events: DayItem[] = occurrences.flatMap((occurrence) =>
    days
      .filter((day) => occursOn(occurrence, day))
      .map((day) => ({
        date: day,
        title: occurrence.rule.title,
        allDay: occurrence.rule.allDay,
        startTime: occurrence.rule.startTime,
      })),
  );
  const sorted = [...events].sort(byTime);
  const withEvents = new Set(sorted.map((event) => event.date));
  const todayEvents = sorted.filter((event) => event.date === today);
  const now = new Date();
  const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const nextToday = todayEvents.find((event) => event.allDay || !event.startTime || event.startTime >= nowTime) ?? null;
  const dayOver = todayEvents.length > 0 && nextToday === null;
  // Another week: its first events, not "after today".
  const later = (isCurrentWeek ? sorted.filter((event) => event.date > today) : sorted).slice(0, 2);

  const highlight = later
    .map((event) => `${formatDate(dayKeyDate(event.date), { weekday: 'short' })} ${event.title} ${timeLabel(event)}`)
    .join(' · ');
  const summary = [
    highlight,
    isCurrentWeek && occurrences.length > 0 ? L().accueil.calendar.thisWeekCount(occurrences.length) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const spoken = !isCurrentWeek
    ? L().accueil.calendar.weekOf(weekLabel(days[0]!), summary)
    : nextToday
      ? L().accueil.calendar.todayNext(timeLabel(nextToday), nextToday.title, summary)
      : L().accueil.calendar.todayNone(dayOver, summary);

  return (
    <Pressable
      {...swipeHandlers}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityActions={[
        { name: 'nextWeek', label: L().accueil.calendar.nextWeek },
        { name: 'previousWeek', label: L().accueil.calendar.previousWeek },
        ...(isCurrentWeek ? [] : [{ name: 'thisWeek', label: L().accueil.calendar.backToThisWeek }]),
      ]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'nextWeek') setWeekOffset((offset) => offset + 1);
        else if (nativeEvent.actionName === 'previousWeek') setWeekOffset((offset) => offset - 1);
        else if (nativeEvent.actionName === 'thisWeek') setWeekOffset(0);
      }}
      onPress={() => router.push('/calendar')}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
        pressed && styles.pressed,
      ]}
    >
      {!isCurrentWeek ? (
        <View style={styles.weekHeader}>
          <Text style={[styles.weekTitle, { color: theme.colors.inkPrimary }]} importantForAccessibility="no">
            {weekLabel(days[0]!)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().accueil.calendar.backToThisWeek}
            hitSlop={8}
            style={[styles.thisWeek, { borderColor: theme.colors.accent }]}
            onPress={() => setWeekOffset(0)}
          >
            <Text style={[styles.thisWeekText, { color: theme.colors.accentText }]}>
              {L().accueil.calendar.thisWeek}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.strip} importantForAccessibility="no-hide-descendants">
        {days.map((key, index) => {
          const isToday = key === today;
          return (
            <View key={key} style={[styles.day, isToday && { backgroundColor: theme.colors.accent }]}>
              <Text
                style={[
                  styles.dayLetter,
                  { color: isToday ? theme.colors.accentForeground : theme.colors.inkSecondary },
                ]}
              >
                {weekdayLetters()[index]}
              </Text>
              <Text
                style={[styles.dayNumber, { color: isToday ? theme.colors.accentForeground : theme.colors.inkPrimary }]}
              >
                {dayOfMonth(key)}
              </Text>
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor: withEvents.has(key)
                      ? isToday
                        ? theme.colors.accentForeground
                        : theme.colors.accent
                      : 'transparent',
                  },
                ]}
              />
            </View>
          );
        })}
      </View>
      <View importantForAccessibility="no-hide-descendants">
        {!isCurrentWeek ? (
          <Text style={[styles.today, { color: theme.colors.inkSecondary }]}>
            {isLoading
              ? '…'
              : occurrences.length === 0
                ? L().accueil.calendar.noneThisWeek
                : L().accueil.calendar.events(occurrences.length)}
          </Text>
        ) : nextToday ? (
          <Text style={[styles.today, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
            <Text style={{ color: theme.colors.accentText }}>● </Text>
            <Text style={styles.bold}>{timeLabel(nextToday)} </Text>
            {nextToday.title}
          </Text>
        ) : (
          <Text style={[styles.today, { color: theme.colors.inkSecondary }]}>
            {isLoading ? '…' : dayOver ? L().accueil.calendar.nothingLeft : L().accueil.calendar.noneToday}
          </Text>
        )}
        {summary ? (
          <Text style={[styles.week, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
            {summary}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    gap: 10,
  },
  pressed: {
    opacity: 0.8,
  },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  weekTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  thisWeek: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  thisWeekText: {
    fontSize: 13,
    fontWeight: '600',
  },
  strip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  day: {
    flex: 1,
    marginHorizontal: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 12,
    gap: 2,
  },
  dayLetter: {
    fontSize: 11,
  },
  dayNumber: {
    fontSize: 15,
    fontWeight: '700',
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  today: {
    fontSize: 14,
  },
  bold: {
    fontWeight: '700',
  },
  week: {
    fontSize: 12,
    marginTop: 2,
  },
});
