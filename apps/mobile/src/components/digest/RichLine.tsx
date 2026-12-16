import { Platform, Text, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '../../theme/useTheme';

// Mel, 2026-11-12 — « qu'un humain ait envie de le lire »: the reading text
// in a book face (the system's serif, no font to download).
export const READING_FONT = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'Georgia, "Times New Roman", serif',
});
const CODE_FONT = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' });

// One line of the digest: `code` and **bold** as the e-mail had them.
export function RichLine({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <Text style={style}>
      {parts.map((part, index) =>
        part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
          <Text
            key={index}
            style={{ fontFamily: CODE_FONT, fontSize: 15, backgroundColor: theme.colors.surfaceOverlay }}
          >
            {` ${part.slice(1, -1)} `}
          </Text>
        ) : part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
          <Text key={index} style={{ fontWeight: '700' }}>
            {part.slice(2, -2)}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}
