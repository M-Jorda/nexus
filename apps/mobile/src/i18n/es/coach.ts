import type { Strings } from '../fr';

export const coach: Strings['coach'] = {
  title: 'Coach',
  wins: 'TUS LOGROS',
  improve: 'POR MEJORAR',
  tip: 'TU CONSEJO PARA LA SEMANA',
  adjust: 'AJUSTE — LA VÍA, AGUA',
  stepsGoal: (from: string, to: string, average: string): string =>
    `Objetivo de pasos: ${from} → ${to} (tu media: ${average})`,
  applied: 'Aplicado.',
  apply: 'Aplicar',
  applyLabel: (to: string): string => `Cambiar el objetivo de pasos a ${to}`,
  firstReview: 'Tu primer balance llega el domingo a las 19 h.',
  alerts: 'ALERTAS',
  nothing: 'Nada que señalar: sigue así.',
  dismiss: (title: string): string => `Descartar: ${title}`,
  noGemini: 'Sin red, o sin clave de Gemini (Ajustes → IA): el balance esperará.',
  reviewFailed: 'Gemini no pudo escribir el balance. Inténtalo de nuevo.',
  byPhone: 'Escrito por Gemini en tu teléfono, porque no se puede contactar con tu PC.',
  reading: 'Gemini está repasando tu semana…',
  writeReview: 'Balance de la semana con Gemini',
  backupLate: 'Copia de seguridad atrasada',
  backupLateBody: (days: number): string =>
    `NEXUS no ha contactado con tu PC desde hace ${days} días: tus datos solo están en el teléfono. Abre la app con el wifi de casa o con Tailscale.`,
};
