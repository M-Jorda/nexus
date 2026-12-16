import { StyleSheet, View } from 'react-native';
import type { HolidayCountry } from '@nexus/types';

// Mel, 2026-09-28 — the holidays' flags, drawn (Andalucía has no emoji), all
// three the same size: France's three vertical bands, Spain's red-yellow-red
// (yellow twice as tall), Andalucía's green-white-green.
export const BANDS: Record<HolidayCountry, { direction: 'row' | 'column'; bands: Array<[string, number]> }> = {
  FR: {
    direction: 'row',
    bands: [
      ['#0055A4', 1],
      ['#FFFFFF', 1],
      ['#EF4135', 1],
    ],
  },
  ES: {
    direction: 'column',
    bands: [
      ['#AA151B', 1],
      ['#F1BF00', 2],
      ['#AA151B', 1],
    ],
  },
  'ES-AN': {
    direction: 'column',
    bands: [
      ['#007A3D', 1],
      ['#FFFFFF', 1],
      ['#007A3D', 1],
    ],
  },
};

const LABEL: Record<HolidayCountry, string> = { FR: 'France', ES: 'España', 'ES-AN': 'Andalucía' };

export function Flag({ country, height = 10 }: { country: HolidayCountry; height?: number }) {
  const { direction, bands } = BANDS[country];
  return (
    <View
      accessibilityLabel={LABEL[country]}
      style={[styles.flag, { width: Math.round(height * 1.5), height, flexDirection: direction }]}
    >
      {bands.map(([color, weight], index) => (
        <View key={index} style={{ flex: weight, backgroundColor: color }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // The white bands stay visible on a light background.
  flag: { overflow: 'hidden', borderRadius: 1.5, borderWidth: StyleSheet.hairlineWidth, borderColor: '#00000033' },
});
