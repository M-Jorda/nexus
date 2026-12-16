// Mel, 2026-10-08 — the beta: the AI's instructions were written for Mel.
// They now name whoever uses NEXUS — the first name of their profile
// (PersonalInfo.firstName), else a neutral "l'utilisateur" / "the user".
// Only for the fixed instructions: a prompt built with the user's own data
// (a note, a journal page) puts `promptName()` where the name goes, so a
// "Mel" written in that data is never rewritten.

// A first name goes into the AI's instructions, so only a name may: letters
// (accents included), hyphens, apostrophes, at most 3 words — no dots,
// quotes, braces, colons, digits or line breaks that could pass for an
// instruction (Mel, 2026-10-08). The API refuses anything else; here a name that doesn't
// fit (an older profile on the phone) is simply not used.
export const FIRST_NAME_MAX = 40
export const FIRST_NAME_PATTERN = /^\p{L}[\p{L}\p{M}'’-]*( \p{L}[\p{L}\p{M}'’-]*){0,2}$/u

export function isValidFirstName(name: string): boolean {
  return name.length <= FIRST_NAME_MAX && FIRST_NAME_PATTERN.test(name)
}

export function promptName(firstName: string | null | undefined, lang: 'fr' | 'en' = 'fr'): string {
  const name = firstName?.trim().replace(/ +/g, ' ')
  if (name && isValidFirstName(name)) return name
  return lang === 'en' ? 'the user' : "l'utilisateur"
}

// Every "Mel" of a fixed instruction → the user's name ("Mel's" → "the
// user's" in English).
export function personalize(
  text: string,
  firstName: string | null | undefined,
  lang: 'fr' | 'en' = 'fr',
): string {
  return text.replace(/\bMel\b/g, promptName(firstName, lang))
}
