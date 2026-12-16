import type { Strings } from '../fr';
import { unit } from '../unit';

export const assistant: Strings['assistant'] = {
  hello: (things: string): string =>
    `Ask me anything: add, change or delete ${things} — or ask a question about what's in the app.`,
  things: {
    repas: 'a meal',
    poids: 'a weigh-in',
    memoire: 'a task, a person',
    notes: 'a note',
    calendrier: 'an event',
    sport: 'a session',
  },
  tooBig: "This file is over 10 MB: I can't read it.",
  readThisFile: 'Read this file and keep what is useful.',
  skipped: (count: number): string =>
    count > 1
      ? `${count} suggestions left out (incomplete or unknown)`
      : '1 suggestion left out (incomplete or unknown)',
  failed: "I couldn't answer. Try again in a moment.",
  partFailed: "Part of it couldn't be done. Check what changed.",
  read: (list: string): string => `Read: ${list}`,
  nothingChanged: 'Nothing was changed.',
  yes: 'Yes',
  no: 'No',
  undo: 'Undo',
  undone: 'Undone',
  undoThis: (label: string): string => `Undo: ${label}`,
  removeFile: 'Remove the file',
  attach: 'Attach a file (PDF or photo)',
  yourMessage: 'Your message',
  placeholder: "Type, or dictate with the keyboard's mic…",
  send: 'Send',
  open: 'Open the assistant',
  fileName: 'file',
  confirm: 'Shall I do it?',
  done: 'Done.',
  notUnderstood: "I didn't understand, could you rephrase?",
  at: (day: string, time: string | null): string => (time ? `${day} at ${time}` : day),
  item: {
    task: (title: string): string => `Task: ${title}`,
    note: (day: string, text: string): string => `Note of ${day}: ${text}`,
    event: (title: string, day: string): string => `Event: ${title} (${day})`,
    meal: (food: string, day: string): string => `Meal: ${food} (${day})`,
    weight: (day: string): string => `Weigh-in of ${day}`,
    person: (name: string): string => `Person: ${name}`,
    workout: (name: string, day: string): string => `Session: ${name} (${day})`,
    set: (number: number, exercise: string, workout: string, day: string): string =>
      `Set ${number} of ${exercise} (${workout}, ${day})`,
  },
  op: {
    remove: (label: string): string => `Delete — ${label}`,
    removed: (label: string): string => `Deleted — ${label}`,
    change: (label: string): string => `Change — ${label}`,
    finish: (label: string): string => `Complete — ${label}`,
    finished: (label: string): string => `Completed — ${label}`,
    reopen: (label: string): string => `Reopen — ${label}`,
    reopened: (label: string): string => `Reopened — ${label}`,
  },
  made: {
    task: (title: string, when: string | null, reminder: boolean): string =>
      `${reminder ? 'Reminder' : 'Task'}: ${title}${when ? ` — ${when}` : ''}`,
    taskChanged: (title: string, when: string | null): string => `Task changed: ${title}${when ? ` — ${when}` : ''}`,
    note: (text: string): string => `Note: ${text}`,
    newNote: (text: string): string => `New note — ${text}`,
    noteChanged: (text: string): string => `Note changed: ${text}`,
    file: (name: string): string => `File kept: ${name}`,
    event: (title: string, when: string): string => `Event: ${title} — ${when}`,
    eventChanged: (title: string, when: string): string => `Event changed: ${title} — ${when}`,
    meals: (meal: string, foods: string, kcal: number): string => `Meal (${meal}): ${foods} — ${kcal} kcal`,
    mealChanged: (food: string, kcal: number): string => `Meal changed: ${food} — ${kcal} kcal`,
    weight: (kg: string, day: string): string => `Weigh-in: ${kg} ${unit()} — ${day}`,
    weightChanged: (kg: string, day: string): string => `Weigh-in changed: ${kg} ${unit()} — ${day}`,
    person: (name: string): string => `Person: ${name}`,
    personChanged: (name: string): string => `Person changed: ${name}`,
    workout: (name: string, day: string, count: number): string =>
      `Session “${name}” — ${day}, ${count} exercise${count > 1 ? 's' : ''}`,
    workoutChanged: (name: string, day: string, effort: number | null): string =>
      `Session changed: ${name} — ${day}${effort ? ` · effort ${effort}/10` : ''}`,
    setChanged: (text: string): string => `Set changed: ${text}`,
  },
  set: {
    repsWeight: (reps: number, kg: string): string => `${reps} × ${kg} ${unit()}`,
    reps: (reps: number): string => `${reps} reps`,
    weight: (kg: string): string => `${kg} ${unit()}`,
    seconds: (seconds: number): string => `${seconds} s`,
    meters: (meters: number): string => `${meters} m`,
    empty: 'empty',
  },
  scale: {
    label: (day: string): string => `Scale readings: ${day}`,
    reply: (count: number, day: string, guessed: boolean, values: string): string =>
      `I read ${count} measurements from your scale (${day}${guessed ? ', no date on the image' : ''}): ${values}. They are in Health → Weight → Composition; the image isn't kept. Check the numbers — “Undo” removes them.`,
  },
};
