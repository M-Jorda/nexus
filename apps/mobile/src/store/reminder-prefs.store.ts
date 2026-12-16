import { create } from 'zustand';
import { DEFAULT_REMINDER_PREFS, getReminderPrefs, setReminderPrefs, type ReminderPrefs } from '../lib/reminder-prefs';

interface ReminderPrefsState {
  prefs: ReminderPrefs;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  set: (patch: Partial<ReminderPrefs>) => Promise<void>;
}

export const useReminderPrefsStore = create<ReminderPrefsState>((set, get) => ({
  prefs: DEFAULT_REMINDER_PREFS,
  hydrated: false,
  hydrate: async () => {
    try {
      set({ prefs: await getReminderPrefs(), hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },
  set: async (patch) => {
    const prefs = { ...get().prefs, ...patch };
    set({ prefs });
    await setReminderPrefs(prefs).catch(() => undefined);
  },
}));
