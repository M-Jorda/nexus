import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { compareOccurrences, occursOn, type Event, type Task } from '@nexus/types';
import { useSaveTask, useTasks } from '../../src/hooks/useMemoire';
import { TaskSheet } from '../../src/components/memoire/TaskSheet';
import { AiBadge } from '../../src/components/memoire/MemoireBits';
import { useCalendarRange, useToggleCompletion } from '../../src/hooks/useEvents';
import { CalendarMonthGrid } from '../../src/components/calendar/CalendarMonthGrid';
import { CategoriesSheet } from '../../src/components/calendar/CategoriesSheet';
import { EventFormModal } from '../../src/components/calendar/EventFormModal';
import { buildOccurrences, isCheckable, occurrenceTime, taskOccurrence } from '../../src/lib/calendar-view';
import { Flag } from '../../src/components/calendar/Flag';
import { EntryRow } from '../../src/components/ui/EntryRow';
import { SkeletonRow } from '../../src/components/ui/SkeletonRow';
import { addMonths, buildMonthMatrix, dateKey, dayLabel, monthLabel, startOfMonth } from '../../src/lib/calendar';
import { todayDateKey } from '../../src/lib/format';
import { monthSigns, zodiacSign } from '../../src/lib/zodiac';
import { ZodiacGlyph } from '../../src/components/calendar/ZodiacGlyph';
import { useTheme } from '../../src/theme/useTheme';
import { Icon } from '../../src/components/ui/Icon';
import { L } from '../../src/i18n';

export default function CalendarScreen() {
  const theme = useTheme();
  const [monthDate, setMonthDate] = useState(() => startOfMonth(new Date()));
  const [selectedDateKey, setSelectedDateKey] = useState(() => todayDateKey());
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const toggleCompletion = useToggleCompletion();

  // nexus://calendar?date=YYYY-MM-DD — a day tapped on the home-screen
  // widget opens here on that day (Mel, 2026-09-25).
  const { date } = useLocalSearchParams<{ date?: string }>();
  useEffect(() => {
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const [year, month] = date.split('-').map(Number) as [number, number];
      setMonthDate(new Date(year, month - 1, 1));
      setSelectedDateKey(date);
    }
  }, [date]);

  // Dated open tasks from Mémoire (online-first) sit beside the events.
  const { data: openTasks } = useTasks('open');
  const saveTask = useSaveTask();
  const tasksByDate = useMemo(() => {
    const map: Record<string, Task[]> = {};
    for (const task of openTasks ?? []) {
      if (task.dueDate) (map[task.dueDate] ??= []).push(task);
    }
    return map;
  }, [openTasks]);

  // Covers the full *rendered* grid (buildMonthMatrix pads with leading/
  // trailing days from adjacent months to fill 6 complete weeks), not just
  // the current month — otherwise events on those padding-day cells would
  // never be fetched and their chips would silently never appear.
  const gridCells = useMemo(() => buildMonthMatrix(monthDate), [monthDate]);
  const from = gridCells[0]!.dateKey;
  const to = gridCells[gridCells.length - 1]!.dateKey;
  const { data: calendar, isLoading, isError, refetch, isRefetching } = useCalendarRange(from, to);

  // Mel, 2026-09-27: every occurrence of the range (recurrences, multi-day,
  // birthdays, FR/ES holidays, the Feu deadline), in the day order.
  const occurrences = useMemo(() => (calendar ? buildOccurrences(calendar, from, to) : []), [calendar, from, to]);
  const gridOccurrences = useMemo(
    () =>
      [
        ...occurrences,
        ...(openTasks ?? []).flatMap((task) =>
          task.dueDate
            ? [taskOccurrence({ id: task.id, title: task.title, dueDate: task.dueDate, dueTime: task.dueTime })]
            : [],
        ),
      ].sort(compareOccurrences),
    [occurrences, openTasks],
  );
  const categoryName = useMemo(
    () => new Map((calendar?.categories ?? []).map((category) => [category.id, category.name])),
    [calendar],
  );

  const selectedEvents = occurrences.filter((occurrence) => occursOn(occurrence, selectedDateKey));
  const selectedTasks = tasksByDate[selectedDateKey] ?? [];
  const selectedSign = zodiacSign(selectedDateKey);

  function onSelectMonth(delta: number): void {
    setMonthDate((current) => {
      const next = addMonths(current, delta);
      // Without this, the day list below the grid keeps showing whatever day
      // was selected in the *previous* month — its events are gone from the
      // now-empty lookup, and the label above it silently points at a date
      // the visible grid isn't even displaying anymore.
      setSelectedDateKey(dateKey(next));
      return next;
    });
  }

  // Review fix: a single tap used to do nothing at all — editing only
  // happened through a long-press Alert menu. EventFormModal now shows both
  // the editable fields and a Delete button on its own (see its review
  // addition), so a plain tap reaching it is enough, matching every other
  // entry type's unified interaction model.
  function onPressEvent(event: Event): void {
    setEditingEvent(event);
    setIsFormOpen(true);
  }

  function onCloseForm(): void {
    setIsFormOpen(false);
    setEditingEvent(null);
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: theme.colors.inkPrimary }]}>{L().calendrier.screen.title}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().calendrier.screen.domainsLabel}
          style={[styles.domainsButton, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
          onPress={() => setCategoriesOpen(true)}
        >
          <Text style={[styles.domainsButtonText, { color: theme.colors.inkPrimary }]}>
            {L().calendrier.screen.domains}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={[styles.newButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
          onPress={() => {
            setEditingEvent(null);
            setIsFormOpen(true);
          }}
        >
          <Text style={[styles.newButtonText, { color: theme.colors.accentForeground }]}>
            {L().calendrier.screen.newEvent}
          </Text>
        </Pressable>
      </View>

      <View style={styles.monthNav}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().calendrier.screen.previousMonth}
          style={styles.navArrow}
          onPress={() => onSelectMonth(-1)}
        >
          <Icon name="chevronLeft" size={22} color={theme.colors.accentText} />
        </Pressable>
        {/* Mel, 2026-10-23 — « < Scorpion novembre Sagittaire > ». */}
        <Text
          numberOfLines={1}
          style={[styles.monthSign, styles.monthSignBefore, { color: theme.colors.inkSecondary }]}
        >
          {monthSigns(monthDate.getMonth() + 1)[0].name}
        </Text>
        <Text style={[styles.monthLabel, { color: theme.colors.inkPrimary }]}>{monthLabel(monthDate)}</Text>
        <Text numberOfLines={1} style={[styles.monthSign, { color: theme.colors.inkSecondary }]}>
          {monthSigns(monthDate.getMonth() + 1)[1].name}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().calendrier.screen.nextMonth}
          style={styles.navArrow}
          onPress={() => onSelectMonth(1)}
        >
          <Icon name="chevronRight" size={22} color={theme.colors.accentText} />
        </Pressable>
      </View>

      {isLoading ? (
        <View style={styles.loadingBlock}>
          {[1, 2, 3].map((n) => (
            <SkeletonRow key={n} />
          ))}
        </View>
      ) : (
        <CalendarMonthGrid
          monthDate={monthDate}
          selectedDateKey={selectedDateKey}
          occurrences={gridOccurrences}
          onSelectDay={setSelectedDateKey}
        />
      )}

      {isError ? (
        <View
          style={[
            styles.errorBanner,
            {
              backgroundColor: theme.colors.warningSurface,
              borderColor: theme.colors.warningBorder,
              borderRadius: theme.rounded.md,
            },
          ]}
        >
          <Text style={[styles.errorBannerText, { color: theme.colors.warningText }]}>
            {L().calendrier.screen.loadFailed}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => refetch()}>
            <Text style={[styles.retryLink, { color: theme.colors.accentText }]}>
              {isRefetching ? L().common.loading : L().common.retry}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.dayList}>
        <View style={styles.dayListHeader}>
          <Text style={[styles.dayListTitle, { color: theme.colors.inkPrimary }]}>{dayLabel(selectedDateKey)}</Text>
          <View style={styles.daySign}>
            <ZodiacGlyph sign={selectedSign} size={14} color={theme.colors.inkSecondary} />
            <Text style={[styles.zodiac, { color: theme.colors.inkSecondary }]}>{selectedSign.name}</Text>
          </View>
        </View>
        {selectedEvents.length === 0 && selectedTasks.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.colors.inkDisabled }]}>{L().calendrier.screen.nothing}</Text>
        ) : (
          selectedEvents.map((occurrence) => {
            const { rule } = occurrence;
            const event = rule.event;
            const domain = event?.categoryId ? categoryName.get(event.categoryId) : null;
            const checkable = event !== null && isCheckable(occurrence);
            return (
              <EntryRow
                key={occurrence.key}
                onPress={event ? () => onPressEvent(event) : undefined}
                aside={
                  checkable ? (
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: occurrence.done, disabled: occurrence.doneSource === 'auto' }}
                      accessibilityLabel={
                        occurrence.doneSource === 'auto'
                          ? L().calendrier.screen.autoDone(rule.title)
                          : L().calendrier.screen.done(rule.title)
                      }
                      disabled={occurrence.doneSource === 'auto'}
                      style={styles.taskCheck}
                      onPress={() =>
                        toggleCompletion.mutate({ eventId: event.id, date: occurrence.start, done: !occurrence.done })
                      }
                    >
                      <Icon
                        name={occurrence.done ? 'checkSquare' : 'square'}
                        size={22}
                        color={occurrence.done ? theme.colors.accent : theme.colors.inkSecondary}
                      />
                    </Pressable>
                  ) : undefined
                }
              >
                <View style={styles.eventRow}>
                  <View style={[styles.eventColor, { backgroundColor: rule.color ?? theme.colors.accent }]} />
                  <View style={styles.eventText}>
                    <View style={styles.eventTitleRow}>
                      {rule.flag ? <Flag country={rule.flag} height={11} /> : null}
                      <Text
                        style={[
                          styles.eventTitle,
                          styles.eventTitleText,
                          { color: theme.colors.inkPrimary },
                          occurrence.done && styles.eventTitleDone,
                        ]}
                        numberOfLines={1}
                      >
                        {rule.priority >= 2 ? '‼ ' : rule.priority === 1 ? '! ' : ''}
                        {rule.title}
                      </Text>
                    </View>
                    <Text style={[styles.eventMeta, { color: theme.colors.inkSecondary }]}>
                      {[
                        occurrenceTime(occurrence),
                        domain,
                        rule.event?.place,
                        rule.recurrence ? L().calendrier.screen.repeated : null,
                        occurrence.doneSource === 'auto' ? 'auto' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                </View>
              </EntryRow>
            );
          })
        )}

        {selectedTasks.length > 0 ? (
          <Text style={[styles.tasksTitle, { color: theme.colors.inkSecondary }]}>{L().calendrier.screen.tasks}</Text>
        ) : null}
        {selectedTasks.map((task) => (
          <EntryRow
            key={task.id}
            onPress={() => setEditingTask(task)}
            aside={
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: false }}
                accessibilityLabel={L().calendrier.screen.markDone(task.title)}
                style={styles.taskCheck}
                onPress={() =>
                  saveTask.mutate({
                    id: task.id,
                    input: { title: task.title, dueDate: task.dueDate, dueTime: task.dueTime, done: true },
                  })
                }
              >
                <Icon name="square" size={22} color={theme.colors.inkSecondary} />
              </Pressable>
            }
          >
            <Text style={[styles.eventTitle, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
              {task.title}
            </Text>
            <View style={styles.taskMeta}>
              <Text style={[styles.eventMeta, { color: theme.colors.inkSecondary }]}>
                {task.dueTime ?? L().calendrier.screen.duringDay}
              </Text>
              {task.origin === 'ai' ? <AiBadge /> : null}
            </View>
          </EntryRow>
        ))}
      </View>

      <EventFormModal
        open={isFormOpen}
        defaultDate={selectedDateKey}
        event={editingEvent}
        categories={calendar?.categories ?? []}
        onClose={onCloseForm}
      />
      <TaskSheet task={editingTask} onClose={() => setEditingTask(null)} />
      <CategoriesSheet
        open={categoriesOpen}
        categories={calendar?.categories ?? []}
        onClose={() => setCategoriesOpen(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  tasksTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.32,
    marginTop: 12,
    marginBottom: 4,
  },
  taskCheck: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  content: {
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  newButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  newButtonText: {
    fontWeight: '500',
    fontSize: 13,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingBottom: 12,
  },
  navArrow: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  monthSign: {
    flex: 1,
    fontSize: 14,
  },
  monthSignBefore: {
    textAlign: 'right',
  },
  daySign: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  loadingBlock: {
    paddingHorizontal: 16,
  },
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderWidth: 1,
    gap: 4,
  },
  errorBannerText: {
    fontSize: 13,
  },
  retryLink: {
    fontSize: 13,
    fontWeight: '500',
  },
  dayList: {
    marginTop: 20,
    paddingHorizontal: 16,
  },
  dayListHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  dayListTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  zodiac: {
    fontSize: 13,
  },
  emptyText: {
    fontSize: 13,
    paddingVertical: 8,
  },
  eventTitle: {
    fontSize: 15,
  },
  eventTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eventTitleText: {
    flexShrink: 1,
  },
  eventTitleDone: {
    textDecorationLine: 'line-through',
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  eventColor: {
    width: 4,
    alignSelf: 'stretch',
    borderRadius: 2,
  },
  eventText: {
    flex: 1,
  },
  domainsButton: {
    marginLeft: 'auto',
    marginRight: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  domainsButtonText: {
    fontWeight: '500',
    fontSize: 13,
  },
  eventMeta: {
    fontSize: 12,
    marginTop: 2,
  },
});
