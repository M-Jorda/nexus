import { useState } from 'react';
import { Alert } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import * as peopleRepo from '../offline/people-repo';
import { refreshCalendarWidget } from '../widgets/calendar-widget/widget-task-handler';
import { planBirthdayImport, readCalendarBirthdays, readContactBirthdays } from '../lib/contact-birthdays';
import { L } from '../i18n';

// Mel, 2026-09-29: the birthdays of the phone's contacts and (2026-09-30) of
// its calendars' birthday events into People; a contact wins over an event
// of the same name. Asks before writing; never overwrites
// a birthday already known. Written on the phone, sent by the sync (Story 26.6).
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function useBirthdayImport() {
  const queryClient = useQueryClient();
  const [importing, setImporting] = useState(false);

  async function apply(plan: ReturnType<typeof planBirthdayImport>): Promise<void> {
    setImporting(true);
    let failed = 0;
    try {
      for (const contact of plan.create) {
        await peopleRepo
          .savePerson(undefined, { name: contact.name, birthday: contact.birthday, links: [] })
          .catch(() => {
            failed += 1;
          });
      }
      for (const { person, birthday } of plan.update) {
        await peopleRepo
          .savePerson(person.id, {
            name: person.name,
            photoUrl: person.photoUrl ?? undefined,
            relationType: person.relationType ?? undefined,
            note: person.note ?? undefined,
            links: person.links,
            birthday,
          })
          .catch(() => {
            failed += 1;
          });
      }
    } finally {
      setImporting(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['people'] }),
        queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      ]);
      void refreshCalendarWidget().catch(() => undefined);
    }
    const done = plan.create.length + plan.update.length - failed;
    Alert.alert(
      L().memoire.birthdays.title,
      failed === 0 ? L().memoire.birthdays.imported(done) : L().memoire.birthdays.partly(done, failed),
    );
  }

  async function run(): Promise<void> {
    setImporting(true);
    let plan: ReturnType<typeof planBirthdayImport>;
    try {
      // Each source on its own: one failing or refused doesn't stop the other.
      const errors: string[] = [];
      const read = async (label: string, source: () => Promise<Array<{ name: string; birthday: string }> | null>) => {
        try {
          return await source();
        } catch (err) {
          console.warn(`Birthday import: ${label}`, err);
          errors.push(`${label} : ${reason(err)}`);
          return null;
        }
      };
      const contacts = await read(L().memoire.birthdays.contacts, readContactBirthdays);
      const events = await read(L().memoire.birthdays.calendar, readCalendarBirthdays);
      if (contacts === null && events === null) {
        Alert.alert(
          L().memoire.birthdays.title,
          errors.length > 0 ? L().memoire.birthdays.unreadable(errors.join('\n')) : L().memoire.birthdays.allow,
        );
        return;
      }
      try {
        plan = planBirthdayImport([...(contacts ?? []), ...(events ?? [])], await peopleRepo.listPeople());
      } catch (err) {
        console.warn('Birthday import: people', err);
        Alert.alert(L().memoire.birthdays.title, L().memoire.birthdays.peopleUnreadable(reason(err)));
        return;
      }
    } finally {
      setImporting(false);
    }
    const total = plan.create.length + plan.update.length;
    if (total === 0) {
      Alert.alert(
        L().memoire.birthdays.title,
        plan.unchanged > 0 ? L().memoire.birthdays.allThere : L().memoire.birthdays.none,
      );
      return;
    }
    const lines = [
      plan.create.length > 0 ? L().memoire.birthdays.newPeople(plan.create.length) : null,
      plan.update.length > 0 ? L().memoire.birthdays.added(plan.update.length) : null,
      plan.unchanged > 0 ? L().memoire.birthdays.upToDate(plan.unchanged) : null,
    ].filter(Boolean);
    Alert.alert(L().memoire.birthdays.confirm, lines.join('\n'), [
      { text: L().common.cancel, style: 'cancel' },
      { text: L().memoire.birthdays.import, onPress: () => void apply(plan) },
    ]);
  }

  return { run, importing };
}
