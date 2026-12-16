import { useSyncExternalStore } from 'react';
import { L } from '../i18n';

// Mel, 2026-11-03 — « lors de l'entrée d'un repas, je puisse entrer plusieurs
// entrées »: the food search stays open after an add; what was added during
// the visit — searched, scanned or photographed — is listed at its foot until
// « Terminer ». Emptied when the search screen opens.

let added: string[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function addToTray(name: string): void {
  added = [...added, name.trim() || L().repas.entry.food];
  emit();
}

export function clearTray(): void {
  if (added.length === 0) return;
  added = [];
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMealTray(): string[] {
  return useSyncExternalStore(subscribe, () => added);
}
