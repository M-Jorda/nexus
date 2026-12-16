import { journalThemeFor, type JournalTheme } from '@nexus/types';
import { L } from '../i18n';

// The theme of a page (@nexus/types journal.ts), its title and questions in
// the language in use — by its key; the shared French text stays what the
// AI reads.
export function localJournalTheme(date: string, pagesBefore: number): JournalTheme {
  const theme = journalThemeFor(date, pagesBefore);
  const local = (L().journal.themes as Record<string, { title: string; questions: string[] } | undefined>)[theme.key];
  return local ? { key: theme.key, title: local.title, questions: [...local.questions] } : theme;
}
