import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import {
  EVENT_PLACE_MAX,
  eventHasExtras,
  eventTimesFromForm,
  isoWeekday,
  normalizePlace,
  type CalendarKind,
  type CreateEventRequest,
  type Event,
  type EventAutoRule,
  type EventCategory,
  type EventRecurrence,
} from '@nexus/types';
import { useCreateEvent, useDeleteEvent, useUpdateEvent } from '../../hooks/useEvents';
import { useMentionTracking } from '../../hooks/usePeople';
import { MentionPicker } from '../people/MentionPicker';
import { DateField } from '../ui/DateField';
import { DismissKeyboardView } from '../ui/DismissKeyboardView';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Mel, 2026-09-27 — the calendar's rules on the form.
// Read when shown, in the language in use.
const KIND_VALUES: CalendarKind[] = ['event', 'task', 'workout', 'birthday', 'deadline', 'absence'];
const kinds = () => KIND_VALUES.map((value) => ({ value, label: L().calendrier.kinds[value] }));
const recurrences = (): Array<{ value: EventRecurrence | null; label: string }> =>
  ([null, 'weekly', 'monthly', 'yearly'] as const).map((value) => ({
    value,
    label: L().calendrier.recurrences[value ?? 'none'],
  }));
const priorities = () => L().calendrier.priorities.map((label, value) => ({ value, label }));
const autoRules = (): Array<{ value: EventAutoRule | null; label: string }> =>
  ([null, 'workout', 'steps', 'weighIn', 'meals', 'examen'] as const).map((value) => ({
    value,
    label: L().calendrier.autoRules[value ?? 'none'],
  }));

function Chips<T>({
  options,
  isSelected,
  onPress,
  label,
}: {
  options: Array<{ key: string; label: string; value: T; color?: string }>;
  isSelected: (value: T) => boolean;
  onPress: (value: T) => void;
  label: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.chips} accessibilityLabel={label} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = isSelected(option.value);
        return (
          <Pressable
            key={option.key}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            onPress={() => onPress(option.value)}
            style={[
              styles.chip,
              { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.full },
              selected && { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
            ]}
          >
            {option.color ? <View style={[styles.chipDot, { backgroundColor: option.color }]} /> : null}
            <Text style={{ color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary, fontSize: 13 }}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Story 32.2: "Plus d'options" stays as Mel left it until the app closes.
let optionsOpenInSession = false;

// Story 7.4 AC5: event creation has no offline queue yet (that's Epic 10 /
// WatermelonDB, not built). A failed request (e.g. no network) just surfaces
// a clear Alert and leaves the form open so the user can retry — same shape
// as ManualEntryForm/QuantitySheet in the Nutrition module.
export function EventFormModal({
  open,
  defaultDate,
  event,
  categories = [],
  onClose,
}: {
  open: boolean;
  defaultDate: string;
  categories?: EventCategory[];
  // When set, the modal edits this event instead of creating a new one —
  // same component (single-form edit/create split) rather than a second
  // copy-pasted component.
  event?: Event | null;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [description, setDescription] = useState('');
  const [allDay, setAllDay] = useState(true);
  const [kind, setKind] = useState<CalendarKind>('event');
  const [endDate, setEndDate] = useState('');
  const [recurrence, setRecurrence] = useState<EventRecurrence | null>(null);
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([]);
  const [recurrenceUntil, setRecurrenceUntil] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [priority, setPriority] = useState(0);
  const [autoRule, setAutoRule] = useState<EventAutoRule | null>(null);
  const [remindDaysBefore, setRemindDaysBefore] = useState('');
  const [place, setPlace] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const createEvent = useCreateEvent();
  const updateEvent = useUpdateEvent();
  const deleteEvent = useDeleteEvent();
  const mentions = useMentionTracking('event');
  const isEditing = event != null;
  const mutation = isEditing ? updateEvent : createEvent;

  useEffect(() => {
    if (!open) {
      return;
    }
    setTitle(event?.title ?? '');
    setDate(event?.date ?? defaultDate);
    setStartTime(event?.startTime ?? '');
    setEndTime(event?.endTime ?? '');
    setDescription(event?.description ?? '');
    // Mel: no time given → the whole day.
    setAllDay(event?.allDay ?? true);
    setKind(event?.kind ?? 'event');
    setEndDate(event?.endDate ?? '');
    setRecurrence(event?.recurrence ?? null);
    setRecurrenceDays(event?.recurrenceDays ?? []);
    setRecurrenceUntil(event?.recurrenceUntil ?? '');
    setCategoryId(event?.categoryId ?? null);
    setPriority(event?.priority ?? 0);
    setAutoRule(event?.autoRule ?? null);
    setRemindDaysBefore(event?.remindDaysBefore != null ? String(event.remindDaysBefore) : '');
    setPlace(event?.place ?? '');
    // Opens as left this session; an event that already uses an option opens it.
    setOptionsOpen(optionsOpenInSession || eventHasExtras(event ?? null));
    mentions.reset();
  }, [open, defaultDate, event]);

  const trimmedTitle = title.trim();
  const trimmedStart = startTime.trim();
  const trimmedEnd = endTime.trim();
  const isDateValid = DATE_PATTERN.test(date);
  const isStartTimeValid = allDay || trimmedStart.length === 0 || TIME_PATTERN.test(trimmedStart);
  const isEndTimeValid = allDay || trimmedEnd.length === 0 || TIME_PATTERN.test(trimmedEnd);
  const isRangeValid = allDay || trimmedStart.length === 0 || trimmedEnd.length === 0 || trimmedStart < trimmedEnd;
  const showDateError = date.trim().length > 0 && !isDateValid;
  const showTimeError = (trimmedStart.length > 0 && !isStartTimeValid) || (trimmedEnd.length > 0 && !isEndTimeValid);
  const showRangeError = isStartTimeValid && isEndTimeValid && !isRangeValid;
  const trimmedEndDate = endDate.trim();
  const trimmedUntil = recurrenceUntil.trim();
  const isEndDateValid = trimmedEndDate.length === 0 || (DATE_PATTERN.test(trimmedEndDate) && trimmedEndDate >= date);
  const isUntilValid = trimmedUntil.length === 0 || (DATE_PATTERN.test(trimmedUntil) && trimmedUntil >= date);
  const remind = remindDaysBefore.trim() === '' ? null : Number(remindDaysBefore);
  const isRemindValid = remind === null || (Number.isInteger(remind) && remind >= 0 && remind <= 60);

  // Choosing a type while creating fills what it usually means.
  function onKind(next: CalendarKind): void {
    setKind(next);
    if (isEditing) return;
    const named = (prefix: string) =>
      categories.find((category) => category.name.toLowerCase().startsWith(prefix))?.id ?? null;
    if (next === 'workout') {
      setAutoRule('workout');
      setCategoryId((current) => current ?? named('sport'));
      if (recurrence === null && DATE_PATTERN.test(date)) {
        setRecurrence('weekly');
        setRecurrenceDays([isoWeekday(date)]);
      }
    } else if (next === 'birthday') {
      setRecurrence('yearly');
      setCategoryId((current) => current ?? named('anniv'));
    }
  }
  // A mistake hidden in the folded part must show: the section opens by itself.
  const optionsInvalid = !isEndDateValid || !isUntilValid || !isRemindValid || !isRangeValid || !isEndTimeValid;
  const showOptions = optionsOpen || optionsInvalid;
  function toggleOptions(): void {
    optionsOpenInSession = !showOptions;
    setOptionsOpen(!showOptions);
  }
  const canSubmit =
    !mutation.isPending &&
    trimmedTitle.length > 0 &&
    isDateValid &&
    isStartTimeValid &&
    isEndTimeValid &&
    isRangeValid &&
    isEndDateValid &&
    isUntilValid &&
    isRemindValid;

  async function onSubmit(): Promise<void> {
    if (!canSubmit) {
      return;
    }
    const times = eventTimesFromForm({ allDay, start: trimmedStart, end: trimmedEnd });
    const input: CreateEventRequest = {
      title: trimmedTitle,
      date,
      startTime: times.startTime,
      endTime: times.endTime,
      description: description.trim() || null,
      // No time given → the whole day.
      allDay: times.allDay,
      kind,
      endDate: trimmedEndDate && trimmedEndDate > date ? trimmedEndDate : null,
      recurrence,
      recurrenceDays: recurrence === 'weekly' ? recurrenceDays : [],
      recurrenceUntil: recurrence ? trimmedUntil || null : null,
      priority,
      autoRule,
      remindDaysBefore: remind,
      categoryId,
      place: normalizePlace(place),
    };
    try {
      if (isEditing) {
        await updateEvent.mutateAsync({ id: event.id, ...input });
        mentions.createMentionsFor(event.id, description);
      } else {
        const created = await createEvent.mutateAsync(input);
        mentions.createMentionsFor(created.id, description);
      }
      onClose();
    } catch {
      Alert.alert(L().common.error, isEditing ? L().calendrier.form.editFailed : L().calendrier.form.createFailed);
    }
  }

  // Review addition: tapping an event used to do nothing at all — deleting
  // only lived behind a long-press Alert menu on the calendar list. Editing
  // and deleting now both live on this same form (open via a single tap),
  // matching every other entry type's unified interaction model.
  function onDelete(): void {
    if (!event || deleteEvent.isPending) {
      return;
    }
    Alert.alert(L().calendrier.form.deleteTitle, L().common.irreversible, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () => {
          deleteEvent.mutate(event.id, {
            onSuccess: onClose,
            onError: () => {
              Alert.alert(L().common.error, L().common.deleteFailed);
            },
          });
        },
      },
    ]);
  }

  return (
    <KeyboardModal transparent animationType="slide" visible={open} onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]} onPress={onClose} />
      <KeyboardSheet
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            borderTopLeftRadius: theme.rounded.lg,
            borderTopRightRadius: theme.rounded.lg,
          },
        ]}
      >
        <ScrollView keyboardShouldPersistTaps="handled">
          <DismissKeyboardView>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
              {isEditing ? L().calendrier.form.editTitle : L().calendrier.form.newTitle}
            </Text>

            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().calendrier.form.title}</Text>
            <TextField
              value={title}
              onChangeText={setTitle}
              maxLength={200}
              style={[
                styles.input,
                {
                  borderColor: theme.colors.borderHairline,
                  borderRadius: theme.rounded.md,
                  color: theme.colors.inkPrimary,
                },
              ]}
              autoFocus
            />

            <DateField label={L().calendrier.form.date} value={date} onChange={setDate} invalid={showDateError} />
            {showDateError ? (
              <Text style={[styles.errorText, { color: theme.colors.danger }]}>{L().calendrier.form.chooseDate}</Text>
            ) : null}

            <View style={styles.allDayRow}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().calendrier.form.allDay}</Text>
              <Switch value={allDay} onValueChange={setAllDay} />
            </View>

            {allDay ? null : (
              <>
                <View style={styles.row}>
                  <View style={styles.flex1}>
                    <DateField
                      label={L().calendrier.form.start}
                      mode="time"
                      value={startTime}
                      onChange={setStartTime}
                      invalid={showTimeError}
                    />
                  </View>
                </View>
                {showTimeError ? (
                  <Text style={[styles.errorText, { color: theme.colors.danger }]}>
                    {L().calendrier.form.validTime}
                  </Text>
                ) : null}
                {showRangeError ? (
                  <Text style={[styles.errorText, { color: theme.colors.danger }]}>{L().calendrier.form.endAfter}</Text>
                ) : null}
              </>
            )}

            {optionsInvalid ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showOptions }}
                accessibilityLabel={showOptions ? L().calendrier.form.lessOptions : L().calendrier.form.moreOptions}
                onPress={toggleOptions}
                style={styles.moreButton}
              >
                <Text style={[styles.moreText, { color: theme.colors.accent }]}>
                  {showOptions ? L().calendrier.form.lessOptions : L().calendrier.form.moreOptions}
                </Text>
              </Pressable>
            )}

            {showOptions ? (
              <>
                <Chips
                  label={L().calendrier.form.type}
                  options={kinds().map((option) => ({ key: option.value, label: option.label, value: option.value }))}
                  isSelected={(value) => value === kind}
                  onPress={onKind}
                />

                {categories.length > 0 ? (
                  <>
                    <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                      {L().calendrier.form.domain}
                    </Text>
                    <Chips
                      label={L().calendrier.form.domain}
                      options={[
                        { key: 'none', label: L().calendrier.form.none, value: null as string | null },
                        ...categories.map((category) => ({
                          key: category.id,
                          label: category.name,
                          value: category.id as string | null,
                          color: category.color,
                        })),
                      ]}
                      isSelected={(value) => value === categoryId}
                      onPress={setCategoryId}
                    />
                  </>
                ) : null}

                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().calendrier.form.place}</Text>
                <TextField
                  value={place}
                  onChangeText={setPlace}
                  maxLength={EVENT_PLACE_MAX}
                  placeholder={L().calendrier.form.placePlaceholder}
                  placeholderTextColor={theme.colors.inkDisabled}
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderHairline,
                      borderRadius: theme.rounded.md,
                      color: theme.colors.inkPrimary,
                    },
                  ]}
                />

                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().calendrier.form.repeat}</Text>
                <Chips
                  label={L().calendrier.form.repeat}
                  options={recurrences().map((option) => ({
                    key: String(option.value),
                    label: option.label,
                    value: option.value,
                  }))}
                  isSelected={(value) => value === recurrence}
                  onPress={(value) => {
                    setRecurrence(value);
                    if (value === 'weekly' && recurrenceDays.length === 0 && DATE_PATTERN.test(date)) {
                      setRecurrenceDays([isoWeekday(date)]);
                    }
                  }}
                />
                {recurrence === 'weekly' ? (
                  <Chips
                    label={L().calendrier.form.days}
                    options={L().common.weekdayLetters.map((letter, index) => ({
                      key: String(index),
                      label: letter,
                      value: index + 1,
                    }))}
                    isSelected={(value) => recurrenceDays.includes(value)}
                    onPress={(value) =>
                      setRecurrenceDays((days) =>
                        days.includes(value)
                          ? days.filter((day) => day !== value)
                          : [...days, value].sort((a, b) => a - b),
                      )
                    }
                  />
                ) : null}
                {recurrence ? (
                  <>
                    <DateField
                      label={L().calendrier.form.repeatEnd}
                      value={recurrenceUntil}
                      onChange={setRecurrenceUntil}
                      optional
                      invalid={!isUntilValid}
                      placeholder={L().calendrier.form.noEnd}
                      minimumDate={date}
                    />
                  </>
                ) : null}

                <DateField
                  label={L().calendrier.form.until}
                  value={endDate}
                  onChange={setEndDate}
                  optional
                  invalid={!isEndDateValid}
                  placeholder={L().calendrier.form.oneDay}
                  minimumDate={date}
                />
                {!isEndDateValid ? (
                  <Text style={[styles.errorText, { color: theme.colors.danger }]}>
                    {L().calendrier.form.notBefore}
                  </Text>
                ) : null}

                {allDay ? null : (
                  <View style={styles.row}>
                    <View style={styles.flex1}>
                      <DateField
                        label={L().calendrier.form.end}
                        mode="time"
                        value={endTime}
                        onChange={setEndTime}
                        optional
                        invalid={showTimeError}
                      />
                    </View>
                  </View>
                )}
                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                  {L().calendrier.form.importance}
                </Text>
                <Chips
                  label={L().calendrier.form.importance}
                  options={priorities().map((option) => ({
                    key: String(option.value),
                    label: option.label,
                    value: option.value,
                  }))}
                  isSelected={(value) => value === priority}
                  onPress={setPriority}
                />

                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                  {L().calendrier.form.validated}
                </Text>
                <Chips
                  label={L().calendrier.form.validation}
                  options={autoRules().map((option) => ({
                    key: String(option.value),
                    label: option.label,
                    value: option.value,
                  }))}
                  isSelected={(value) => value === autoRule}
                  onPress={setAutoRule}
                />

                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                  {L().calendrier.form.reminders}
                </Text>
                <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
                  {L().calendrier.form.remindersHint}
                </Text>
                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().calendrier.form.remind}</Text>
                <TextField
                  value={remindDaysBefore}
                  onChangeText={setRemindDaysBefore}
                  placeholder="3"
                  placeholderTextColor={theme.colors.inkDisabled}
                  keyboardType="number-pad"
                  maxLength={2}
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderHairline,
                      borderRadius: theme.rounded.md,
                      color: theme.colors.inkPrimary,
                    },
                    !isRemindValid && { borderColor: theme.colors.danger },
                  ]}
                />

                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                  {L().calendrier.form.description}
                </Text>
                <MentionPicker
                  value={description}
                  onChangeText={setDescription}
                  onMention={mentions.onMention}
                  multiline
                  maxLength={2000}
                  style={[
                    styles.input,
                    styles.textarea,
                    {
                      borderColor: theme.colors.borderHairline,
                      borderRadius: theme.rounded.md,
                      color: theme.colors.inkPrimary,
                    },
                  ]}
                />
              </>
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={!canSubmit}
              style={[
                styles.saveButton,
                { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
                !canSubmit && styles.saveButtonDisabled,
              ]}
              onPress={onSubmit}
            >
              <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
                {mutation.isPending ? L().common.saving : isEditing ? L().common.save : L().calendrier.form.create}
              </Text>
            </Pressable>

            {isEditing ? (
              <Pressable
                accessibilityRole="button"
                disabled={deleteEvent.isPending}
                style={[styles.deleteButton, { borderRadius: theme.rounded.md }]}
                onPress={onDelete}
              >
                <Text style={[styles.deleteButtonText, { color: theme.colors.danger }]}>
                  {deleteEvent.isPending ? L().common.deleting : L().common.delete}
                </Text>
              </Pressable>
            ) : null}
          </DismissKeyboardView>
        </ScrollView>
      </KeyboardSheet>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  sheet: {
    padding: 24,
    paddingBottom: 40,
    maxHeight: '90%',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 36,
  },
  chipDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 16,
  },
  textarea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  hint: {
    fontSize: 12,
    marginBottom: 8,
  },
  moreButton: {
    minHeight: 44,
    justifyContent: 'center',
    marginBottom: 8,
  },
  moreText: {
    fontSize: 14,
    fontWeight: '500',
  },
  errorText: {
    fontSize: 12,
    marginTop: -12,
    marginBottom: 16,
  },
  allDayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    gap: 16,
  },
  flex1: {
    flex: 1,
  },
  saveButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    fontWeight: '500',
  },
  deleteButton: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  deleteButtonText: {
    fontWeight: '500',
  },
});
