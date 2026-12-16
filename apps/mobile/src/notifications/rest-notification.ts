import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { L } from '../i18n';

// Mel, 2026-10-06 — « si pendant le temps de repos je sors de l'appli, je
// veux une notification qui me dit que mon repos est terminé ». Scheduled
// for the rest's end as soon as it starts (the app may be suspended before
// it could do it on leaving), moved when time is added, cancelled when the
// rest is skipped; while NEXUS is open it isn't shown (ReminderSync's
// handler) — the beep is enough.

export const REST_KIND = 'nexus-rest';
const REST_ID = 'nexus-rest-end';
const REST_CHANNEL = 'repos';

let channelReady = false;

async function ensureRestChannel(): Promise<void> {
  if (channelReady || Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(REST_CHANNEL, {
    name: L().sport.rest.channel,
    description: L().sport.rest.channelDescription,
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 300, 150, 300],
  });
  channelReady = true;
}

// Never throws — a missed notification must not break a session.
export async function scheduleRestEnd(endsAt: number): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(REST_ID).catch(() => undefined);
    if (endsAt <= Date.now()) return;
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) return;
    await ensureRestChannel();
    await Notifications.scheduleNotificationAsync({
      identifier: REST_ID,
      content: {
        title: L().sport.rest.title,
        body: L().sport.rest.body,
        data: { kind: REST_KIND },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(endsAt),
        channelId: REST_CHANNEL,
      },
    });
  } catch (err) {
    console.warn('Rest notification failed', err);
  }
}

// Mel, 2026-10-23 — back in NEXUS without tapping it, the « Repos terminé »
// already shown goes away. A rest still running keeps its scheduled one.
export async function dismissRestEnd(): Promise<void> {
  await Notifications.dismissNotificationAsync(REST_ID).catch(() => undefined);
}

export async function cancelRestEnd(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(REST_ID).catch(() => undefined);
}
