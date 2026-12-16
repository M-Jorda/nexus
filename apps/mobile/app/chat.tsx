import { StyleSheet, View } from 'react-native';
import { ChatPane } from '../src/components/esprit/ChatPane';
import { useTheme } from '../src/theme/useTheme';

// Kept for deep links; the chat lives in Esprit → Chat (Story 16.2).
export default function ChatScreen() {
  const theme = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
      <ChatPane />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
