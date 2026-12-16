import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import type { AppearancePref } from '../../lib/appearance-prefs';
import { useAppearanceStore } from '../../store/appearance.store';
import { refreshCaptureWidget } from '../../widgets/capture-widget/widget-task-handler';
import { refreshCalendarWidget } from '../../widgets/calendar-widget/widget-task-handler';
import { refreshNutritionWidget } from '../../widgets/nutrition-widget/widget-task-handler';
import { L } from '../../i18n';

// Quick successive taps: only the latest choice may re-render the widgets.
let chooseSeq = 0;

const OPTIONS = (): Array<{ value: AppearancePref; label: string }> =>
  (['dark', 'light', 'system'] as const).map((value) => ({ value, label: L().socle.settings.theme[value] }));

// Réglages → Apparence (DL-V2-21). Applies instantly app-wide (native
// Appearance override), persists locally, and re-renders the home-screen
// widgets so they switch palette too.
export function AppearanceSection() {
  const theme = useTheme();
  const selected = useAppearanceStore((state) => state.pref);
  const choosePref = useAppearanceStore((state) => state.choose);

  async function choose(pref: AppearancePref): Promise<void> {
    const seq = ++chooseSeq;
    await choosePref(pref);
    if (seq !== chooseSeq) return;
    void refreshCaptureWidget(pref).catch(() => undefined);
    void refreshCalendarWidget(pref).catch(() => undefined);
    void refreshNutritionWidget(pref).catch(() => undefined);
  }

  return (
    <View style={styles.section}>
      <View
        accessibilityRole="radiogroup"
        style={[
          styles.group,
          {
            backgroundColor: theme.colors.surfaceRaised,
            borderColor: theme.colors.borderHairline,
            borderRadius: theme.rounded.md,
          },
        ]}
      >
        {OPTIONS().map((option, index) => {
          const checked = selected === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              accessibilityLabel={option.label}
              style={({ pressed }) => [
                styles.row,
                index > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.borderHairline },
                pressed && styles.pressed,
              ]}
              onPress={() => void choose(option.value)}
            >
              <Text style={[styles.label, { color: theme.colors.inkPrimary }, checked && styles.labelChecked]}>
                {option.label}
              </Text>
              {checked ? <Icon name="check" size={20} color={theme.colors.accentText} /> : null}
            </Pressable>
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
    minHeight: 48,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pressed: {
    opacity: 0.7,
  },
  label: {
    fontSize: 15,
  },
  labelChecked: {
    fontWeight: '600',
  },
});
