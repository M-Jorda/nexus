import { StyleSheet, Switch, Text, View } from 'react-native';
import { useEffect, useState } from 'react';
import { normalizeReminderTime } from '@nexus/types';
import { TextField } from '../ui/TextField';
import { useReminderPrefsStore } from '../../store/reminder-prefs.store';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { isOn, type FeatureId } from '../../features';

// Each kind of reminder and the feature it belongs to: shown when it is on.
export const REMINDER_FEATURES = [
  ['tasks', 'memoire'],
  ['birthdays', 'memoire'],
  ['events', 'calendrier'],
  ['eventsWeekly', 'calendrier'],
  ['eventsEve', 'calendrier'],
  ['eventsDay', 'calendrier'],
  ['workouts', 'sport'],
  ['revisions', 'savoir'],
  ['coachReview', 'coach'],
  ['coachAlerts', 'coach'],
  ['examen', 'cap'],
  ['plan', 'memoire'],
  ['vent', 'cap'],
  ['retreat', 'cap'],
] as const satisfies ReadonlyArray<readonly [string, FeatureId]>;

// Story 32.3: the three event steps and where their time is kept.
const STEP_TIMES: Partial<Record<string, 'eventsWeeklyTime' | 'eventsEveTime' | 'eventsDayTime'>> = {
  eventsWeekly: 'eventsWeeklyTime',
  eventsEve: 'eventsEveTime',
  eventsDay: 'eventsDayTime',
};

// "HH:MM", saved when the field loses focus and holds a valid time; otherwise
// it falls back to the saved one.
function TimeField({ label, value, onCommit }: { label: string; value: string; onCommit: (time: string) => void }) {
  const theme = useTheme();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <TextField
      accessibilityLabel={label}
      value={draft}
      onChangeText={setDraft}
      onBlur={() => {
        const time = normalizeReminderTime(draft, value);
        setDraft(time);
        if (time !== value) onCommit(time);
      }}
      keyboardType="numbers-and-punctuation"
      maxLength={5}
      style={[
        styles.time,
        { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md },
      ]}
    />
  );
}

// Réglages → Rappels (Story 17.5, FR-40): one switch per kind.
export function RemindersSection() {
  const theme = useTheme();
  const prefs = useReminderPrefsStore((state) => state.prefs);
  const hydrate = useReminderPrefsStore((state) => state.hydrate);
  const setPrefs = useReminderPrefsStore((state) => state.set);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const rows: Array<{
    key:
      | 'tasks'
      | 'birthdays'
      | 'events'
      | 'eventsWeekly'
      | 'eventsEve'
      | 'eventsDay'
      | 'workouts'
      | 'revisions'
      | 'coachReview'
      | 'coachAlerts'
      | 'examen'
      | 'plan'
      | 'vent'
      | 'retreat';
    label: string;
    hint: string;
  }> = REMINDER_FEATURES.filter(([, feature]) => isOn(feature)).map(([key]) => ({
    key,
    ...L().socle.reminders.rows[key],
  }));

  return (
    <View style={styles.section}>
      <View
        style={[
          styles.group,
          {
            backgroundColor: theme.colors.surfaceRaised,
            borderColor: theme.colors.borderHairline,
            borderRadius: theme.rounded.md,
          },
        ]}
      >
        {rows.map((row, index) => {
          const timeKey = STEP_TIMES[row.key];
          return (
            <View
              key={row.key}
              style={[
                styles.row,
                index > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.borderHairline },
                // The master switch off: the three steps are inert.
                timeKey !== undefined && !prefs.events && { opacity: 0.4 },
              ]}
            >
              <View style={styles.text}>
                <Text style={[styles.label, { color: theme.colors.inkPrimary }]}>{row.label}</Text>
                <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{row.hint}</Text>
              </View>
              {timeKey && prefs[row.key] ? (
                <TimeField
                  label={L().socle.reminders.timeLabel}
                  value={prefs[timeKey]}
                  onCommit={(time) => void setPrefs({ [timeKey]: time })}
                />
              ) : null}
              <Switch
                accessibilityLabel={L().socle.reminders.rowLabel(row.label)}
                value={prefs[row.key]}
                onValueChange={(value) => void setPrefs({ [row.key]: value })}
                trackColor={{ true: theme.colors.accent, false: theme.colors.surfaceOverlay }}
                thumbColor={theme.colors.inkPrimary}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {},
  group: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  text: {
    flex: 1,
  },
  time: {
    width: 64,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 14,
    textAlign: 'center',
  },
  label: {
    fontSize: 15,
  },
  hint: {
    fontSize: 12,
    marginTop: 2,
  },
});
