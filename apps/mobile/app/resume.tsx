import { useMemo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import Svg, { Path, Rect } from 'react-native-svg';
import QRCode from 'qrcode';
import { L } from '../src/i18n';

// Mel, 2026-11-07 — « pouvoir d'un simple clic montrer un QR code pour dl ce
// CV » (a tech convention): the résumé at EXPO_PUBLIC_NEXUS_RESUME_URL, as a QR code another
// phone scans. Black on white whatever the theme (a dark QR code scans
// badly); the screen stays on while it shows. NEXUS only (Accueil's button).
export const RESUME_URL = process.env.EXPO_PUBLIC_NEXUS_RESUME_URL ?? '';

// The QR code's dark modules as one SVG path, a 4-module quiet zone around.
function qrPath(text: string): { path: string; size: number } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const quiet = 4;
  let path = '';
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
    }
  }
  return { path, size: modules.size + quiet * 2 };
}

export default function ResumeScreen() {
  useKeepAwake();
  const { width } = useWindowDimensions();
  const { path, size } = useMemo(() => qrPath(RESUME_URL), []);
  const side = Math.min(width - 48, 360);
  const texts = L().accueil.resume;

  return (
    <View style={styles.screen}>
      <Svg width={side} height={side} viewBox={`0 0 ${size} ${size}`} accessibilityLabel={RESUME_URL}>
        <Rect width={size} height={size} fill="#ffffff" />
        <Path d={path} fill="#000000" />
      </Svg>
      <Text style={styles.hint}>{texts.hint}</Text>
      <Text style={styles.url} selectable>
        {RESUME_URL.replace('https://', '')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  hint: { fontSize: 18, fontWeight: '700', color: '#1a1a2e', textAlign: 'center' },
  url: { fontSize: 15, color: '#444444', textAlign: 'center' },
});
