import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Icon } from './Icon';
import { useTheme } from '../../theme/useTheme';
import { formatDate } from '../../i18n/format';
import { L } from '../../i18n';

// Mel, 2026-09-27 — dates and times picked from Android's own dialog
// instead of typed. The value stays the string the app already
// stores: "YYYY-MM-DD" for a date, "HH:mm" for a time, '' for none.

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Noon: a daylight-saving change can never move it to another day.
function keyToDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

function dateToKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function timeToDate(time: string): Date {
  const [h, m] = time.split(':').map(Number) as [number, number];
  const date = new Date();
  date.setHours(h, m, 0, 0);
  return date;
}

function dateToTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function formatDateKey(key: string): string {
  return formatDate(keyToDate(key), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function DateField({
  label,
  value,
  onChange,
  mode = 'date',
  placeholder,
  optional = false,
  invalid = false,
  minimumDate,
  maximumDate,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  mode?: 'date' | 'time';
  placeholder?: string;
  // Shows ✕ to clear it.
  optional?: boolean;
  invalid?: boolean;
  // "YYYY-MM-DD" bounds (date mode).
  minimumDate?: string;
  maximumDate?: string;
}) {
  const theme = useTheme();
  const valid = mode === 'date' ? DATE_PATTERN.test(value) : TIME_PATTERN.test(value);
  const shown = valid ? (mode === 'date' ? formatDateKey(value) : value) : '';

  function open(): void {
    const fallback =
      mode === 'date' && minimumDate && DATE_PATTERN.test(minimumDate) ? keyToDate(minimumDate) : new Date();
    DateTimePickerAndroid.open({
      value: valid ? (mode === 'date' ? keyToDate(value) : timeToDate(value)) : fallback,
      mode,
      // The classic dialog: the Material 3 one needs the app theme to inherit
      // Theme.Material3 (ours is AppCompat) and closed the app on opening.
      is24Hour: true,
      // Monday first, like the rest of the app.
      firstDayOfWeek: 1,
      ...(mode === 'date' && minimumDate && DATE_PATTERN.test(minimumDate) && { minimumDate: keyToDate(minimumDate) }),
      ...(mode === 'date' && maximumDate && DATE_PATTERN.test(maximumDate) && { maximumDate: keyToDate(maximumDate) }),
      onValueChange: (_event, date) => onChange(mode === 'date' ? dateToKey(date) : dateToTime(date)),
    });
  }

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().socle.hints.dateField(label, shown)}
        onPress={open}
        style={[
          styles.field,
          { borderColor: invalid ? theme.colors.danger : theme.colors.borderHairline, borderRadius: theme.rounded.md },
        ]}
      >
        <Icon name={mode === 'date' ? 'calendar' : 'timer'} size={18} color={theme.colors.inkSecondary} />
        <Text
          style={[styles.value, { color: shown ? theme.colors.inkPrimary : theme.colors.inkDisabled }]}
          numberOfLines={1}
        >
          {shown || placeholder || (mode === 'date' ? L().socle.date.pickDate : L().socle.date.pickTime)}
        </Text>
        {optional && value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Effacer : ${label}`}
            hitSlop={10}
            onPress={() => onChange('')}
          >
            <Icon name="close" size={18} color={theme.colors.inkSecondary} />
          </Pressable>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 16 },
  label: { fontSize: 13, marginBottom: 4 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 46,
  },
  value: { flex: 1, fontSize: 15 },
});
