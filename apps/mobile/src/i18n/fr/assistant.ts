// Rule: every function here declares `: string` (see common.ts).
import { unit } from '../unit';
export const assistant = {
  hello: (things: string): string =>
    `Demande-moi ce que tu veux : ajouter, modifier ou supprimer ${things} — ou pose une question sur ce que contient l'app.`,
  things: {
    repas: 'un repas',
    poids: 'une pesée',
    memoire: 'une tâche, une personne',
    notes: 'une note',
    calendrier: 'un événement',
    sport: 'une séance',
  },
  tooBig: 'Ce fichier dépasse 10 Mo : je ne peux pas le lire.',
  readThisFile: 'Lis ce fichier et range ce qui sert.',
  skipped: (count: number): string =>
    count > 1
      ? `${count} propositions écartées (incomplètes ou inconnues)`
      : '1 proposition écartée (incomplète ou inconnue)',
  failed: "Je n'ai pas pu répondre. Réessaie dans un instant.",
  partFailed: "Une partie n'a pas pu être faite. Regarde ce qui a changé.",
  read: (list: string): string => `Lu : ${list}`,
  nothingChanged: 'Rien n’a été changé.',
  yes: 'Oui',
  no: 'Non',
  undo: 'Annuler',
  undone: 'Annulé',
  undoThis: (label: string): string => `Annuler : ${label}`,
  removeFile: 'Retirer le fichier',
  attach: 'Joindre un fichier (PDF ou photo)',
  yourMessage: 'Ton message',
  placeholder: 'Écris ou dicte avec le micro du clavier…',
  send: 'Envoyer',
  open: "Ouvrir l'assistant",
  fileName: 'fichier',
  confirm: 'Je fais ça ?',
  done: "C'est fait.",
  notUnderstood: "Je n'ai pas compris, tu peux reformuler ?",
  at: (day: string, time: string | null): string => (time ? `${day} à ${time.replace(':', ' h ')}` : day),
  item: {
    task: (title: string): string => `Tâche : ${title}`,
    note: (day: string, text: string): string => `Note du ${day} : ${text}`,
    event: (title: string, day: string): string => `Événement : ${title} (${day})`,
    meal: (food: string, day: string): string => `Repas : ${food} (${day})`,
    weight: (day: string): string => `Pesée du ${day}`,
    person: (name: string): string => `Personne : ${name}`,
    workout: (name: string, day: string): string => `Séance : ${name} (${day})`,
    set: (number: number, exercise: string, workout: string, day: string): string =>
      `Série ${number} de ${exercise} (${workout}, ${day})`,
  },
  op: {
    remove: (label: string): string => `Supprimer — ${label}`,
    removed: (label: string): string => `Supprimé — ${label}`,
    change: (label: string): string => `Modifier — ${label}`,
    finish: (label: string): string => `Terminer — ${label}`,
    finished: (label: string): string => `Terminée — ${label}`,
    reopen: (label: string): string => `Rouvrir — ${label}`,
    reopened: (label: string): string => `Rouverte — ${label}`,
  },
  made: {
    task: (title: string, when: string | null, reminder: boolean): string =>
      `${reminder ? 'Rappel' : 'Tâche'} : ${title}${when ? ` — ${when}` : ''}`,
    taskChanged: (title: string, when: string | null): string => `Tâche modifiée : ${title}${when ? ` — ${when}` : ''}`,
    note: (text: string): string => `Note : ${text}`,
    newNote: (text: string): string => `Nouvelle note — ${text}`,
    noteChanged: (text: string): string => `Note modifiée : ${text}`,
    file: (name: string): string => `Fichier gardé : ${name}`,
    event: (title: string, when: string): string => `Événement : ${title} — ${when}`,
    eventChanged: (title: string, when: string): string => `Événement modifié : ${title} — ${when}`,
    meals: (meal: string, foods: string, kcal: number): string => `Repas (${meal}) : ${foods} — ${kcal} kcal`,
    mealChanged: (food: string, kcal: number): string => `Repas modifié : ${food} — ${kcal} kcal`,
    weight: (kg: string, day: string): string => `Pesée : ${kg} ${unit()} — ${day}`,
    weightChanged: (kg: string, day: string): string => `Pesée modifiée : ${kg} ${unit()} — ${day}`,
    person: (name: string): string => `Personne : ${name}`,
    personChanged: (name: string): string => `Personne modifiée : ${name}`,
    workout: (name: string, day: string, count: number): string =>
      `Séance « ${name} » — ${day}, ${count} exercice${count > 1 ? 's' : ''}`,
    workoutChanged: (name: string, day: string, effort: number | null): string =>
      `Séance modifiée : ${name} — ${day}${effort ? ` · effort ${effort}/10` : ''}`,
    setChanged: (text: string): string => `Série modifiée : ${text}`,
  },
  set: {
    repsWeight: (reps: number, kg: string): string => `${reps} × ${kg} ${unit()}`,
    reps: (reps: number): string => `${reps} reps`,
    weight: (kg: string): string => `${kg} ${unit()}`,
    seconds: (seconds: number): string => `${seconds} s`,
    meters: (meters: number): string => `${meters} m`,
    empty: 'vide',
  },
  scale: {
    label: (day: string): string => `Mesures de la balance : ${day}`,
    reply: (count: number, day: string, guessed: boolean, values: string): string =>
      `J'ai relevé ${count} mesures de ta balance (${day}${guessed ? ', pas de date sur l’image' : ''}) : ${values}. Elles sont dans Santé → Poids → Composition ; l'image n'est pas gardée. Vérifie les chiffres, « Annuler » les retire.`,
  },
};
