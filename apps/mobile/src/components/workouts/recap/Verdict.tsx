import { StyleSheet, Text } from 'react-native';
import { trendOf } from '@nexus/types';
import { L } from '../../../i18n';
import { useTheme } from '../../../theme/useTheme';
import { TrendMark } from './TrendMark';

// « Mieux que le 1 déc. ▲ 6 % ».
export function Verdict({ change, date, large = false }: { change: number; date: string; large?: boolean }) {
  const theme = useTheme();
  const { trend } = trendOf(change);
  const t = L().sport.recap;
  const text = trend === 'up' ? t.better(date) : trend === 'down' ? t.worse(date) : t.same(date);
  return (
    <Text style={[large ? styles.large : styles.line, { color: theme.colors.inkPrimary }]}>
      {text}
      {trend === 'same' ? null : (
        <>
          {' '}
          <TrendMark change={change} />
        </>
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  line: { flexShrink: 1, fontSize: 17, fontWeight: '700' },
  large: { fontSize: 30, lineHeight: 36, fontWeight: '800' },
});
