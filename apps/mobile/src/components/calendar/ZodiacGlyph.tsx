import Svg, { Path } from 'react-native-svg';
import type { ZodiacSign } from '../../lib/zodiac';

// A sign's drawing (Mel, 2026-10-23): the faint one behind its days, the
// small one beside the day's title.
export function ZodiacGlyph({ sign, size, color }: { sign: ZodiacSign; size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={sign.path}
        fill="none"
        stroke={color}
        strokeWidth={size > 40 ? 1.2 : 1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
