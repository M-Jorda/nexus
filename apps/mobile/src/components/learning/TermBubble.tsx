import { Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import type { LessonLang, TechTermEntry } from '@nexus/types';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-09-28 — a tapped term: the word in English, French and Spanish,
// and a short definition in the lesson's language.
export function TermBubble({
  term,
  lang,
  onClose,
}: {
  term: TechTermEntry | null;
  lang: LessonLang;
  onClose: () => void;
}) {
  const theme = useTheme();
  return (
    <KeyboardModal transparent animationType="fade" visible={term !== null} onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().savoir.more.close}
        onPress={onClose}
      >
        {term ? (
          <View
            accessibilityViewIsModal
            style={[
              styles.card,
              { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
            ]}
          >
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{lang === 'fr' ? term.fr : term.en}</Text>
            {(
              [
                ['EN', term.en],
                ['FR', term.fr],
                ['ES', term.es],
              ] as const
            ).map(([code, word]) => (
              <View key={code} style={styles.row}>
                <Text style={[styles.code, { color: theme.colors.accentText }]}>{code}</Text>
                <Text style={[styles.word, { color: theme.colors.inkPrimary }]}>{word}</Text>
              </View>
            ))}
            <Text style={[styles.definition, { color: theme.colors.inkSecondary }]}>
              {lang === 'fr' ? term.definitionFr : term.definitionEn}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 24 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 6 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'baseline' },
  code: { width: 24, fontSize: 12, fontWeight: '700' },
  word: { flex: 1, fontSize: 15 },
  definition: { fontSize: 14, lineHeight: 20, marginTop: 8 },
});
