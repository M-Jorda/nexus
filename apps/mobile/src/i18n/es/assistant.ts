import type { Strings } from '../fr';
import { unit } from '../unit';

export const assistant: Strings['assistant'] = {
  hello: (things: string): string =>
    `Pídeme lo que quieras: añadir, cambiar o borrar ${things} — o hazme una pregunta sobre lo que hay en la app.`,
  things: {
    repas: 'una comida',
    poids: 'un pesaje',
    memoire: 'una tarea, una persona',
    notes: 'una nota',
    calendrier: 'un evento',
    sport: 'una sesión',
  },
  tooBig: 'Este archivo pasa de 10 MB: no puedo leerlo.',
  readThisFile: 'Lee este archivo y guarda lo que sirva.',
  skipped: (count: number): string =>
    count > 1
      ? `${count} propuestas descartadas (incompletas o desconocidas)`
      : '1 propuesta descartada (incompleta o desconocida)',
  failed: 'No he podido responder. Inténtalo de nuevo en un momento.',
  partFailed: 'Una parte no se ha podido hacer. Mira lo que ha cambiado.',
  read: (list: string): string => `Leído: ${list}`,
  nothingChanged: 'No se ha cambiado nada.',
  yes: 'Sí',
  no: 'No',
  undo: 'Deshacer',
  undone: 'Deshecho',
  undoThis: (label: string): string => `Deshacer: ${label}`,
  removeFile: 'Quitar el archivo',
  attach: 'Adjuntar un archivo (PDF o foto)',
  yourMessage: 'Tu mensaje',
  placeholder: 'Escribe o dicta con el micro del teclado…',
  send: 'Enviar',
  open: 'Abrir el asistente',
  fileName: 'archivo',
  confirm: '¿Lo hago?',
  done: 'Hecho.',
  notUnderstood: 'No lo he entendido, ¿puedes decirlo de otra forma?',
  at: (day: string, time: string | null): string => (time ? `${day} a las ${time}` : day),
  item: {
    task: (title: string): string => `Tarea: ${title}`,
    note: (day: string, text: string): string => `Nota del ${day}: ${text}`,
    event: (title: string, day: string): string => `Evento: ${title} (${day})`,
    meal: (food: string, day: string): string => `Comida: ${food} (${day})`,
    weight: (day: string): string => `Pesaje del ${day}`,
    person: (name: string): string => `Persona: ${name}`,
    workout: (name: string, day: string): string => `Sesión: ${name} (${day})`,
    set: (number: number, exercise: string, workout: string, day: string): string =>
      `Serie ${number} de ${exercise} (${workout}, ${day})`,
  },
  op: {
    remove: (label: string): string => `Borrar — ${label}`,
    removed: (label: string): string => `Borrado — ${label}`,
    change: (label: string): string => `Cambiar — ${label}`,
    finish: (label: string): string => `Terminar — ${label}`,
    finished: (label: string): string => `Terminada — ${label}`,
    reopen: (label: string): string => `Reabrir — ${label}`,
    reopened: (label: string): string => `Reabierta — ${label}`,
  },
  made: {
    task: (title: string, when: string | null, reminder: boolean): string =>
      `${reminder ? 'Recordatorio' : 'Tarea'}: ${title}${when ? ` — ${when}` : ''}`,
    taskChanged: (title: string, when: string | null): string => `Tarea cambiada: ${title}${when ? ` — ${when}` : ''}`,
    note: (text: string): string => `Nota: ${text}`,
    newNote: (text: string): string => `Nota nueva — ${text}`,
    noteChanged: (text: string): string => `Nota cambiada: ${text}`,
    file: (name: string): string => `Archivo guardado: ${name}`,
    event: (title: string, when: string): string => `Evento: ${title} — ${when}`,
    eventChanged: (title: string, when: string): string => `Evento cambiado: ${title} — ${when}`,
    meals: (meal: string, foods: string, kcal: number): string => `Comida (${meal}): ${foods} — ${kcal} kcal`,
    mealChanged: (food: string, kcal: number): string => `Comida cambiada: ${food} — ${kcal} kcal`,
    weight: (kg: string, day: string): string => `Pesaje: ${kg} ${unit()} — ${day}`,
    weightChanged: (kg: string, day: string): string => `Pesaje cambiado: ${kg} ${unit()} — ${day}`,
    person: (name: string): string => `Persona: ${name}`,
    personChanged: (name: string): string => `Persona cambiada: ${name}`,
    workout: (name: string, day: string, count: number): string =>
      `Sesión «${name}» — ${day}, ${count} ejercicio${count > 1 ? 's' : ''}`,
    workoutChanged: (name: string, day: string, effort: number | null): string =>
      `Sesión cambiada: ${name} — ${day}${effort ? ` · esfuerzo ${effort}/10` : ''}`,
    setChanged: (text: string): string => `Serie cambiada: ${text}`,
  },
  set: {
    repsWeight: (reps: number, kg: string): string => `${reps} × ${kg} ${unit()}`,
    reps: (reps: number): string => `${reps} reps`,
    weight: (kg: string): string => `${kg} ${unit()}`,
    seconds: (seconds: number): string => `${seconds} s`,
    meters: (meters: number): string => `${meters} m`,
    empty: 'vacía',
  },
  scale: {
    label: (day: string): string => `Medidas de la báscula: ${day}`,
    reply: (count: number, day: string, guessed: boolean, values: string): string =>
      `He leído ${count} medidas de tu báscula (${day}${guessed ? ', sin fecha en la imagen' : ''}): ${values}. Están en Salud → Peso → Composición; la imagen no se guarda. Revisa las cifras: «Deshacer» las quita.`,
  },
};
