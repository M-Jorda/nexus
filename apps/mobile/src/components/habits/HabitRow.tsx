import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Habit } from '@nexus/types';
import { EntryRow } from '../ui/EntryRow';
import { useTheme } from '../../theme/useTheme';
import { readableInkOn } from '../../theme/tokens';
import { Icon } from '../ui/Icon';

export function HabitRow({
  habit,
  onPress,
  onToggle,
}: {
  habit: Habit;
  onPress: () => void;
  onToggle: () => void;
}) {
  const theme = useTheme();

  function handleToggle(): void {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onToggle();
  }

  return (
    <EntryRow
      height={64}
      onPress={onPress}
      leading={<View style={[styles.dot, { backgroundColor: habit.colour, borderRadius: theme.rounded.xs }]} />}
      trailing={
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: habit.completedToday }}
          accessibilityLabel={habit.completedToday ? 'Marquer comme non fait' : 'Marquer comme fait'}
          hitSlop={8}
          style={[
            styles.checkCircle,
            { borderRadius: theme.rounded.xl },
            habit.completedToday
              ? { backgroundColor: habit.colour, borderColor: habit.colour }
              : { borderColor: theme.colors.borderHairline, backgroundColor: 'transparent' },
          ]}
          onPress={handleToggle}
        >
          {habit.completedToday ? (
            <Icon name="check" size={20} strokeWidth={3} color={readableInkOn(habit.colour)} />
          ) : null}
        </Pressable>
      }
    >
      <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
        {habit.name}
      </Text>
      <Text style={[styles.streak, { color: theme.colors.inkSecondary }]}>
        {habit.streak} jour{habit.streak === 1 ? '' : 's'} de suite
      </Text>
    </EntryRow>
  );
}

const styles = StyleSheet.create({
  dot: {
    width: 12,
    height: 12,
  },
  name: {
    fontSize: 15,
  },
  streak: {
    fontSize: 12,
    marginTop: 2,
  },
  checkCircle: {
    width: 40,
    height: 40,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
