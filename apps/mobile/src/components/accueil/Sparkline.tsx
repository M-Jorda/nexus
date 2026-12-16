import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

// DESIGN.md v2 → sparkline: one orange line (2.5) with a 16 % area fill, no
// axes. Values oldest → newest.
export function Sparkline({ values, color, height = 40 }: { values: number[]; color: string; height?: number }) {
  const [width, setWidth] = useState(0);
  const pad = 2;
  let line = '';
  let area = '';
  if (width > 0 && values.length >= 2) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const points = values.map((value, i) => {
      const x = pad + (i / (values.length - 1)) * (width - pad * 2);
      const y = pad + (1 - (value - min) / span) * (height - pad * 2);
      return [x, y] as const;
    });
    line = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    area = `${line} L${points[points.length - 1]![0].toFixed(1)} ${height} L${points[0]![0].toFixed(1)} ${height} Z`;
  }

  return (
    <View style={{ height }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {line ? (
        <Svg width={width} height={height}>
          <Path d={area} fill={color} fillOpacity={0.16} />
          <Path d={line} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        </Svg>
      ) : null}
    </View>
  );
}
