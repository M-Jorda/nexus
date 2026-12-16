import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { TodayLine } from '../accueil/TodayLine';
import { morningRecall } from '../../voies/examen-day';
import { todayDateKey } from '../../lib/format';
import { L } from '../../i18n';

// Mel, 2026-11-03 — C: last evening's intention, read again in the morning.
export function TodayRecallLine() {
  const router = useRouter();
  const today = todayDateKey();
  const { data: recall } = useQuery({
    queryKey: ['examen', 'recall', today, new Date().getHours() < 14],
    queryFn: () => morningRecall(),
  });
  if (!recall) return null;
  return (
    <TodayLine
      icon="moon"
      label={L().accueil.line.recall}
      text={recall.text}
      lines={3}
      onPress={() => router.push({ pathname: '/notes/[id]', params: { id: recall.noteId } })}
    />
  );
}
