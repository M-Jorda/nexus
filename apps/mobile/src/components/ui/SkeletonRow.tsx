import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';

// No animation library exists in this codebase — RN's built-in Animated API
// is sufficient for a simple pulsing opacity loop, no need for
// react-native-reanimated for this one effect.
export function SkeletonRow() {
  const theme = useTheme();
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 800, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <View style={[styles.row, { borderRadius: theme.rounded.md, borderBottomColor: theme.colors.borderHairline }]}>
      <Animated.View style={[styles.chip, { opacity, backgroundColor: theme.colors.surfaceOverlay }]} />
      <View style={styles.content}>
        <Animated.View style={[styles.line, styles.lineWide, { opacity, backgroundColor: theme.colors.surfaceOverlay }]} />
        <Animated.View style={[styles.line, styles.lineNarrow, { opacity, backgroundColor: theme.colors.surfaceOverlay }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
  },
  chip: {
    width: 56,
    height: 20,
    borderRadius: 9999,
  },
  content: {
    flex: 1,
  },
  line: {
    height: 12,
    borderRadius: 6,
    marginBottom: 6,
  },
  lineWide: {
    width: '66%',
  },
  lineNarrow: {
    width: '25%',
    marginBottom: 0,
  },
});
