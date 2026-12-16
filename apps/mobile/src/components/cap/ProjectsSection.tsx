import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Battle } from '@nexus/types';
import { useActiveBattles } from '../../hooks/useVoies';
import { useGoalPlans } from '../../hooks/useWeight';
import { PACE_LABEL, daysLeftLabel } from '../../lib/battle';
import { shortWeekLabel } from '../../lib/weight-weeks';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatWeight } from '../../lib/units';

// Mel, 2026-10-10 — Cap, « Mes projets »: every project under way (the
// nearest deadline first) with why it matters, its gauge and its next step;
// the weight goal as one of them; a new one in a tap.
export function ProjectsSection() {
  const theme = useTheme();
  const router = useRouter();
  const { data: projects } = useActiveBattles();
  const weight = useGoalPlans();

  return (
    <View style={styles.wrap}>
      {(projects ?? []).map((project) => (
        <ProjectCard
          key={project.id}
          project={project}
          onPress={() => router.push({ pathname: '/battle', params: { id: project.id } })}
        />
      ))}
      {weight.current ? (
        <Pressable
          accessibilityRole="button"
          style={[
            styles.card,
            { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
          ]}
          onPress={() => router.navigate({ pathname: '/sante', params: { tab: 'poids', n: String(Date.now()) } })}
        >
          <View style={styles.head}>
            <Icon name="scale" size={18} color={theme.colors.accent} />
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().cap.projects.weight}</Text>
          </View>
          <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
            {weight.currentKg !== null ? `${formatWeight(weight.currentKg)} → ` : ''}
            {L().cap.projects.step}
            {formatWeight(weight.current.weightKg)}
            {weight.current.date ? L().cap.projects.on(shortWeekLabel(weight.current.date)) : ''}
            {weight.goals.length > 1 ? L().cap.projects.steps(weight.goals.length) : ''}
          </Text>
        </Pressable>
      ) : null}
      {(projects ?? []).length === 0 && !weight.current ? (
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().cap.projects.none}</Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        style={[styles.add, { borderColor: theme.colors.accent }]}
        onPress={() => router.push({ pathname: '/battle', params: { new: '1' } })}
      >
        <Icon name="plus" size={18} color={theme.colors.accentText} />
        <Text style={[styles.addText, { color: theme.colors.accentText }]}>{L().cap.projects.new}</Text>
      </Pressable>
    </View>
  );
}

function ProjectCard({ project, onPress }: { project: Battle; onPress: () => void }) {
  const theme = useTheme();
  const next = project.tasks.find((task) => !task.done);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={L().cap.projects.label(
        project.title,
        project.tasksDone,
        project.tasksTotal,
        daysLeftLabel(project.daysLeft),
      )}
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
      onPress={onPress}
    >
      <View style={styles.head}>
        <Icon name="flame" size={18} color={theme.colors.accent} />
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
          {project.title}
        </Text>
        <Text style={[styles.days, { color: project.daysLeft < 0 ? theme.colors.danger : theme.colors.accentText }]}>
          {daysLeftLabel(project.daysLeft)}
        </Text>
      </View>
      {project.why ? (
        <Text style={[styles.why, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
          « {project.why} »
        </Text>
      ) : null}
      <View style={[styles.track, { backgroundColor: theme.colors.surfaceOverlay }]}>
        <View
          style={[
            styles.fill,
            {
              width: `${Math.round(project.progress * 100)}%`,
              backgroundColor: project.pace === 'behind' ? theme.colors.danger : theme.colors.accent,
            },
          ]}
        />
      </View>
      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
        {L().cap.projects.stepsDone(project.tasksDone, project.tasksTotal)}
        {project.pace ? ` · ${PACE_LABEL[project.pace]}` : ''}
        {next ? L().cap.projects.then(next.title) : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 9 },
  card: { borderWidth: 1, borderRadius: 20, padding: 14, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  days: { fontSize: 13, fontWeight: '700' },
  why: { fontSize: 14, fontStyle: 'italic' },
  meta: { fontSize: 13 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  addText: { fontSize: 15, fontWeight: '700' },
});
