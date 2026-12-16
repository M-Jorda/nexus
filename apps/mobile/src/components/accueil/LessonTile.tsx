import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { FLASH_HOUR, useFlashQuestion, useLearningToday, useLessonStreak } from '../../hooks/useLearning';
import { useHasPc } from '../../hooks/useMemoire';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { Tile } from './Tile';
import { L } from '../../i18n';

// Mel, 2026-09-28 — the evening tech lesson on Accueil: tonight's title and
// reading time, or the Sunday quiz when it's waiting. Mel, 2026-10-05 — from
// 13:00 the flash question of the day until it's answered, and the evenings
// in a row.
export function LessonTile() {
  const theme = useTheme();
  const router = useRouter();
  const hasPc = useHasPc();
  const { data } = useLearningToday();
  const { data: flash } = useFlashQuestion();
  const streak = useLessonStreak();
  if (!hasPc) return null;

  const quizWaiting = data?.quiz && !data.quiz.completed;
  const flashWaiting = !quizWaiting && flash && flash.picked === null && new Date().getHours() >= FLASH_HOUR;
  const lesson = data?.lesson ?? null;
  const headline = quizWaiting
    ? L().accueil.lesson.quiz(data!.quiz!.questionCount)
    : flashWaiting
      ? flash.question.en.question
      : lesson
        ? lesson.en.title
        : L().accueil.lesson.preparing;
  const detail = quizWaiting
    ? L().accueil.lesson.quizReady
    : flashWaiting
      ? L().accueil.lesson.flashDetail(flash.conceptTitle)
      : lesson
        ? `${lesson.conceptTitle} · ${lesson.readingMinutes} min · ${
            lesson.familiarity
              ? L().accueil.lesson.done
              : data?.isToday
                ? L().accueil.lesson.toDo
                : L().accueil.lesson.previous
          }`
        : '';

  return (
    <Tile
      label={flashWaiting ? L().accueil.lesson.flash : L().accueil.cards.lesson}
      right={
        streak > 0 ? (
          <View style={styles.streak}>
            <Icon name="flame" size={14} color={theme.colors.accentText} />
            <Text style={[styles.streakText, { color: theme.colors.accentText }]}>{streak}</Text>
          </View>
        ) : (
          <Icon name="lightbulb" size={16} />
        )
      }
      accessibilityLabel={`${flashWaiting ? L().accueil.lesson.flash : L().accueil.cards.lesson}. ${headline}. ${detail}${
        streak > 0 ? `. ${L().accueil.lesson.evenings(streak)}` : ''
      }`}
      onPress={() => router.push(quizWaiting ? '/learning/quiz' : flashWaiting ? '/learning/flash' : '/learning')}
    >
      <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={flashWaiting ? 3 : 2}>
        {headline}
      </Text>
      {detail ? <Text style={[styles.detail, { color: theme.colors.inkSecondary }]}>{detail}</Text> : null}
    </Tile>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '700', lineHeight: 21 },
  detail: { fontSize: 12, marginTop: 4 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  streakText: { fontSize: 13, fontWeight: '700' },
});
