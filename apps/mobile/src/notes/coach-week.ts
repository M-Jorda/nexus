import { Q } from '@nozbe/watermelondb';
import { database } from '../offline/database';
import type { NoteModel } from '../offline/models/NoteModel';
import type { CoachWeek, CoachWeekPart } from '../features/coach-week';

// The coach's week: the notes dictated.
export async function notesCoachWeek(week: CoachWeek): Promise<CoachWeekPart> {
  const notes = await database
    .get<NoteModel>('notes')
    .query(Q.where('deleted', Q.notEq(true)), Q.where('created_at', Q.gte(week.since)))
    .fetchCount();
  return { lines: [`Notes dictées : ${notes}.`] };
}
