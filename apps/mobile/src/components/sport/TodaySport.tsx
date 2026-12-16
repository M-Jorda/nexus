import { useRouter } from 'expo-router';
import { TodayLine } from '../accueil/TodayLine';
import { usePlannedSessions } from '../../hooks/usePlannedSessions';
import { useFormChecks, type FormCheckJob } from '../../training/form-check-jobs';
import { todayDateKey } from '../../lib/format';
import { L } from '../../i18n';

// The Aujourd'hui card's sport lines: the day's session, and the filmed sets.
export function TodaySessionLine() {
  const router = useRouter();
  const today = todayDateKey();
  const planned = usePlannedSessions(today, today);
  const next = planned.sessions.find((session) => session.status === 'today');
  const allDone = planned.sessions.length > 0 && !next;
  return (
    <TodayLine
      icon="dumbbell"
      label={L().accueil.line.session}
      text={next ? next.title : allDone ? L().accueil.line.sessionDone : L().accueil.line.noSession}
      onPress={() => (next ? void planned.start(next) : router.navigate('/sport'))}
      done={allDone}
    />
  );
}

// Mel, 2026-11-03 — a filmed set: watched by Gemini in the background, then
// here until opened (training/form-check-jobs.ts).
export function TodayVideoLines() {
  const router = useRouter();
  const videos = useFormChecks().filter((job) => job.status === 'working' || !job.seen);
  const videoText = (job: FormCheckJob) =>
    job.status === 'working'
      ? `${job.exerciseName} · ${job.waiting ? L().accueil.line.videoWaiting : L().accueil.line.videoWatching}`
      : job.status === 'done'
        ? `${job.exerciseName} · ${L().accueil.line.videoReady}`
        : `${job.exerciseName} · ${L().accueil.line.videoRetry}`;
  return (
    <>
      {videos.map((job) => (
        <TodayLine
          key={job.id}
          icon="camera"
          label={L().accueil.line.video}
          text={videoText(job)}
          onPress={() => router.push({ pathname: '/form-check/[id]', params: { id: job.id } })}
        />
      ))}
    </>
  );
}
