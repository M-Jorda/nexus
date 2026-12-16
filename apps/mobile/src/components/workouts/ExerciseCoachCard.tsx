import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Exercise } from '@nexus/types';
import { formatDate } from '../../i18n/format';
import * as trainingRepo from '../../offline/training-repo';
import { useFormChecks, type FormCheckJob } from '../../training/form-check-jobs';
import { CoachNoteSheet } from './CoachNoteSheet';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-11-03 — « où retrouver les conseils du coach de chaque
// exercice ? »: they were only inside a session. Here, on the exercise's
// Progression: the coach's current proposal (even set aside), what Mel
// explained to it (and the filmed sets kept for it), and the filmed sets
// still on the phone, each opening its analysis.

const day = (iso: string) => formatDate(iso, { day: 'numeric', month: 'long', year: 'numeric' });

function videoLine(job: FormCheckJob): string {
  const texts = L().sport.coachCard;
  if (job.status === 'working') return job.waiting ? texts.waiting : texts.working;
  if (job.status === 'failed' || job.status === 'interrupted') return texts.failed;
  if (!job.check?.readable) return texts.unreadable;
  return job.check.problems[0]?.issue ? texts.toFix(job.check.problems[0].issue) : texts.clean;
}

export function ExerciseCoachCard({ exercise, onChanged }: { exercise: Exercise; onChanged: () => void }) {
  const colors = useTheme().colors;
  const router = useRouter();
  const [explaining, setExplaining] = useState(false);
  const videos = useFormChecks().filter((job) => job.exerciseId === exercise.id);
  const notes = [...(exercise.coachNotes ?? [])].reverse();
  const coach = exercise.coach;

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceRaised, borderColor: colors.borderHairline }]}>
      <Text style={[styles.label, { color: colors.inkSecondary }]}>{L().sport.coachCard.title}</Text>

      {coach ? (
        <View style={[styles.box, { backgroundColor: colors.surfaceOverlay }, coach.dismissed && styles.dim]}>
          <Text style={[styles.body, { color: colors.inkPrimary }]}>
            <Text style={{ color: colors.accentText, fontWeight: '700' }}>{L().sport.coachCard.kinds[coach.kind]} · </Text>
            {coach.text}
          </Text>
          {coach.reason ? <Text style={[styles.hint, { color: colors.inkSecondary }]}>{coach.reason}</Text> : null}
          <Text style={[styles.hint, { color: colors.inkSecondary }]}>
            {day(coach.at)}
            {coach.dismissed ? L().sport.coachCard.dismissed : ''}
          </Text>
        </View>
      ) : (
        <Text style={[styles.hint, { color: colors.inkSecondary }]}>
          {L().sport.coachCard.none}
        </Text>
      )}

      {notes.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.inkPrimary }]}>{L().sport.coachCard.knows}</Text>
          {notes.map((note) => (
            <Text key={note.at} style={[styles.body, { color: colors.inkPrimary }]}>
              <Text style={{ color: colors.inkSecondary }}>{day(note.at)} · </Text>
              {note.text}
            </Text>
          ))}
        </View>
      ) : null}

      {videos.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.inkPrimary }]}>{L().sport.coachCard.filmed}</Text>
          {videos.map((job) => (
            <Pressable
              key={job.id}
              accessibilityRole="button"
              style={styles.row}
              onPress={() => router.push({ pathname: '/form-check/[id]', params: { id: job.id } })}
            >
              <Text style={[styles.body, { color: colors.inkPrimary }]} numberOfLines={2}>
                🎥 {day(job.createdAt)} · {videoLine(job)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Pressable accessibilityRole="button" style={styles.row} onPress={() => setExplaining(true)}>
        <Text style={[styles.action, { color: colors.accentText }]}>{L().sport.coachCard.explain}</Text>
      </Pressable>

      <CoachNoteSheet
        exercise={explaining ? exercise : null}
        onClose={() => setExplaining(false)}
        onSave={async (note) => {
          // Outside a session it answers no proposal in particular: kept as is.
          await trainingRepo.addExerciseCoachNote(exercise.id, note, { dismissCoach: false });
          onChanged();
        }}
        onRemove={async (at) => {
          await trainingRepo.removeExerciseCoachNote(exercise.id, at);
          onChanged();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 10, marginTop: 12 },
  label: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5 },
  box: { borderRadius: 10, padding: 10, gap: 4 },
  dim: { opacity: 0.6 },
  section: { gap: 6 },
  sectionTitle: { fontSize: 14, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21 },
  hint: { fontSize: 13, lineHeight: 18 },
  row: { minHeight: 44, justifyContent: 'center' },
  action: { fontSize: 15, fontWeight: '600' },
});
