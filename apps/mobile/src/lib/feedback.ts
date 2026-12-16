import { Linking, Platform, Share } from 'react-native';
import Constants from 'expo-constants';
import { L, locale } from '../i18n';
import { EDITION } from '../features';
import { weightUnit } from './units';
import { apiClient } from '../api/client';

// Mel, 2026-11-04 (NEXUS Alpha) — « Bug et retour »: a tester writes what
// went wrong or what is missing, and sends it to Mel. Mel, 2026-11-05 — « fais
// les tickets sur le serveur »: it goes to the server (Mel reads it in
// « Retours reçus »); only with the server out of reach does it leave through
// the phone's share sheet (mail, WhatsApp, SMS…), or as a mail when the build
// names an address (EXPO_PUBLIC_FEEDBACK_EMAIL).

export type FeedbackKind = 'bug' | 'idea' | 'other';
export const FEEDBACK_KINDS: FeedbackKind[] = ['bug', 'idea', 'other'];

const EMAIL = process.env.EXPO_PUBLIC_FEEDBACK_EMAIL?.trim() || null;

// « NEXUS 1.0.0 (alpha) · fr · kg · Android 14 · samsung SM-S911B · 2026-11-04 19:52 »
export function appInfo(now = new Date()): string {
  const constants = Platform.constants as { Release?: string; Brand?: string; Model?: string };
  const phone = [constants.Brand, constants.Model].filter(Boolean).join(' ');
  const system = Platform.OS === 'android' ? `Android ${constants.Release ?? Platform.Version}` : Platform.OS;
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return [`NEXUS ${Constants.expoConfig?.version ?? '?'} (${EDITION})`, locale(), weightUnit(), system, phone, stamp]
    .filter(Boolean)
    .join(' · ');
}

export function feedbackText(kind: FeedbackKind, message: string, withInfo: boolean): string {
  const body = `[${L().socle.feedback.kinds[kind]}]\n${message.trim()}`;
  return withInfo ? `${body}\n\n—\n${appInfo()}` : body;
}

// 'server': kept on the server; 'shared': the share sheet or the mail app
// opened (the server away); null: neither.
export async function sendFeedback(
  kind: FeedbackKind,
  message: string,
  withInfo: boolean,
): Promise<'server' | 'shared' | null> {
  try {
    await apiClient.post(
      '/feedback',
      { kind, message: message.trim(), info: withInfo ? appInfo() : null },
      { timeout: 10_000 },
    );
    return 'server';
  } catch {
    return (await shareFeedback(kind, message, withInfo)) ? 'shared' : null;
  }
}

async function shareFeedback(kind: FeedbackKind, message: string, withInfo: boolean): Promise<boolean> {
  const subject = L().socle.feedback.subject(L().socle.feedback.kinds[kind]);
  const text = feedbackText(kind, message, withInfo);
  try {
    if (EMAIL) {
      await Linking.openURL(`mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`);
    } else {
      await Share.share({ title: subject, message: text }, { dialogTitle: subject, subject });
    }
    return true;
  } catch {
    return false;
  }
}
