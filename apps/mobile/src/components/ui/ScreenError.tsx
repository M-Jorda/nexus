import { Component, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-05 — a screen that throws shows this instead of closing the
// app: the error itself (selectable, to pass on) and a way to try again.
// A route uses it as its `ErrorBoundary` export.
export function ScreenError({ error, retry }: ErrorBoundaryProps) {
  const theme = useTheme();
  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      accessibilityRole="alert"
    >
      <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().socle.error.screen}</Text>
      <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().socle.error.screenHint}</Text>
      <Text selectable style={[styles.error, { color: theme.colors.danger, borderColor: theme.colors.borderHairline }]}>
        {error.name}: {error.message}
        {error.stack ? `\n\n${error.stack.split('\n').slice(0, 6).join('\n')}` : ''}
      </Text>
      <Pressable
        accessibilityRole="button"
        style={[styles.button, { backgroundColor: theme.colors.accent }]}
        onPress={() => void retry()}
      >
        <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{L().common.retry}</Text>
      </Pressable>
    </ScrollView>
  );
}

function CardError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={L().socle.error.cardLabel}
      onPress={onRetry}
      style={[styles.card, { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised }]}
    >
      <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().socle.error.card}</Text>
      <Text selectable numberOfLines={3} style={[styles.small, { color: theme.colors.danger }]}>
        {error.message}
      </Text>
      <Text style={[styles.small, { color: theme.colors.accentText }]}>{L().socle.error.tapRetry}</Text>
    </Pressable>
  );
}

// One Accueil card that throws stays a small notice; the others go on.
export class CardBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return <CardError error={this.state.error} onRetry={() => this.setState({ error: null })} />;
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  content: { padding: 24, gap: 12, flexGrow: 1, justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '700' },
  text: { fontSize: 14, lineHeight: 20 },
  error: { fontFamily: 'monospace', fontSize: 12, lineHeight: 17, borderWidth: 1, borderRadius: 10, padding: 10 },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 4 },
  small: { fontSize: 12 },
});
