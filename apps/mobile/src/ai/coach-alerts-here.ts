import {
  COACH_ALERT_SCHEMA,
  COACH_INSTRUCTION,
  addDays,
  parseCoachAlert,
  personalize,
  templateAlert,
  trendAlertPrompt,
  trendGuidance,
  type CoachAlert,
  type CoachAlertKind,
  type Trend,
} from '@nexus/types';
import { database } from '../offline/database';
import { newId } from '../offline/id';
import { coach as coachApi } from '../api/memoire.api';
import { myFirstName } from '../lib/user-name';
import { geminiJson } from './gemini-direct';
import { inAppLanguage } from '../i18n/ai-language';

// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire »: a
// trend the phone finds away from the PC (offline/coach-repo.ts) is worded
// by Gemini with the PC's prompt (@nexus/types coach-ai.ts) — the template
// text only when no AI answers — and kept here under its own id, shown on
// the Coach screen. On the PC's return it is sent there (POST
// /coach/alerts/phone) under that id: the PC's check, one kind a week,
// doesn't raise it again, and a second send changes nothing.

const KEY = 'coach.phoneAlerts';
// As the PC's coach screen: the last two weeks.
const WINDOW_DAYS = 14;

interface PhoneAlert {
  id: string;
  kind: CoachAlertKind;
  day: string;
  title: string;
  body: string;
  dismissed: boolean;
  sent: boolean;
}

async function read(): Promise<PhoneAlert[]> {
  try {
    const raw = await database.localStorage.get<string>(KEY);
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? (value as PhoneAlert[]) : [];
  } catch {
    return [];
  }
}

async function write(alerts: PhoneAlert[]): Promise<void> {
  try {
    await database.localStorage.set(KEY, JSON.stringify(alerts.slice(-50)));
  } catch {
    // Kept for this run only.
  }
}

// Gemini first; the template text when it can't (no network, no key, quota).
export async function phraseHere(trend: Trend): Promise<{ title: string; body: string }> {
  try {
    const name = await myFirstName();
    const guidance = trendGuidance(trend.kind);
    const value = await geminiJson(
      trendAlertPrompt(trend, guidance ? personalize(guidance, name) : null),
      inAppLanguage(personalize(COACH_INSTRUCTION, name)),
      COACH_ALERT_SCHEMA,
    );
    return parseCoachAlert(value) ?? templateAlert(trend);
  } catch {
    return templateAlert(trend);
  }
}

// A trend raised on the phone: worded, kept, and its words returned (to notify).
export async function raiseHere(trend: Trend, day: string): Promise<{ title: string; body: string }> {
  const words = await phraseHere(trend);
  const alerts = await read();
  alerts.push({ id: newId(), kind: trend.kind, day, ...words, dismissed: false, sent: false });
  await write(alerts);
  return words;
}

// The phone's alerts still to show (Coach screen, the PC away).
export async function phoneAlerts(today: string): Promise<CoachAlert[]> {
  const since = addDays(today, -WINDOW_DAYS);
  return (await read())
    .filter((alert) => !alert.dismissed && alert.day >= since)
    .reverse()
    .map((alert) => ({
      id: alert.id,
      kind: alert.kind,
      title: alert.title,
      body: alert.body,
      sourceNoteId: null,
      createdAt: `${alert.day}T12:00:00.000Z`,
    }));
}

// « OK » on one: set aside here, and on the PC with the next send.
export async function dismissPhoneAlert(id: string): Promise<void> {
  const alerts = await read();
  await write(alerts.map((alert) => (alert.id === id ? { ...alert, dismissed: true, sent: false } : alert)));
}

// The PC back: what it hasn't had yet. Never throws (tried again next time).
export async function sendPhoneAlerts(): Promise<void> {
  const alerts = await read();
  const unsent = alerts.filter((alert) => !alert.sent);
  if (unsent.length === 0) return;
  try {
    await coachApi.sendPhoneAlerts(
      unsent.map(({ id, kind, day, title, body, dismissed }) => ({ id, kind, day, title, body, dismissed })),
    );
  } catch {
    return;
  }
  // Read again: one set aside meanwhile goes with the next send.
  const sent = new Map(unsent.map((alert) => [alert.id, alert.dismissed]));
  await write(
    (await read()).map((alert) => (sent.get(alert.id) === alert.dismissed ? { ...alert, sent: true } : alert)),
  );
}
