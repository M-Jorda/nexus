import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { LessonLang } from '@nexus/types';
import { useAnswerFlash, useFlashQuestion } from '../../src/hooks/useLearning';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Mel, 2026-10-05 — the flash question of the day: one question of a lesson
// already finished, answered in one tap (offline too), then back to the
// lesson if needed.
export default function FlashScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { data: flash, isLoading } = useFlashQuestion();
  const answer = useAnswerFlash();
  const [lang, setLang] = useState<LessonLang>('en');
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };

  if (isLoading) return null;
  if (!flash) {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.surfaceBase }]}>
        <Text style={[styles.text, soft]}>
          {L().savoir.misc.flashEmpty}
        </Text>
      </View>
    );
  }

  const text = flash.question[lang];
  const picked = flash.picked;
  const right = picked === flash.question.answerIndex;

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <View style={styles.meta}>
        <Text style={[styles.concept, soft]} numberOfLines={2}>
          {flash.conceptTitle}
        </Text>
        <View style={[styles.toggle, { borderColor: theme.colors.borderHairline }]} accessibilityRole="radiogroup">
          {(['en', 'fr'] as const).map((code) => {
            const selected = code === lang;
            return (
              <Pressable
                key={code}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={code === 'en' ? L().savoir.more.english : L().savoir.more.french}
                onPress={() => setLang(code)}
                style={[styles.toggleOption, selected && { backgroundColor: theme.colors.accent }]}
              >
                <Text
                  style={{
                    color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary,
                    fontWeight: '700',
                  }}
                >
                  {code.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Text style={[styles.question, ink]} accessibilityRole="header">
        {text.question}
      </Text>
      {text.choices.map((label, index) => {
        const revealed = picked !== null;
        const colour = !revealed
          ? theme.colors.borderHairline
          : index === flash.question.answerIndex
            ? theme.colors.success
            : index === picked
              ? theme.colors.danger
              : theme.colors.borderHairline;
        return (
          <Pressable
            key={`${index}-${label}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: index === picked, disabled: revealed || answer.isPending }}
            disabled={revealed || answer.isPending}
            onPress={() => answer.mutate({ date: flash.date, picked: index })}
            style={[
              styles.choice,
              { borderColor: colour, borderWidth: revealed && colour !== theme.colors.borderHairline ? 2 : 1 },
            ]}
          >
            <Text style={[styles.choiceText, ink]}>{label}</Text>
          </Pressable>
        );
      })}
      {picked !== null ? (
        <View style={styles.after}>
          <Text style={[styles.verdict, { color: right ? theme.colors.successText : theme.colors.danger }]}>
            {right ? L().savoir.more.exact : L().savoir.more.notQuite}
          </Text>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/learning/[id]', params: { id: flash.lessonId } })}
          >
            <Text style={[styles.link, { color: theme.colors.accentText }]}>{L().savoir.more.reviewLesson}</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={[styles.hint, soft]}>{L().savoir.more.oneTap}</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  concept: { flex: 1, fontSize: 12 },
  toggle: { flexDirection: 'row', borderWidth: 1, borderRadius: 999, overflow: 'hidden' },
  toggleOption: { paddingHorizontal: 12, paddingVertical: 6 },
  text: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  question: { fontSize: 19, fontWeight: '700', lineHeight: 26, marginVertical: 6 },
  choice: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, minHeight: 48, justifyContent: 'center' },
  choiceText: { fontSize: 15, lineHeight: 21 },
  after: { gap: 6, marginTop: 4 },
  verdict: { fontSize: 15, fontWeight: '600' },
  link: { fontSize: 15, fontWeight: '600', paddingVertical: 6 },
  hint: { fontSize: 13 },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
