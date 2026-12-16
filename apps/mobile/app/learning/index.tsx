import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useLearningToday, useLessonStreak, useLessons, usePrepareLesson } from '../../src/hooks/useLearning';
import { Icon } from '../../src/components/ui/Icon';
import { LessonView } from '../../src/components/learning/LessonView';
import { localDayKey } from '../../src/lib/void-day';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

const PREPARE_RECHECK_MS = 60_000;

// Mel, 2026-09-28 — the evening tech lesson: tonight's, the progress, the
// Sunday quiz and the past lessons. Mel, 2026-10-05 — the day's lessons are
// written the evening before (there from the morning, offline too), and the
// evenings in a row lead the screen.
export default function LearningScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useLearningToday();
  const { data: lessons } = useLessons();
  const prepare = usePrepareLesson();
  const streak = useLessonStreak();
  const [preparing, setPreparing] = useState(false);
  const scroll = useRef<ScrollView>(null);
  // Where the lesson's cards start: a new card is brought into view there.
  const lessonY = useRef(0);

  useEffect(() => {
    if (!preparing) return undefined;
    const timer = setTimeout(() => {
      setPreparing(false);
      void queryClient.invalidateQueries({ queryKey: ['learning'] });
    }, PREPARE_RECHECK_MS);
    return () => clearTimeout(timer);
  }, [preparing, queryClient]);

  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };

  if (isLoading) return null;
  if (isError || !data) {
    return (
      <View style={styles.center}>
        <Text style={[styles.text, soft]}>{L().savoir.lessons.needsPc}</Text>
        <Pressable accessibilityRole="button" onPress={() => void refetch()}>
          <Text style={[styles.link, { color: theme.colors.accentText }]}>{L().common.retry}</Text>
        </Pressable>
      </View>
    );
  }

  const prepareButton = (
    <Pressable
      accessibilityRole="button"
      disabled={preparing || prepare.isPending}
      style={[
        styles.secondary,
        { borderColor: theme.colors.accent },
        (preparing || prepare.isPending) && styles.disabled,
      ]}
      onPress={() => prepare.mutate(undefined, { onSuccess: () => setPreparing(true) })}
    >
      <Text style={[styles.secondaryText, { color: theme.colors.accentText }]}>
        {preparing
          ? L().savoir.lessons.preparing
          : data.isToday
            ? L().savoir.lessons.prepareNext
            : L().savoir.lessons.prepareNow}
      </Text>
    </Pressable>
  );
  const others = (lessons ?? []).filter((lesson) => lesson.id !== data.lesson?.id);
  // Mel, 2026-10-02 — two lessons a day: how many are finished (tagged); a
  // lesson tagged known is replaced and doesn't count.
  const ofToday = (lessons ?? []).filter((lesson) => lesson.date === localDayKey() && lesson.familiarity !== 'known');
  const finishedToday = ofToday.filter((lesson) => lesson.familiarity !== null).length;
  const perDay = ofToday.length + (data.remainingToday ?? 0);
  const nextMissing = data.isToday && (data.remainingToday ?? 0) > 0 && data.lesson?.familiarity != null;

  return (
    <ScrollView
      ref={scroll}
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
    >
      {streak > 0 ? (
        <View style={[styles.streak, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <Icon name="flame" size={18} color={theme.colors.accentText} />
          <Text style={[styles.streakText, ink]}>{L().savoir.lessons.streak(streak)}</Text>
        </View>
      ) : null}
      <Text style={[styles.progress, soft]}>
        {L().savoir.lessons.progress(
          data.progress.learning,
          data.progress.validated,
          data.progress.acquired,
          data.progress.total,
        )}
      </Text>
      {ofToday.length > 0 ? (
        <Text style={[styles.today, ink]}>{L().savoir.lessons.today(finishedToday, perDay)}</Text>
      ) : null}

      {data.quiz && !data.quiz.completed ? (
        <Pressable
          accessibilityRole="button"
          style={[styles.primary, { backgroundColor: theme.colors.accent }]}
          onPress={() => router.push('/learning/quiz')}
        >
          <Text style={[styles.primaryText, { color: theme.colors.accentForeground }]}>
            {L().savoir.labels.weekQuiz(data.quiz.questionCount)}
          </Text>
        </Pressable>
      ) : null}

      {!data.lesson ? (
        <View style={styles.block}>
          <Text style={[styles.text, ink]}>{L().savoir.lessons.firstNotWritten}</Text>
          {prepareButton}
        </View>
      ) : (
        <>
          {!data.isToday ? (
            <View style={[styles.banner, { backgroundColor: theme.colors.surfaceOverlay }]}>
              <Text style={[styles.text, soft]}>{L().savoir.lessons.previousShown}</Text>
              {prepareButton}
            </View>
          ) : nextMissing ? (
            <View style={[styles.banner, { backgroundColor: theme.colors.surfaceOverlay }]}>
              <Text style={[styles.text, soft]}>{L().savoir.lessons.doneNextNotWritten}</Text>
              {prepareButton}
            </View>
          ) : null}
          <View onLayout={(event) => (lessonY.current = event.nativeEvent.layout.y)}>
            <LessonView
              key={data.lesson.id}
              lesson={data.lesson}
              onStepChange={() => scroll.current?.scrollTo({ y: Math.max(0, lessonY.current - 8), animated: true })}
            />
          </View>
        </>
      )}

      {others.length > 0 ? (
        <View style={styles.block}>
          <Text style={[styles.section, soft]}>{L().savoir.lessons.previous}</Text>
          {others.map((lesson) => (
            <Pressable
              key={lesson.id}
              accessibilityRole="button"
              style={[styles.row, { borderBottomColor: theme.colors.borderHairline }]}
              onPress={() => router.push({ pathname: '/learning/[id]', params: { id: lesson.id } })}
            >
              <Text style={[styles.rowTitle, ink]} numberOfLines={1}>
                {lesson.title}
              </Text>
              <Text style={[styles.rowMeta, soft]}>
                {lesson.date.split('-').reverse().join('/')} · {lesson.conceptTitle}
                {lesson.readAt ? ' · lue' : ''}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  text: { fontSize: 15, lineHeight: 22 },
  link: { fontSize: 15, fontWeight: '600' },
  progress: { fontSize: 13 },
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  streakText: { fontSize: 14, fontWeight: '700' },
  today: { fontSize: 14, fontWeight: '700' },
  primary: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '700' },
  secondary: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  secondaryText: { fontSize: 14, fontWeight: '600' },
  disabled: { opacity: 0.6 },
  banner: { borderRadius: 12, padding: 12 },
  block: { gap: 4 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginBottom: 4 },
  row: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowMeta: { fontSize: 12, marginTop: 2 },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
