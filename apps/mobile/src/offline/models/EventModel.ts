import { Model } from '@nozbe/watermelondb';
import { field, date, readonly, json } from '@nozbe/watermelondb/decorators';
import type { CalendarKind, EventAutoRule, EventRecurrence } from '@nexus/types';

// A stored weekday list must never crash a screen: anything else reads as none.
const sanitizeDays = (raw: unknown): number[] =>
  Array.isArray(raw) ? raw.filter((day): day is number => Number.isInteger(day) && day >= 1 && day <= 7) : [];

export class EventModel extends Model {
  static table = 'events';

  @field('title') title!: string;
  @field('date') eventDate!: string;
  @field('start_time') startTime!: string | null;
  @field('end_time') endTime!: string | null;
  @field('description') description!: string | null;
  @field('all_day') allDay!: boolean;
  @field('pending_sync') pendingSync!: boolean;
  // v13 (Story 26.6): the engine's key and tombstone.
  @field('sync_key') syncKey!: string | null;
  @field('deleted') deleted!: boolean | null;
  @readonly @date('created_at') createdAt!: Date;
  @date('updated_at') updatedAt!: Date;
  // Mel, 2026-09-27 — the calendar's rules (schema v7). Null on the rows
  // stored before: read through the getters below.
  @field('kind') kindRaw!: CalendarKind | null;
  @field('end_date') endDate!: string | null;
  @field('recurrence') recurrence!: EventRecurrence | null;
  @json('recurrence_days', sanitizeDays) recurrenceDays!: number[];
  @field('recurrence_until') recurrenceUntil!: string | null;
  @field('priority') priorityRaw!: number | null;
  @field('auto_rule') autoRule!: EventAutoRule | null;
  @field('remind_days_before') remindDaysBefore!: number | null;
  @field('category_id') categoryId!: string | null;
  // v40 (Story 32.2): where it happens.
  @field('place') place!: string | null;

  get kind(): CalendarKind {
    return this.kindRaw ?? 'event';
  }

  get priority(): number {
    return this.priorityRaw ?? 0;
  }
}
