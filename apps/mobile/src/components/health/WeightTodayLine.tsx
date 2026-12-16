import { useRouter } from 'expo-router';
import { TodayLine } from '../accueil/TodayLine';
import { useWeightLogs } from '../../hooks/useWeight';
import { todayDateKey } from '../../lib/format';
import { L } from '../../i18n';
import { formatWeight } from '../../lib/units';

// The Aujourd'hui card's weigh-in line.
export function WeightTodayLine() {
  const router = useRouter();
  const today = todayDateKey();
  const { data: logs = [] } = useWeightLogs();
  const weighIn = [...logs].reverse().find((entry) => entry.date === today);
  return (
    <TodayLine
      icon="scale"
      label={L().accueil.line.weighIn}
      text={weighIn ? formatWeight(weighIn.weightKg) : L().accueil.line.toDo}
      onPress={() => router.navigate({ pathname: '/sante', params: { tab: 'poids', n: String(Date.now()) } })}
      done={!!weighIn}
    />
  );
}
