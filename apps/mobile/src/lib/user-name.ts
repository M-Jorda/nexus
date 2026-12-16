import { readProfile } from '../offline/profile-store';

// Mel, 2026-10-08 — the first name the AI's prompts use (@nexus/types
// prompt-name.ts), from the profile kept on the phone; null when none.
export async function myFirstName(): Promise<string | null> {
  const name = (await readProfile())?.personalInfo?.firstName?.trim();
  return name ? name : null;
}
