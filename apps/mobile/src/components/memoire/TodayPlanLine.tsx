import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { TodayLine } from '../accueil/TodayLine';
import { hasPlanFor } from '../../offline/memoire-repo';
import { todayDateKey } from '../../lib/format';
import { L } from '../../i18n';

// Mel, 2026-11-14 — the day's plan is made in the morning (app/plan.tsx):
// the Aujourd'hui card invites to it, 05:00–14:00, until it is made.
export function TodayPlanLine() {
  const router = useRouter();
  const today = todayDateKey();
  const hour = new Date().getHours();
  const morning = hour >= 5 && hour < 14;
  const { data: made } = useQuery({
    queryKey: ['memoire', 'plan-made', today],
    queryFn: () => hasPlanFor(today),
    enabled: morning,
  });
  if (!morning || made !== false) return null;
  return (
    <TodayLine
      icon="calendar"
      label={L().cap.plan.line}
      text={L().cap.plan.lineText}
      onPress={() => router.push('/plan')}
    />
  );
}
