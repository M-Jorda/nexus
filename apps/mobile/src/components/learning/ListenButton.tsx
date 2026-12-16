import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { speakAll, stopSpeaking } from '../../lib/speak';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Reads `text` aloud, or stops; leaving the screen or changing the text stops it.
export function ListenButton({ text, language }: { text: string; language: string }) {
  const theme = useTheme();
  const [speaking, setSpeaking] = useState(false);

  useEffect(
    () => () => {
      stopSpeaking();
      setSpeaking(false);
    },
    [text],
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={speaking ? L().savoir.more.stopListening : L().savoir.more.listen}
      style={[styles.button, { borderColor: speaking ? theme.colors.accent : theme.colors.borderHairline }]}
      onPress={() => {
        if (speaking) {
          stopSpeaking();
          setSpeaking(false);
        } else {
          setSpeaking(true);
          speakAll(text, language, () => setSpeaking(false));
        }
      }}
    >
      <Icon
        name={speaking ? 'stop' : 'play'}
        size={14}
        color={theme.colors.accentText}
        fill={theme.colors.accentText}
      />
      <Text style={[styles.text, { color: theme.colors.accentText }]}>
        {speaking ? L().savoir.more.stop : L().savoir.more.listenShort}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
  },
  text: { fontSize: 14, fontWeight: '600' },
});
