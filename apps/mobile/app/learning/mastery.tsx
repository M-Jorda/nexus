import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useCoverage, useStartInterview } from '../../src/hooks/useLearning';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Mel, 2026-09-28 — knowing NEXUS inside out: which part of the code the
// lessons have explained, and a mock technical interview on the project.
export default function MasteryScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { data: coverage } = useCoverage();
  const interview = useStartInterview();
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };
  const box = [styles.card, { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised }];

  function start(): void {
    interview.mutate(undefined, {
      onSuccess: () => router.push('/learning/quiz'),
      onError: () =>
        Alert.alert(L().savoir.more.interview, L().savoir.more.cantStart, [
          { text: L().savoir.more.seeQuiz, onPress: () => router.push('/learning/quiz') },
          { text: 'OK', style: 'cancel' },
        ]),
    });
  }

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <View style={box}>
        <Text style={[styles.label, soft]}>{L().savoir.more.interviewTitle}</Text>
        <Text style={[styles.text, ink]}>{L().savoir.more.interviewIntro}</Text>
        <Pressable
          accessibilityRole="button"
          disabled={interview.isPending}
          style={[styles.primary, { backgroundColor: theme.colors.accent }, interview.isPending && styles.disabled]}
          onPress={start}
        >
          <Text style={[styles.primaryText, { color: theme.colors.accentForeground }]}>
            {interview.isPending ? L().savoir.more.preparing : L().savoir.more.startInterview}
          </Text>
        </Pressable>
      </View>

      <View style={box}>
        <Text style={[styles.label, soft]}>{L().savoir.more.coverage}</Text>
        {coverage ? (
          <>
            <Text style={[styles.big, ink]}>{Math.round(coverage.share * 100)} %</Text>
            {coverage.areas.map((area) => (
              <View key={area.area} style={styles.area}>
                <Text style={[styles.text, ink]}>
                  {area.area} — {area.covered} / {area.total}
                </Text>
                {area.uncovered.slice(0, 5).map((file) => (
                  <Text key={file} style={[styles.file, soft]} numberOfLines={1}>
                    · {file}
                  </Text>
                ))}
              </View>
            ))}
          </>
        ) : (
          <Text style={[styles.text, soft]}>{L().savoir.more.fromPc}</Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  text: { fontSize: 14, lineHeight: 20 },
  big: { fontSize: 28, fontWeight: '800' },
  area: { marginTop: 4 },
  file: { fontSize: 12, fontFamily: 'monospace' },
  primary: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
