import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { formatDurationInput, parseDurationInput } from '../../lib/training-format';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const REST_PRESETS = [0, 30, 60, 90, 120, 180];

// A rest duration: presets, or any duration typed like a set's ("130" →
// 1:30), up to 60 min. 0 / "Aucun" is passed as null — unless `unsetLabel`
// is given (Mel, 2026-11-11, a session's rests): then a first chip with it
// stands for null (not set here), and "Aucun" is 0.
// Mel, 2026-11-11 — « le menu doit tenir sur l'écran »: small chips on one
// line; the field for another duration only once « Autre » is touched (it
// shows the duration when it is not a preset).
export function RestChoice({
  label,
  current,
  onChoose,
  unsetLabel,
}: {
  label: string;
  current: number | null;
  onChoose: (seconds: number | null) => void;
  unsetLabel?: string;
}) {
  const theme = useTheme();
  const value = current ?? (unsetLabel ? -1 : 0);
  const zero = unsetLabel ? 0 : null;
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const isCustom = value > 0 && !REST_PRESETS.includes(value);

  function applyCustom(): void {
    const seconds = parseDurationInput(customText);
    if (seconds === undefined || seconds === null || seconds > 3_600) {
      setCustomError(L().sport.rest.impossible);
      return;
    }
    setCustomText('');
    setCustomError(null);
    setCustomOpen(false);
    onChoose(seconds === 0 ? zero : seconds);
  }

  const chip = (key: string, selected: boolean, text: string, accessibilityLabel: string, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      style={[
        styles.preset,
        { borderColor: selected ? theme.colors.accent : theme.colors.borderHairline },
        selected && { backgroundColor: theme.colors.accent },
      ]}
      onPress={onPress}
    >
      <Text
        numberOfLines={1}
        style={[styles.presetText, { color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary }]}
      >
        {text}
      </Text>
    </Pressable>
  );

  return (
    <>
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{label}</Text>
      <View style={styles.presets}>
        {unsetLabel ? chip('unset', current === null, unsetLabel, unsetLabel, () => onChoose(null)) : null}
        {REST_PRESETS.map((seconds) =>
          chip(
            String(seconds),
            seconds === value,
            seconds === 0 ? L().sport.rest.noneShort : formatDurationInput(seconds),
            seconds === 0 ? L().sport.rest.none : L().sport.rest.of(formatDurationInput(seconds)),
            () => onChoose(seconds === 0 ? zero : seconds),
          ),
        )}
        {chip(
          'other',
          isCustom || customOpen,
          isCustom ? formatDurationInput(value) : L().sport.rest.otherShort,
          L().sport.rest.other,
          () => setCustomOpen((open) => !open),
        )}
      </View>
      {customOpen ? (
        <View style={styles.custom}>
          <TextField
            accessibilityLabel={L().sport.rest.other}
            value={customText}
            onChangeText={(text) => {
              setCustomText(text);
              setCustomError(null);
            }}
            placeholder={L().sport.rest.otherPlaceholder}
            placeholderTextColor={theme.colors.inkDisabled}
            keyboardType="number-pad"
            returnKeyType="done"
            autoFocus
            onSubmitEditing={applyCustom}
            style={[styles.customInput, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
          />
          <Pressable accessibilityRole="button" style={styles.customApply} onPress={applyCustom}>
            <Text style={[styles.okText, { color: theme.colors.accentText }]}>OK</Text>
          </Pressable>
        </View>
      ) : null}
      {customError ? (
        <Text accessibilityLiveRegion="polite" style={[styles.customError, { color: theme.colors.danger }]}>
          {customError}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  presets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  preset: {
    minWidth: 38,
    minHeight: 36,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  presetText: {
    fontSize: 13,
    fontWeight: '500',
  },
  custom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  customInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  customApply: {
    minHeight: 44,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  okText: {
    fontSize: 16,
    fontWeight: '600',
  },
  customError: {
    fontSize: 13,
  },
});
