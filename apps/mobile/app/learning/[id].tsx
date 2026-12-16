import { useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useLesson } from '../../src/hooks/useLearning';
import { LessonView } from '../../src/components/learning/LessonView';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Mel, 2026-09-28 — a past lesson; with `full`, its long explanation (2026-09-30).
export default function LessonScreen() {
  const theme = useTheme();
  const { id, full } = useLocalSearchParams<{ id: string; full?: string }>();
  const { data: lesson, isLoading, isError } = useLesson(id ?? '');
  const scroll = useRef<ScrollView>(null);
  if (isLoading) return null;
  if (isError || !lesson) {
    return (
      <View style={styles.center}>
        <Text style={{ color: theme.colors.inkSecondary }}>{L().savoir.more.notFound}</Text>
      </View>
    );
  }
  return (
    <ScrollView
      ref={scroll}
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
    >
      <Stack.Screen options={{ title: full ? L().savoir.more.explanation : L().savoir.more.lesson }} />
      <LessonView
        lesson={lesson}
        full={full === '1'}
        onStepChange={() => scroll.current?.scrollTo({ y: 0, animated: true })}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
