import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';

export function EntryRow({
  leading,
  trailing,
  aside,
  children,
  onPress,
  onLongPress,
  height = 56,
}: {
  leading?: ReactNode;
  trailing?: ReactNode;
  // Story 15.6: controls of their own (e.g. "Refaire") placed beside the row
  // button, not inside it — nested buttons are unreachable with TalkBack.
  aside?: ReactNode;
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  // UX-DR6: HabitRow "extends EntryRow" at 64px instead of the base 56px.
  height?: number;
}) {
  const theme = useTheme();

  if (aside) {
    return (
      <View
        style={[styles.row, styles.withAside, { minHeight: height, borderBottomColor: theme.colors.borderHairline }]}
      >
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.main,
            { borderRadius: theme.rounded.md },
            pressed && { backgroundColor: theme.colors.surfaceOverlay },
          ]}
          onPress={onPress}
          onLongPress={onLongPress}
        >
          {leading ? <View style={styles.leading}>{leading}</View> : null}
          <View style={styles.content}>{children}</View>
          {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
        </Pressable>
        <View style={styles.trailing}>{aside}</View>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        { minHeight: height, borderRadius: theme.rounded.md, borderBottomColor: theme.colors.borderHairline },
        pressed && { backgroundColor: theme.colors.surfaceOverlay },
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
    >
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.content}>{children}</View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
  },
  withAside: {
    paddingHorizontal: 0,
    paddingRight: 8,
  },
  main: {
    flex: 1,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 8,
  },
  leading: {
    flexShrink: 0,
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
  trailing: {
    flexShrink: 0,
  },
});
