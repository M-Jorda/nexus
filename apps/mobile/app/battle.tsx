import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../src/components/ui/TextField';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { Battle, Task } from '@nexus/types';
import { Icon } from '../src/components/ui/Icon';
import { DateField } from '../src/components/ui/DateField';
import { DragHandle, DragList, DragScroll } from '../src/components/ui/DragList';
import { useDeleteTask, useSaveTask } from '../src/hooks/useMemoire';
import {
  useActiveBattles,
  useBattle,
  useCreateBattle,
  useFinishBattle,
  useReorderSteps,
  useUpdateBattle,
} from '../src/hooks/useVoies';
import { PACE_LABEL, daysLeftLabel, deadlinePresets, longDay } from '../src/lib/battle';
import { nextSmallAction } from '../src/lib/project-ai';
import { todayDateKey } from '../src/lib/format';
import { addDaysKey } from '../src/lib/week';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';

// Epic 23 — La Voie, le Feu: the battle and its steps (tasks). Mel,
// 2026-10-10 — Cap, « Mes projets »: one project of several (?id=; none →
// the nearest deadline, ?new=1 → a new one), its why and its reward; the
// steps edited, deleted and dragged into order; « Je bloque » asks the AI
// for the next small action.
export default function ProjectScreen() {
  const params = useLocalSearchParams<{ id?: string; new?: string }>();
  const { data: actives, isLoading: listLoading } = useActiveBattles();
  const id = params.new ? undefined : (params.id ?? actives?.[0]?.id);
  const { data: project, isLoading } = useBattle(id);
  if (listLoading || (id && isLoading)) return null;
  return project ? <ProjectView project={project} /> : <NewProject />;
}

function useInputStyle() {
  const theme = useTheme();
  return [styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }];
}

function Button({
  label,
  onPress,
  kind = 'plain',
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'plain' | 'danger';
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={[
        styles.button,
        kind === 'primary'
          ? { backgroundColor: theme.colors.accent }
          : { borderColor: theme.colors.borderHairline, borderWidth: 1 },
        disabled && styles.disabled,
      ]}
      onPress={onPress}
    >
      <Text
        style={[
          styles.buttonText,
          {
            color:
              kind === 'primary'
                ? theme.colors.accentForeground
                : kind === 'danger'
                  ? theme.colors.danger
                  : theme.colors.inkPrimary,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function DeadlinePicker({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const theme = useTheme();
  const today = todayDateKey();
  return (
    <>
      <View style={styles.chips}>
        {deadlinePresets(today).map((preset) => {
          const selected = preset.key === value;
          return (
            <Pressable
              key={preset.key}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(preset.key)}
              style={[
                styles.chip,
                selected
                  ? { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent }
                  : { borderColor: theme.colors.borderHairline },
              ]}
            >
              <Text style={{ color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary }}>
                {preset.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <DateField label={L().cap.battle.pickDate} value={value} onChange={onChange} minimumDate={today} />
    </>
  );
}

// The fields a project is made of, new or edited.
function ProjectFields({
  draft,
  onChange,
}: {
  draft: { title: string; why: string; deadline: string; reward: string };
  onChange: (patch: Partial<{ title: string; why: string; deadline: string; reward: string }>) => void;
}) {
  const theme = useTheme();
  const inputStyle = useInputStyle();
  const label = (text: string) => <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{text}</Text>;
  return (
    <>
      {label(L().cap.battleForm.project)}
      <TextField
        value={draft.title}
        onChangeText={(title) => onChange({ title })}
        placeholder={L().cap.battle.titlePlaceholder}
        placeholderTextColor={theme.colors.inkSecondary}
        accessibilityLabel={L().cap.battle.project}
        style={inputStyle}
      />
      {label(L().cap.battleForm.why)}
      <TextField
        value={draft.why}
        onChangeText={(why) => onChange({ why })}
        placeholder={L().cap.battle.whyPlaceholder}
        placeholderTextColor={theme.colors.inkSecondary}
        accessibilityLabel={L().cap.battle.whyLabel}
        maxLength={300}
        style={inputStyle}
      />
      {label(L().cap.battle.deadline)}
      <DeadlinePicker value={draft.deadline} onChange={(deadline) => onChange({ deadline })} />
      {label(L().cap.battle.rewardTitle)}
      <TextField
        value={draft.reward}
        onChangeText={(reward) => onChange({ reward })}
        placeholder={L().cap.battle.rewardPlaceholder}
        placeholderTextColor={theme.colors.inkSecondary}
        accessibilityLabel={L().cap.battle.rewardLabel}
        maxLength={200}
        style={inputStyle}
      />
    </>
  );
}

function NewProject() {
  const theme = useTheme();
  const router = useRouter();
  const createBattle = useCreateBattle();
  const presets = deadlinePresets(todayDateKey());
  const [draft, setDraft] = useState({
    title: '',
    why: '',
    deadline: presets[1]?.key ?? presets[0]?.key ?? addDaysKey(todayDateKey(), 30),
    reward: '',
  });
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    if (!draft.title.trim()) return setError(L().cap.battle.nameIt);
    setError(null);
    createBattle.mutate(
      { title: draft.title.trim(), deadline: draft.deadline, why: draft.why, reward: draft.reward },
      {
        onSuccess: (newId) => router.replace({ pathname: '/battle', params: { id: newId } }),
        onError: () => setError(L().cap.battle.notSaved),
      },
    );
  };
  return (
    <DragScroll
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: L().cap.battle.newProject }} />
      <Text style={[styles.lead, { color: theme.colors.inkSecondary }]}>{L().cap.battle.intro}</Text>
      <ProjectFields draft={draft} onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))} />
      {error ? <Text style={[styles.body, { color: theme.colors.danger }]}>{error}</Text> : null}
      <Button label={L().cap.battle.launch} onPress={start} kind="primary" />
    </DragScroll>
  );
}

function ProjectView({ project }: { project: Battle }) {
  const theme = useTheme();
  const router = useRouter();
  const inputStyle = useInputStyle();
  const saveTask = useSaveTask();
  const deleteTask = useDeleteTask();
  const reorder = useReorderSteps();
  const updateBattle = useUpdateBattle();
  const finishBattle = useFinishBattle();
  const [step, setStep] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: '', why: '', deadline: '', reward: '' });
  const [error, setError] = useState<string | null>(null);
  // The step being edited, and its text.
  const [stepEdit, setStepEdit] = useState<{ id: string; title: string } | null>(null);
  const [steps, setSteps] = useState<Task[] | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<{ action: string; why: string } | null>(null);
  // The steps as dragged until the list re-reads them.
  const shown = steps ?? project.tasks;

  const addStep = (title: string, position = project.tasks.length) => {
    const text = title.trim();
    if (!text) return;
    saveTask.mutate({ input: { title: text, battleId: project.id, position } });
  };
  const confirm = (message: string, action: string, onYes: () => void, destructive = false) =>
    Alert.alert(message, project.title, [
      { text: L().common.cancel, style: 'cancel' },
      { text: action, style: destructive ? 'destructive' : 'default', onPress: onYes },
    ]);

  async function stuck(): Promise<void> {
    setSuggesting(true);
    setSuggestion(null);
    try {
      setSuggestion(await nextSmallAction(project));
    } catch {
      Alert.alert(L().cap.battle.stuckTitle, L().cap.battle.aiFailed);
    } finally {
      setSuggesting(false);
    }
  }

  // The suggested action goes right before the first step left to do.
  function takeSuggestion(): void {
    if (!suggestion) return;
    const firstOpen = project.tasks.findIndex((task) => !task.done);
    const at = firstOpen < 0 ? project.tasks.length : firstOpen;
    const ids = project.tasks.map((task) => task.id);
    saveTask.mutate(
      { input: { title: suggestion.action, battleId: project.id, position: at } },
      {
        onSuccess: (newId) => {
          ids.splice(at, 0, newId);
          reorder.mutate(ids);
        },
      },
    );
    setSuggestion(null);
  }

  function finish(): void {
    confirm(L().cap.battle.finishQuestion, L().cap.battle.finished, () => {
      finishBattle.mutate({ id: project.id, status: 'won' });
      Alert.alert(
        L().cap.battle.bravo,
        project.reward ? L().cap.battle.rewardPlanned(project.reward) : L().cap.battle.rewardNone,
        [{ text: L().cap.battle.thanks, onPress: () => router.back() }],
      );
    });
  }

  return (
    <DragScroll
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: L().cap.battle.project }} />
      {editing ? (
        <View style={styles.editBox}>
          <ProjectFields draft={draft} onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))} />
          {error ? <Text style={[styles.body, { color: theme.colors.danger }]}>{error}</Text> : null}
          <View style={styles.editActions}>
            <View style={styles.flex}>
              <Button label={L().common.cancel} onPress={() => setEditing(false)} />
            </View>
            <View style={styles.flex}>
              <Button
                label={L().common.save}
                kind="primary"
                onPress={() => {
                  if (!draft.title.trim()) return setError(L().cap.battle.nameIt);
                  setError(null);
                  updateBattle.mutate({
                    id: project.id,
                    input: {
                      title: draft.title.trim(),
                      deadline: draft.deadline,
                      why: draft.why,
                      reward: draft.reward,
                    },
                  });
                  setEditing(false);
                }}
              />
            </View>
          </View>
        </View>
      ) : (
        <>
          <View style={styles.header}>
            <Icon name="flame" size={22} color={theme.colors.accent} />
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{project.title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().cap.battle.edit}
              hitSlop={8}
              onPress={() => {
                setDraft({
                  title: project.title,
                  why: project.why ?? '',
                  deadline: project.deadline,
                  reward: project.reward ?? '',
                });
                setError(null);
                setEditing(true);
              }}
            >
              <Icon name="edit" size={20} color={theme.colors.inkSecondary} />
            </Pressable>
          </View>
          {project.why ? <Text style={[styles.why, { color: theme.colors.inkPrimary }]}>« {project.why} »</Text> : null}
          <Text
            style={[styles.body, { color: project.daysLeft < 0 ? theme.colors.danger : theme.colors.inkSecondary }]}
          >
            {L().cap.battle.deadlineLine(daysLeftLabel(project.daysLeft), longDay(project.deadline))}
          </Text>
          {project.reward ? (
            <Text style={[styles.body, { color: theme.colors.accentText }]}>
              {L().cap.battle.reward(project.reward)}
            </Text>
          ) : null}
        </>
      )}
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
        <View
          style={[
            styles.marker,
            { left: `${Math.round(project.elapsed * 100)}%`, backgroundColor: theme.colors.inkSecondary },
          ]}
        />
      </View>
      <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>
        {L().cap.battle.progress(project.tasksDone, project.tasksTotal, Math.round(project.elapsed * 100))}
        {project.pace ? ` · ${PACE_LABEL[project.pace]}` : ''}
      </Text>

      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.battle.steps}</Text>
      <View style={styles.addRow}>
        <TextField
          value={step}
          onChangeText={setStep}
          onSubmitEditing={() => {
            addStep(step);
            setStep('');
          }}
          returnKeyType="done"
          placeholder={L().cap.battle.newStep}
          placeholderTextColor={theme.colors.inkSecondary}
          accessibilityLabel={L().cap.battle.newStep}
          style={[...inputStyle, styles.flex]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().cap.battle.addStep}
          style={[styles.add, { backgroundColor: theme.colors.accent }]}
          onPress={() => {
            addStep(step);
            setStep('');
          }}
        >
          <Icon name="plus" size={20} color={theme.colors.accentForeground} />
        </Pressable>
      </View>
      {shown.length > 1 ? (
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
          Touche une étape pour la modifier ; appui long (ou ⠿) pour la déplacer.
        </Text>
      ) : null}
      <DragList
        data={shown}
        keyOf={(task) => task.id}
        onReorder={(next) => {
          setSteps(next);
          reorder.mutate(
            next.map((task) => task.id),
            { onSettled: () => setSteps(null) },
          );
        }}
        renderRow={(task, row) =>
          stepEdit?.id === task.id ? (
            <View style={[styles.stepEdit, { borderColor: theme.colors.accent }]}>
              <TextField
                value={stepEdit.title}
                onChangeText={(title) => setStepEdit({ id: task.id, title })}
                accessibilityLabel={L().cap.battle.stepText}
                autoFocus
                style={inputStyle}
              />
              <View style={styles.editActions}>
                <View style={styles.flex}>
                  <Button
                    label={L().cap.battle.delete}
                    kind="danger"
                    onPress={() =>
                      confirm(
                        L().cap.battle.deleteQuestion(task.title),
                        L().cap.battle.delete,
                        () => {
                          deleteTask.mutate(task.id);
                          setStepEdit(null);
                        },
                        true,
                      )
                    }
                  />
                </View>
                <View style={styles.flex}>
                  <Button
                    label="OK"
                    kind="primary"
                    disabled={!stepEdit.title.trim()}
                    onPress={() => {
                      saveTask.mutate({ id: task.id, input: { title: stepEdit.title.trim() } });
                      setStepEdit(null);
                    }}
                  />
                </View>
              </View>
            </View>
          ) : (
            <View
              style={[styles.step, row.active && { backgroundColor: theme.colors.surfaceOverlay, borderRadius: 10 }]}
            >
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: task.done }}
                accessibilityLabel={task.title}
                hitSlop={6}
                onPress={() =>
                  saveTask.mutate({
                    id: task.id,
                    input: { title: task.title, dueDate: task.dueDate, dueTime: task.dueTime, done: !task.done },
                  })
                }
              >
                <Icon
                  name={task.done ? 'checkSquare' : 'square'}
                  size={22}
                  color={task.done ? theme.colors.accent : theme.colors.inkSecondary}
                />
              </Pressable>
              <Pressable
                style={styles.flex}
                accessibilityHint={L().cap.battle.stepHint}
                onPress={() => setStepEdit({ id: task.id, title: task.title })}
                onLongPress={row.drag}
                delayLongPress={250}
              >
                <Text
                  style={[
                    styles.stepText,
                    { color: task.done ? theme.colors.inkSecondary : theme.colors.inkPrimary },
                    task.done ? styles.done : null,
                  ]}
                >
                  {task.title}
                </Text>
              </Pressable>
              <DragHandle row={row} label={task.title} />
            </View>
          )
        }
      />

      {/* Mel, 2026-10-10 — the next small action, from the AI. */}
      {suggestion ? (
        <View style={[styles.suggestion, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <Text style={[styles.stepText, { color: theme.colors.inkPrimary, fontWeight: '700' }]}>
            👉 {suggestion.action}
          </Text>
          {suggestion.why ? (
            <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{suggestion.why}</Text>
          ) : null}
          <View style={styles.editActions}>
            <View style={styles.flex}>
              <Button label={L().cap.battle.otherIdea} onPress={() => void stuck()} />
            </View>
            <View style={styles.flex}>
              <Button label={L().cap.battle.addStep} kind="primary" onPress={takeSuggestion} />
            </View>
          </View>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={suggesting}
          style={[styles.stuck, { borderColor: theme.colors.accent }]}
          onPress={() => void stuck()}
        >
          {suggesting ? (
            <ActivityIndicator color={theme.colors.accentText} />
          ) : (
            <Text style={[styles.stuckText, { color: theme.colors.accentText }]}>{L().cap.battle.stuck}</Text>
          )}
        </Pressable>
      )}
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().cap.battle.dictateHint}</Text>

      <View style={styles.actions}>
        <Button label={L().cap.battle.finish} onPress={finish} kind="primary" />
        <Button
          label={L().cap.battle.postpone}
          onPress={() => updateBattle.mutate({ id: project.id, input: { deadline: addDaysKey(project.deadline, 7) } })}
        />
        <Button
          label={L().cap.battle.abandon}
          kind="danger"
          onPress={() =>
            confirm(
              L().cap.battle.abandonQuestion,
              L().cap.battle.abandon,
              () => {
                finishBattle.mutate({ id: project.id, status: 'abandoned' });
                router.back();
              },
              true,
            )
          }
        />
      </View>
    </DragScroll>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 48 },
  lead: { fontSize: 15, marginBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 22, fontWeight: '800', flex: 1 },
  why: { fontSize: 15, fontStyle: 'italic', lineHeight: 21 },
  body: { fontSize: 15 },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 16 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 48, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  track: { height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 6 },
  fill: { height: 10, borderRadius: 5 },
  marker: { position: 'absolute', top: 0, width: 2, height: 10 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  stepEdit: { borderWidth: 1.5, borderRadius: 12, padding: 8, gap: 8, marginVertical: 4 },
  stepText: { fontSize: 16 },
  done: { textDecorationLine: 'line-through' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  flex: { flex: 1 },
  add: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 13 },
  editBox: { gap: 8 },
  editActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  actions: { gap: 8, marginTop: 24 },
  button: { minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  suggestion: { borderRadius: 12, padding: 12, gap: 6, marginTop: 8 },
  stuck: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  stuckText: { fontSize: 15, fontWeight: '700' },
});
