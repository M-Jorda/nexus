import { Text, type StyleProp, type TextStyle } from 'react-native';
import { trendOf, type ChangeTrend } from '@nexus/types';
import { L } from '../../../i18n';
import { useTheme } from '../../../theme/useTheme';

const ARROWS: Record<ChangeTrend, string> = { up: '▲', same: '=', down: '▼' };

export function useTrendColor(): (trend: ChangeTrend) => string {
  const theme = useTheme();
  return (trend) =>
    trend === 'up' ? theme.colors.successText : trend === 'down' ? theme.colors.warningText : theme.colors.inkSecondary;
}

export function trendLabel(change: number): string {
  const { trend, percent } = trendOf(change);
  const t = L().sport.recap;
  return trend === 'up' ? t.up(percent) : trend === 'down' ? t.down(percent) : t.equal;
}

// « ▲ 6 % », « +6 % » (`signed`) or « ▲ » (`arrow`); « = » when it rounds to 0.
export function TrendMark({
  change,
  form = 'full',
  style,
}: {
  change: number;
  form?: 'full' | 'signed' | 'arrow';
  style?: StyleProp<TextStyle>;
}) {
  const color = useTrendColor();
  const { trend, percent } = trendOf(change);
  const value = L().sport.recap.percent(percent);
  const text =
    trend === 'same' || form === 'arrow'
      ? ARROWS[trend]
      : form === 'signed'
        ? `${trend === 'up' ? '+' : '−'}${value}`
        : `${ARROWS[trend]} ${value}`;
  return (
    <Text accessibilityLabel={trendLabel(change)} style={[{ color: color(trend), fontWeight: '700' }, style]}>
      {text}
    </Text>
  );
}
