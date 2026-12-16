import { useRouter } from 'expo-router';
import { TodayLine } from '../accueil/TodayLine';
import { useTasks } from '../../hooks/useMemoire';
import { todayDateKey } from '../../lib/format';
import { L } from '../../i18n';

// The Aujourd'hui card's tasks line: what is due, and how much is late.
export function TodayTasksLine() {
  const router = useRouter();
  const today = todayDateKey();
  const { data: tasks = [] } = useTasks('open');
  const due = tasks.filter((task) => task.dueDate !== null && task.dueDate <= today);
  const late = due.filter((task) => task.dueDate! < today).length;
  return (
    <TodayLine
      icon="tasks"
      label={L().accueil.line.tasks}
      text={
        due.length === 0
          ? L().accueil.line.noTasks
          : late > 0
            ? L().accueil.line.late(due.length, late)
            : `${due.length} · ${due[0]!.title}`
      }
      onPress={() => router.push({ pathname: '/memoire', params: { tab: 'taches' } })}
    />
  );
}
