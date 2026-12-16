import type { ReactNode } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { EDITION } from '../features';
import { L } from '../i18n';

// Mel, 2026-11-07 — the web demo: a thin band saying it is
// a demo (sample data, nothing kept), and on a computer the app in a phone's
// size, centred, rather than stretched across the screen. The app itself as
// is on the phone and in the other editions.
const PHONE = { width: 420, height: 880 };
const SITE = process.env.EXPO_PUBLIC_NEXUS_SITE_URL ?? '';

export function DemoFrame({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  if (EDITION !== 'demo' || Platform.OS !== 'web') return <>{children}</>;
  const framed = width > PHONE.width + 80 && height > 640;
  const texts = L().socle.demo;

  const app = (
    <View style={styles.app}>
      <Pressable accessibilityRole="link" style={styles.band} onPress={() => void (SITE && Linking.openURL(SITE))}>
        <Text style={styles.bandText} numberOfLines={1}>
          {texts.band}
        </Text>
      </Pressable>
      <View style={styles.app}>{children}</View>
    </View>
  );
  if (!framed) return app;
  return (
    <View style={styles.desk}>
      <View style={[styles.phone, { height: Math.min(PHONE.height, height - 48) }]}>{app}</View>
      <Text style={styles.caption}>{texts.caption}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  band: { backgroundColor: '#ff6b1a', paddingVertical: 5, paddingHorizontal: 12, alignItems: 'center' },
  bandText: { color: '#111111', fontSize: 12, fontWeight: '700' },
  desk: { flex: 1, backgroundColor: '#0b0d10', alignItems: 'center', justifyContent: 'center', gap: 12 },
  phone: {
    width: PHONE.width,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 8,
    borderColor: '#2a2d33',
  },
  caption: { color: '#8a8f98', fontSize: 13 },
});
