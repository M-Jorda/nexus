import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LessonLang, TechTermEntry } from '@nexus/types';
import { useTheme } from '../../theme/useTheme';
import { TermBubble } from './TermBubble';
import { L } from '../../i18n';

// Mel, 2026-09-28 — a lesson's text: paragraphs split by blank lines, "## "
// headings, `code`, and [[shown|key]] terms that open their bubble.
const INLINE = /(\[\[[^\]|]+\|[^\]]+\]\]|`[^`]+`)/;

export function LessonBody({ body, terms, lang }: { body: string; terms: TechTermEntry[]; lang: LessonLang }) {
  const theme = useTheme();
  const [open, setOpen] = useState<TechTermEntry | null>(null);
  const byKey = new Map(terms.map((term) => [term.key, term]));

  function inline(text: string, keyPrefix: string) {
    return text.split(INLINE).map((part, index) => {
      const key = `${keyPrefix}-${index}`;
      const term = /^\[\[([^\]|]+)\|([^\]]+)\]\]$/.exec(part);
      if (term) {
        const entry = byKey.get(term[2]!.trim().toLowerCase());
        return entry ? (
          <Text
            key={key}
            accessibilityRole="link"
            accessibilityHint={L().savoir.more.termHint}
            style={[styles.term, { color: theme.colors.accentText }]}
            onPress={() => setOpen(entry)}
          >
            {term[1]}
          </Text>
        ) : (
          term[1]
        );
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 1) {
        return (
          <Text key={key} style={[styles.code, { backgroundColor: theme.colors.surfaceOverlay }]}>
            {part.slice(1, -1)}
          </Text>
        );
      }
      return part;
    });
  }

  return (
    <View style={styles.body}>
      {body
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter(Boolean)
        .map((block, index) =>
          block.startsWith('## ') ? (
            <Text key={index} accessibilityRole="header" style={[styles.heading, { color: theme.colors.inkPrimary }]}>
              {inline(block.slice(3), `h${index}`)}
            </Text>
          ) : (
            <Text key={index} style={[styles.paragraph, { color: theme.colors.inkPrimary }]}>
              {inline(block, `p${index}`)}
            </Text>
          ),
        )}
      <TermBubble term={open} lang={lang} onClose={() => setOpen(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  heading: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  paragraph: { fontSize: 16, lineHeight: 25 },
  term: { textDecorationLine: 'underline', fontWeight: '600' },
  code: { fontFamily: 'monospace', fontSize: 14 },
});
