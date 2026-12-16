import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { MuscleId } from '@nexus/types';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-06 — a small mannequin, front and back, its worked muscles
// coloured. Each muscle is a shape of a 100 × 200 drawing, drawn on both
// sides (mirrored around x = 50); what isn't listed stays neutral.

type Shape =
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; r: number }
  | { kind: 'path'; d: string; mirror: string };

const FRONT: Array<[MuscleId, Shape]> = [
  ['traps', { kind: 'path', d: 'M44 27 L36 34 L44 34 Z', mirror: 'M56 27 L64 34 L56 34 Z' }],
  ['front_delts', { kind: 'ellipse', cx: 31, cy: 39, rx: 6, ry: 6 }],
  ['side_delts', { kind: 'ellipse', cx: 24.5, cy: 41, rx: 3, ry: 6 }],
  [
    'chest',
    {
      kind: 'path',
      d: 'M37 35 Q49 33 49.5 37 L49.5 51 Q42 55 35 49 Z',
      mirror: 'M63 35 Q51 33 50.5 37 L50.5 51 Q58 55 65 49 Z',
    },
  ],
  ['biceps', { kind: 'ellipse', cx: 25, cy: 58, rx: 4.5, ry: 10 }],
  ['forearms', { kind: 'ellipse', cx: 21.5, cy: 81, rx: 4, ry: 12 }],
  ['abs', { kind: 'rect', x: 43.5, y: 54, w: 13, h: 32, r: 4 }],
  ['obliques', { kind: 'ellipse', cx: 38, cy: 70, rx: 3.5, ry: 12 }],
  ['abductors', { kind: 'ellipse', cx: 31.5, cy: 101, rx: 3, ry: 8 }],
  ['quads', { kind: 'ellipse', cx: 38.5, cy: 121, rx: 7, ry: 20 }],
  ['adductors', { kind: 'ellipse', cx: 46.5, cy: 112, rx: 2.8, ry: 12 }],
  ['calves', { kind: 'ellipse', cx: 38.5, cy: 163, rx: 4.5, ry: 14 }],
];

const BACK: Array<[MuscleId, Shape]> = [
  ['traps', { kind: 'path', d: 'M50 25 L37 35 L50 52 Z', mirror: 'M50 25 L63 35 L50 52 Z' }],
  ['rear_delts', { kind: 'ellipse', cx: 31, cy: 39, rx: 6, ry: 6 }],
  ['side_delts', { kind: 'ellipse', cx: 24.5, cy: 41, rx: 3, ry: 6 }],
  ['upper_back', { kind: 'ellipse', cx: 42.5, cy: 47, rx: 5, ry: 6 }],
  ['lats', { kind: 'path', d: 'M36 44 Q34 60 43 74 L45 56 Z', mirror: 'M64 44 Q66 60 57 74 L55 56 Z' }],
  ['triceps', { kind: 'ellipse', cx: 25, cy: 58, rx: 4.5, ry: 10 }],
  ['forearms', { kind: 'ellipse', cx: 21.5, cy: 81, rx: 4, ry: 12 }],
  ['lower_back', { kind: 'rect', x: 44, y: 66, w: 12, h: 18, r: 3 }],
  ['abductors', { kind: 'ellipse', cx: 33, cy: 92, rx: 3.5, ry: 6 }],
  ['glutes', { kind: 'ellipse', cx: 42, cy: 98, rx: 8, ry: 9 }],
  ['hamstrings', { kind: 'ellipse', cx: 39.5, cy: 127, rx: 6.5, ry: 17 }],
  ['adductors', { kind: 'ellipse', cx: 46.8, cy: 114, rx: 2.4, ry: 9 }],
  ['calves', { kind: 'ellipse', cx: 39, cy: 161, rx: 5.5, ry: 14 }],
];

function drawn(shape: Shape, fill: string, key: string) {
  switch (shape.kind) {
    case 'ellipse':
      return (
        <G key={key}>
          <Ellipse cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} fill={fill} />
          <Ellipse cx={100 - shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} fill={fill} />
        </G>
      );
    case 'rect':
      // Centred on the body: one shape.
      return <Rect key={key} x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.r} fill={fill} />;
    case 'path':
      return (
        <G key={key}>
          <Path d={shape.d} fill={fill} />
          <Path d={shape.mirror} fill={fill} />
        </G>
      );
  }
}

function Figure({
  shapes,
  colors,
  neutral,
  skin,
  width,
}: {
  shapes: Array<[MuscleId, Shape]>;
  colors: Partial<Record<MuscleId, string>>;
  neutral: string;
  skin: string;
  width: number;
}) {
  return (
    <Svg width={width} height={width * 2} viewBox="0 0 100 200">
      {/* Head, neck, hands and feet: no muscle of the list. */}
      <Circle cx={50} cy={13} r={9} fill={skin} />
      <Rect x={46} y={21} width={8} height={7} rx={2} fill={skin} />
      <Ellipse cx={19.5} cy={98} rx={3.5} ry={5} fill={skin} />
      <Ellipse cx={80.5} cy={98} rx={3.5} ry={5} fill={skin} />
      <Ellipse cx={38.5} cy={184} rx={5} ry={4} fill={skin} />
      <Ellipse cx={61.5} cy={184} rx={5} ry={4} fill={skin} />
      {shapes.map(([muscle, shape], index) => drawn(shape, colors[muscle] ?? neutral, `${muscle}-${index}`))}
    </Svg>
  );
}

export function MuscleMap({
  colors,
  width = 44,
  labels = true,
}: {
  // The colour of each muscle to show; the others stay neutral.
  colors: Partial<Record<MuscleId, string>>;
  // Of one figure (its height is twice that).
  width?: number;
  labels?: boolean;
}) {
  const theme = useTheme();
  const neutral = theme.colors.borderHairline;
  const skin = theme.colors.surfaceOverlay;
  return (
    <View style={styles.row} accessible={false}>
      <View style={styles.side}>
        <Figure shapes={FRONT} colors={colors} neutral={neutral} skin={skin} width={width} />
        {labels ? (
          <Text style={[styles.label, { color: theme.colors.inkDisabled }]}>{L().sport.bits.front}</Text>
        ) : null}
      </View>
      <View style={styles.side}>
        <Figure shapes={BACK} colors={colors} neutral={neutral} skin={skin} width={width} />
        {labels ? <Text style={[styles.label, { color: theme.colors.inkDisabled }]}>{L().sport.bits.back}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6 },
  side: { alignItems: 'center' },
  label: { fontSize: 10 },
});
