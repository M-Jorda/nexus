import * as FileSystem from 'expo-file-system/legacy';
import type { WeightLog } from '@nexus/types';
import { deleteWeightLog, listWeightLogs, logWeight, updateWeightLog } from '../offline/weight-repo';
import { copyRows } from '../offline/restore';
import { keepReadings } from './body-composition';
import { readRenphoImage } from './renpho-image';
import { BODY_FIELDS, BODY_LABELS, formatBodyValue } from './body-rules';
import {
  changed,
  changeOp,
  createOp,
  dayName,
  DAY,
  deleteOp,
  kg,
  list,
  num,
  NUMBER,
  STRING,
  text,
  type AssistantItem,
  type AssistantProvider,
} from '../assistant/kit';
import { L } from '../i18n';

// Mel, 2026-11-04 — Poids for the assistant: the last weigh-ins to change, a
// new one said aloud, and a scale's screen shared as an image.

function weightItem(log: WeightLog): AssistantItem {
  const label = L().assistant.item.weight(dayName(log.date));
  return {
    label,
    change: (change) => {
      const action = text(change.action, 10);
      if (action === 'delete') {
        return deleteOp(
          label,
          () => copyRows('weight_logs', [log.id]),
          () => deleteWeightLog(log.id),
        );
      }
      const weightKg = num(change.weightKg, 400);
      const date = changed(change.date, DAY) ?? log.date;
      if (action !== 'update' || ((!weightKg || weightKg === log.weightKg) && date === log.date)) return null;
      const before = { date: log.date, weightKg: log.weightKg, waistCm: log.waistCm };
      return changeOp(
        label,
        () => updateWeightLog(log.id, { date, weightKg: weightKg ?? log.weightKg }),
        L().assistant.made.weightChanged(kg(weightKg ?? log.weightKg), dayName(date)),
        () => updateWeightLog(log.id, before),
      );
    },
  };
}

export const weightAssistant: AssistantProvider = {
  feature: 'poids',
  schema: {
    weights: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { date: STRING, weightKg: NUMBER },
        required: ['date', 'weightKg'],
      },
    },
  },
  changeFields: { weightKg: NUMBER },
  read: async ({ ref }) => {
    const weights = await listWeightLogs().catch(() => [] as WeightLog[]);
    return {
      lines: [
        '\nDernières pesées (ref | date | kg) :',
        weights
          .slice(-7)
          .map((log) => `${ref('W', weightItem(log))} | ${log.date} | ${log.weightKg}`)
          .join('\n') || '(aucune)',
      ],
    };
  },
  creates: () => ['- weights : une pesée (date, weightKg).'],
  changes: 'weightKg, date pour une pesée',
  build: (answer, { today, skip }) =>
    list(answer.weights).flatMap((weight) => {
      const weightKg = num(weight.weightKg, 400);
      const date = DAY.test(text(weight.date, 10)) ? text(weight.date, 10) : today;
      if (!weightKg) {
        skip();
        return [];
      }
      return [
        createOp(L().assistant.made.weight(kg(weightKg), dayName(date)), async () => {
          const created = await logWeight({ date, weightKg });
          return () => deleteWeightLog(created.id);
        }),
      ];
    }),
  // Mel, 2026-11-03 — « je veux utiliser les infos et ne pas garder ce
  // fichier »: a shared image is first shown to the scale's own reader (a
  // short prompt — inside the assistant's long one, Gemini missed the
  // measures). A scale's screen gives them to Santé → Poids; the file is
  // neither kept, nor noted, nor copied to the PC.
  takeFile: async (file) => {
    if (!file.mimeType.startsWith('image/')) return null;
    const reading = await readRenphoImage(file).catch(() => null);
    if (!reading) return null;
    const day = dayName(reading.date);
    const undo = await keepReadings([reading]);
    void FileSystem.deleteAsync(file.uri, { idempotent: true }).catch(() => undefined);
    const values = BODY_FIELDS.filter((field) => reading.values[field] !== undefined)
      .map((field) => `${BODY_LABELS[field].label} ${formatBodyValue(field, reading.values[field]!)}`)
      .join(' · ');
    const reply = L().assistant.scale.reply(Object.keys(reading.values).length, day, reading.dateGuessed, values);
    return {
      reply,
      done: [{ label: L().assistant.scale.label(day), undo }],
      pending: null,
      sources: [],
      skipped: 0,
      by: reading.by,
    };
  },
};
