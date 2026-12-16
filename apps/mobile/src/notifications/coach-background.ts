import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import { addDays, type CoachAlert } from '@nexus/types';
import { localTrends } from '../offline/coach-repo';
import { raiseHere, sendPhoneAlerts } from '../ai/coach-alerts-here';
import { lastBackupAt } from '../offline/sync-executor';
import { coach as coachApi } from '../api/memoire.api';
import { database } from '../offline/database';
import { useUiStore } from '../store/ui.store';
import { useReminderPrefsStore } from '../store/reminder-prefs.store';
import { CHANNEL_ID, KIND, ensureChannel } from './reminders';
import { L } from '../i18n';
import { buildToNotify, markNotified } from '../lib/app-update';
import { useLocaleStore } from '../store/locale.store';

// Epic 20 (FR-45, FR-46): NEXUS has no push service (nothing leaves the home
// network for it), so the phone asks the PC in the background — about every
// 30 min when Android allows — and posts at most one coach alert a day.
// Defined at module scope and imported by index.js, before the router, so
// the task exists when Android wakes the app headless.

const COACH_TASK = 'nexus-coach-check';
const SEEN_KEY = 'coach.seenAlerts';
const LAST_DAY_KEY = 'coach.lastAlertDay';
const INTERVAL_MINUTES = 30;
// Story 27.3: the kinds notified lately ({ kind: day }), from the PC or the
// phone — a kind isn't notified again within COOLDOWN_DAYS (as the PC's rule).
const KINDS_KEY = 'coach.notifiedKinds';
const COOLDOWN_DAYS = 7;
// The PC checks the trends at 12:00; the phone stands in after that.
const LOCAL_CHECK_HOUR = 12;

function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function seenIds(): Promise<Set<string>> {
  try {
    const raw = await database.localStorage.get<string>(SEEN_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

// Alerts Mel has seen (on screen or notified) are never notified again.
export async function markAlertsSeen(alerts: CoachAlert[]): Promise<void> {
  const seen = await seenIds();
  for (const alert of alerts) seen.add(alert.id);
  // Keep the list short: the API only returns the last 14 days anyway.
  await database.localStorage.set(SEEN_KEY, JSON.stringify([...seen].slice(-100)));
}

async function notifiedKinds(): Promise<Record<string, string>> {
  try {
    const raw = await database.localStorage.get<string>(KINDS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

async function recordKind(kind: string, day: string): Promise<void> {
  const kinds = await notifiedKinds();
  kinds[kind] = day;
  await database.localStorage.set(KINDS_KEY, JSON.stringify(kinds));
}

// Only the trends (what the phone can raise itself): the battle's milestones
// and the note links follow their own rhythm.
const isTrend = (kind: string) => kind !== 'battle' && kind !== 'note_link';

function recentlyNotified(kinds: Record<string, string>, kind: string, today: string): boolean {
  if (!isTrend(kind)) return false;
  const last = kinds[kind];
  return last !== undefined && addDays(last, COOLDOWN_DAYS) > today;
}

async function post(title: string, body: string, url: string): Promise<boolean> {
  if (!(await Notifications.getPermissionsAsync()).granted) return false;
  await ensureChannel();
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { kind: KIND, url } },
    trigger: { channelId: CHANNEL_ID },
  });
  return true;
}

// Story 27.3: the PC out of reach — the phone runs the trend rules on its own
// data. Mel, 2026-10-12: the first new one is worded by Gemini (the template
// text when it can't) and kept, sent to the PC on its return
// (ai/coach-alerts-here.ts).
async function checkLocally(today: string): Promise<'posted' | 'nothing' | 'skipped'> {
  if (new Date().getHours() < LOCAL_CHECK_HOUR) return 'nothing';
  const kinds = await notifiedKinds();
  const trend = (await localTrends(today)).find((candidate) => !recentlyNotified(kinds, candidate.kind, today));
  if (!trend) return 'nothing';
  const { title, body } = await raiseHere(trend, today);
  if (!(await post(title, body, '/coach'))) return 'skipped';
  await recordKind(trend.kind, today);
  await database.localStorage.set(LAST_DAY_KEY, today);
  return 'posted';
}

async function checkCoachAlerts(): Promise<'posted' | 'nothing' | 'skipped'> {
  if (!useUiStore.getState().pcBaseUrl) {
    await useUiStore.getState().hydrate();
  }
  if (!useUiStore.getState().pcBaseUrl) return 'skipped';
  const prefs = useReminderPrefsStore.getState();
  if (!prefs.hydrated) await prefs.hydrate();
  if (!useReminderPrefsStore.getState().prefs.coachAlerts) return 'skipped';
  // Epic 25: the day of the Void is silent.
  if (useReminderPrefsStore.getState().prefs.voidDay === localDay()) return 'skipped';
  if ((await database.localStorage.get<string>(LAST_DAY_KEY)) === localDay()) return 'skipped';

  const today = localDay();
  let alerts: CoachAlert[];
  try {
    // What the phone raised away from the PC goes first (no double alert).
    await sendPhoneAlerts();
    ({ alerts } = await coachApi.get());
  } catch {
    return checkLocally(today);
  }
  const seen = await seenIds();
  const kinds = await notifiedKinds();
  // A kind the phone already raised lately (away from the PC) isn't raised twice.
  const fresh = alerts.find((alert) => !seen.has(alert.id) && !recentlyNotified(kinds, alert.kind, today));
  if (!fresh) {
    await markAlertsSeen(alerts);
    return 'nothing';
  }
  if (!(await post(fresh.title, fresh.body, fresh.kind === 'battle' ? '/battle' : '/coach'))) return 'skipped';
  if (isTrend(fresh.kind)) await recordKind(fresh.kind, today);
  await database.localStorage.set(LAST_DAY_KEY, today);
  await markAlertsSeen(alerts);
  return 'posted';
}

// Story 29.1 (OQ-2): no backup for 7 days → one notification a day, whatever
// the coach's settings.
const BACKUP_LATE_DAYS = 7;
const BACKUP_WARNED_KEY = 'backup.lastWarnDay';

async function checkBackupAge(): Promise<void> {
  const last = await lastBackupAt();
  if (last === null || Date.now() - last < BACKUP_LATE_DAYS * 86_400_000) return;
  const today = localDay();
  if ((await database.localStorage.get<string>(BACKUP_WARNED_KEY)) === today) return;
  const days = Math.floor((Date.now() - last) / 86_400_000);
  if (await post(L().coach.backupLate, L().coach.backupLateBody(days), '/settings')) {
    await database.localStorage.set(BACKUP_WARNED_KEY, today);
  }
}

// Mel, 2026-11-04 (NEXUS Alpha) — a newer APK: one notification per build
// (lib/app-update.ts), opening Accueil where its card offers the download.
async function checkAppUpdate(): Promise<void> {
  if (!useUiStore.getState().pcBaseUrl) await useUiStore.getState().hydrate();
  if (!useUiStore.getState().pcBaseUrl) return;
  const latest = await buildToNotify();
  if (!latest) return;
  // Headless: the language (and unit) chosen in Réglages first.
  await useLocaleStore.getState().hydrate();
  const texts = L().accueil.update;
  if (await post(texts.title, latest.version ? texts.version(latest.version) : texts.body, '/')) {
    await markNotified(latest.build);
  }
}

TaskManager.defineTask(COACH_TASK, async () => {
  try {
    await checkAppUpdate().catch(() => undefined);
    await checkBackupAge().catch(() => undefined);
    await checkCoachAlerts();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerCoachTask(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(COACH_TASK)) return;
  await BackgroundTask.registerTaskAsync(COACH_TASK, { minimumInterval: INTERVAL_MINUTES });
}
