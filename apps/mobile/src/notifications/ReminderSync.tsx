import { useEffect } from 'react';
import { AppState } from 'react-native';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  addDays,
  type Event,
  type LearningToday,
  type Person,
  type Practice,
  type RevisionEvent,
  type Task,
} from '@nexus/types';
import * as memoireApi from '../api/memoire.api';
import * as memoireRepo from '../offline/memoire-repo';
import * as eventsRepo from '../offline/events-repo';
import * as voiesRepo from '../offline/voies-repo';
import { hydrateLocal } from '../offline/local-sync';
import * as peopleRepo from '../offline/people-repo';
import { learningApi } from '../api/learning.api';
import { useLearningToday } from '../hooks/useLearning';
import { useCalendarRange } from '../hooks/useEvents';
import { todayDateKey } from '../lib/format';
import { useCoach, useRevisionUpcoming, useTasks } from '../hooks/useMemoire';
import { usePractice } from '../hooks/useVoies';
import { markAlertsSeen, registerCoachTask } from './coach-background';
import { usePeopleList } from '../hooks/usePeople';
import { useReminderPrefsStore } from '../store/reminder-prefs.store';
import { computeReminders } from './reminder-schedule';
import { flashReminders } from '../lib/flash-question';
import { cacheWidgetTasks } from '../widgets/calendar-widget/widget-data';
import { refreshCalendarWidget } from '../widgets/calendar-widget/widget-task-handler';
import { reminderUrl, scheduleReminders } from './reminders';
import { dismissRestEnd, REST_KIND } from './rest-notification';
import { isOn } from '../features';

// Shown even while NEXUS is open (a reminder due now is still worth seeing).
// The rest's end isn't shown while NEXUS is open: it beeps already.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const show = !(notification.request.content.data?.kind === REST_KIND && AppState.currentState === 'active');
    return {
      shouldShowBanner: show,
      shouldShowList: show,
      shouldPlaySound: show,
      shouldSetBadge: false,
    };
  },
});

// Story 17.5 — mounted while logged in. Reschedules the phone's reminders
// whenever the open tasks, the people or the switches change (every Mémoire
// mutation invalidates those queries), refreshes them when NEXUS comes back
// to the foreground, and opens the right screen when a reminder is tapped.
const TASKS_POLL_MS = 60_000;
// The calendar's rules for deadline reminders and absences (Mel, 2026-09-27).
const CALENDAR_DAYS = 60;

// Mel, 2026-09-25: "rappelle-moi dans 5 min" dictated from the tile — the
// dictation screen closes NEXUS right after, before the AI has even filed the
// task, so nothing would schedule the reminder until the next launch. The
// dictation screen awaits this once the note is sorted.
export async function syncRemindersNow(queryClient: QueryClient): Promise<void> {
  // Story 26.3: tasks are the phone's — the one the AI just filed on the PC
  // comes down first (skipped without the PC).
  await hydrateLocal().catch(() => undefined);
  const tasks = await queryClient.fetchQuery({
    queryKey: ['memoire', 'tasks', 'open'],
    queryFn: () => memoireRepo.listTasks('open'),
    staleTime: 0,
  });
  // Story 26.6: the people are the phone's (their birthdays).
  const people: Person[] = await peopleRepo.listPeople();
  let revisions: RevisionEvent[] = queryClient.getQueryData<RevisionEvent[]>(['memoire', 'revision', 'upcoming']) ?? [];
  try {
    revisions = await memoireApi.revision.upcoming();
  } catch {
    // Keep the cached list.
  }
  // Story 27.2: the Terre of the day, computed on the phone.
  let practice = queryClient.getQueryData<Practice>(['memoire', 'practice']) ?? null;
  try {
    practice = await voiesRepo.localPractice();
    queryClient.setQueryData(['memoire', 'practice'], practice);
  } catch {
    // Keep the cached one.
  }
  const from = todayDateKey();
  const to = addDays(from, CALENDAR_DAYS);
  // Story 26.6: the calendar's rules are the phone's (offline events too).
  const calendarEvents: Event[] = await eventsRepo.listRulesUntil(to);
  let learning = queryClient.getQueryData<LearningToday>(['learning', 'today']) ?? null;
  try {
    learning = await learningApi.today();
  } catch {
    // Keep the cached one.
  }
  const flash = await flashReminders().catch(() => []);
  // Mel, 2026-11-14: the morning plan rings unless made (Mémoire's).
  const planMade = isOn('memoire') ? await memoireRepo.hasPlanFor(todayDateKey()).catch(() => undefined) : undefined;
  const prefs = useReminderPrefsStore.getState();
  if (!prefs.hydrated) await prefs.hydrate();
  await scheduleReminders(
    computeReminders(
      tasks as Task[],
      people,
      useReminderPrefsStore.getState().prefs,
      new Date(),
      revisions,
      { ...(practice ?? { examenDone: false, socles: [] }), planMade },
      calendarEvents,
      learning,
      flash,
    ),
  );
  await cacheWidgetTasks(tasks).catch(() => undefined);
}

export function ReminderSync() {
  const queryClient = useQueryClient();
  // A task the AI files from a typed note appears on the PC a few seconds
  // later: re-read the open tasks every minute while NEXUS is in front.
  const { data: tasks } = useTasks('open', {
    refetchInterval: () => (AppState.currentState === 'active' ? TASKS_POLL_MS : false),
  });
  const { data: people } = usePeopleList();
  const { data: revisions } = useRevisionUpcoming();
  const { data: practice } = usePractice();
  const prefs = useReminderPrefsStore((state) => state.prefs);
  const hydrated = useReminderPrefsStore((state) => state.hydrated);
  const hydrate = useReminderPrefsStore((state) => state.hydrate);
  const lastResponse = Notifications.useLastNotificationResponse();

  useEffect(() => {
    void hydrate();
    // Epic 20: the background check for coach alerts.
    void registerCoachTask().catch(() => undefined);
  }, [hydrate]);

  // Alerts shown in the app (Coach card) are seen — never notified later.
  const calendarFrom = todayDateKey();
  const { data: calendar } = useCalendarRange(calendarFrom, addDays(calendarFrom, CALENDAR_DAYS));
  const { data: learning } = useLearningToday();
  // Mel, 2026-10-05 — the flash questions (13:00), chosen on the phone.
  const { data: flash } = useQuery({
    queryKey: ['learning', 'flash-reminders', calendarFrom],
    queryFn: () => flashReminders(),
  });
  const { data: coach } = useCoach();
  // Mel, 2026-11-14: today's plan made (read again with Mémoire's queries).
  const { data: planMade } = useQuery({
    queryKey: ['memoire', 'plan-made', calendarFrom],
    queryFn: () => memoireRepo.hasPlanFor(calendarFrom),
    enabled: isOn('memoire'),
  });
  useEffect(() => {
    if (coach) void markAlertsSeen(coach.alerts).catch(() => undefined);
  }, [coach]);

  useEffect(() => {
    // Without the PC's task list (offline at launch), keep what is already
    // scheduled rather than wiping it.
    // Nor before the people are read: a list without them has no birthdays.
    if (!hydrated || tasks === undefined || people === undefined) return;
    void scheduleReminders(
      computeReminders(
        tasks,
        people,
        prefs,
        new Date(),
        revisions ?? [],
        { ...(practice ?? { examenDone: false, socles: [] }), planMade },
        calendar?.events ?? [],
        learning ?? null,
        flash ?? [],
      ),
    ).catch(() => undefined);
  }, [tasks, people, revisions, practice, prefs, hydrated, calendar, learning, flash, planMade]);

  // The calendar widget runs headless and can't reach the PC: give it the
  // dated tasks it marks on its month grid (Mel, 2026-09-25).
  useEffect(() => {
    if (tasks === undefined) return;
    void cacheWidgetTasks(tasks)
      .then(() => refreshCalendarWidget())
      .catch(() => undefined);
  }, [tasks]);

  useEffect(() => {
    void dismissRestEnd();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void dismissRestEnd();
        void queryClient.invalidateQueries({ queryKey: ['memoire', 'tasks', 'open'] });
        void queryClient.invalidateQueries({ queryKey: ['people', 'list'] });
        void queryClient.invalidateQueries({ queryKey: ['memoire', 'revision', 'upcoming'] });
        void queryClient.invalidateQueries({ queryKey: ['memoire', 'practice'] });
      }
    });
    return () => subscription.remove();
  }, [queryClient]);

  // Covers both a tap while running and a cold start from a notification.
  useEffect(() => {
    const url = reminderUrl(lastResponse);
    if (url) {
      router.push(url as never);
      Notifications.clearLastNotificationResponse();
    }
  }, [lastResponse]);

  return null;
}
