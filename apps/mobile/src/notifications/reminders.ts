import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { Reminder } from './reminder-schedule';
import { L } from '../i18n';

// Story 17.5 (FR-40): schedules the reminders computed by
// reminder-schedule.ts on the phone, so they fire without the PC.

export const CHANNEL_ID = 'rappels';
export const KIND = 'nexus-reminder';

export async function ensureChannel(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: L().socle.notification.channel,
      description: L().socle.notification.channelHint,
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
}

// Asks for the permission only when there is something to remind — never
// at first launch for nothing.
async function hasPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

// Replaces NEXUS's scheduled reminders with `reminders` (other scheduled
// notifications, if any, are left alone). Mel, 2026-10-06 — one run at a time,
// the latest list winning: runs started on every data change overlapped, and
// an older one (computed before the people were read, so without birthdays)
// could cancel what a newer one had just scheduled.
let running: Promise<void> | null = null;
let next: Reminder[] | null = null;

export function scheduleReminders(reminders: Reminder[]): Promise<void> {
  next = reminders;
  if (!running) {
    running = (async () => {
      while (next) {
        const list = next;
        next = null;
        await replaceScheduled(list).catch(() => undefined);
      }
    })().finally(() => {
      running = null;
    });
  }
  return running;
}

async function replaceScheduled(reminders: Reminder[]): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((request) => request.content.data?.kind === KIND)
      .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier)),
  );
  if (reminders.length === 0 || !(await hasPermission())) {
    return;
  }
  await ensureChannel();
  for (const reminder of reminders) {
    await Notifications.scheduleNotificationAsync({
      identifier: `nexus:${reminder.key}`,
      content: { title: reminder.title, body: reminder.body, data: { kind: KIND, url: reminder.url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.at, channelId: CHANNEL_ID },
    });
  }
}

export function reminderUrl(response: Notifications.NotificationResponse | null | undefined): string | null {
  const data = response?.notification.request.content.data;
  return data?.kind === KIND && typeof data.url === 'string' ? data.url : null;
}
