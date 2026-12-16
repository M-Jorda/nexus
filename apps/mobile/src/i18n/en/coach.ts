import type { Strings } from '../fr';

export const coach: Strings['coach'] = {
  title: 'Coach',
  wins: 'YOUR WINS',
  improve: 'TO WORK ON',
  tip: 'YOUR TIP FOR THE WEEK',
  adjust: 'ADJUSTMENT — THE WAY, WATER',
  stepsGoal: (from: string, to: string, average: string): string =>
    `Step goal: ${from} → ${to} (your average: ${average})`,
  applied: 'Applied.',
  apply: 'Apply',
  applyLabel: (to: string): string => `Set the step goal to ${to}`,
  firstReview: 'Your first review arrives on Sunday at 7 pm.',
  alerts: 'ALERTS',
  nothing: 'Nothing to report: keep it up.',
  dismiss: (title: string): string => `Dismiss: ${title}`,
  noGemini: 'No network, or no Gemini key (Settings → AI): the review will wait.',
  reviewFailed: 'Gemini couldn’t write the review. Try again.',
  byPhone: 'Written by Gemini on your phone, as your PC can’t be reached.',
  reading: 'Gemini is reading your week…',
  writeReview: 'Weekly review with Gemini',
  backupLate: 'Backup overdue',
  backupLateBody: (days: number): string =>
    `NEXUS hasn’t reached your PC for ${days} days: your data is only on the phone. Open the app on your home Wi-Fi or with Tailscale.`,
};
