import { StyleSheet, Text, View } from 'react-native';
import type { LessonLang, TechLessonCode } from '@nexus/types';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-05 — the lesson's code card: a few real lines of NEXUS (or an
// example, said so), each chunk followed by what it does, written for
// someone who may not know the language.
export function CodeWalkthrough({ code, lang }: { code: TechLessonCode; lang: LessonLang }) {
  const theme = useTheme();
  const soft = { color: theme.colors.inkSecondary };
  return (
    <View style={styles.wrap}>
      <Text style={[styles.section, soft]}>
        {code.file ? L().savoir.misc.inNexusCode : L().savoir.misc.example}
        {code.language ? ` · ${code.language.toUpperCase()}` : ''}
      </Text>
      {code.file ? (
        <Text selectable style={[styles.file, { color: theme.colors.accentText }]}>
          {code.file}
        </Text>
      ) : null}
      {code.steps.map((step, index) => (
        <View key={index} style={styles.step}>
          <View style={[styles.block, { backgroundColor: theme.colors.surfaceOverlay }]}>
            <Text selectable style={[styles.code, { color: theme.colors.inkPrimary }]}>
              {step.code}
            </Text>
          </View>
          <View style={[styles.explain, { borderLeftColor: theme.colors.accent }]}>
            <Text style={[styles.explainText, { color: theme.colors.inkPrimary }]}>
              {(lang === 'fr' ? step.fr : step.en) || step.en || step.fr}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32 },
  file: { fontFamily: 'monospace', fontSize: 12 },
  step: { gap: 6 },
  block: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  code: { fontFamily: 'monospace', fontSize: 12.5, lineHeight: 18 },
  explain: { borderLeftWidth: 3, paddingLeft: 10, marginLeft: 4 },
  explainText: { fontSize: 14, lineHeight: 21 },
});
