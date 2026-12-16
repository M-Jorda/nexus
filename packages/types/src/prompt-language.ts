// Mel, 2026-11-25 — « le bilan de la semaine, du mois, ont beau être faits par
// le PC, il faut qu'ils arrivent dans la version de l'app »: the instructions
// are written in French (or English) naming French as the language to write
// in; for an app in English or Spanish, every such mention names its language
// instead. French: unchanged.

export const APP_LOCALES = ['fr', 'en', 'es'] as const
export type AppLocale = (typeof APP_LOCALES)[number]

export function isAppLocale(value: unknown): value is AppLocale {
  return value === 'fr' || value === 'en' || value === 'es'
}

// Named in French (« en anglais ») and in English (« in English »).
const IN_FRENCH: Record<AppLocale, string> = { fr: 'français', en: 'anglais', es: 'espagnol' }
const IN_ENGLISH: Record<AppLocale, string> = { fr: 'French', en: 'English', es: 'Spanish' }

export function inAppLocale(instruction: string, locale: AppLocale | null | undefined): string {
  if (!locale || locale === 'fr') return instruction
  const named = instruction
    .replace(/\b([Ee]n) français\b/g, (_match, en: string) => `${en} ${IN_FRENCH[locale]}`)
    .replace(/\bFrench\b/g, IN_ENGLISH[locale])
  // An instruction that names no language: one line says it.
  return named !== instruction ? named : `${instruction}\nÉcris tout ce que la personne lira en ${IN_FRENCH[locale]}.`
}
