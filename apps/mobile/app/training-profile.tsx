import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../src/components/ui/Keyboard';
import { Stack, useRouter } from 'expo-router';
import {
  OBJECTIVE_KINDS,
  OBJECTIVE_NAME_MAX,
  OBJECTIVE_TEXT_MAX,
  OBJECTIVES_MAX,
  savedObjectives,
  TRAINING_EQUIPMENT,
  TRAINING_GOALS,
  TRAINING_LEVELS,
  TRAINING_PLACES,
  type TrainingObjective,
  type TrainingProfile,
} from '@nexus/types';
import { newId } from '../src/offline/id';
import { todayDateKey } from '../src/lib/format';
import { useMe, useUpdatePersonalInfo } from '../src/hooks/useUser';
import { L } from '../src/i18n';
import { useTheme } from '../src/theme/useTheme';

const MINUTES = [20, 30, 45, 60, 75, 90, 120];
const PER_WEEK = [1, 2, 3, 4, 5, 6, 7];

const DEFAULT: TrainingProfile = {
  goals: ['health'],
  level: 'intermediate',
  equipment: ['bodyweight'],
  place: 'home',
  minutes: 45,
  perWeek: 3,
  notes: null,
};

// Mel, 2026-10-06 — the training questionnaire: what Mel wants, has, where
// and for how long; the AI coach plans sessions and balancing exercises
// from it. Kept with the profile on the PC (like the weight goals).
export default function TrainingProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { data: me } = useMe();
  const update = useUpdatePersonalInfo();
  const [profile, setProfile] = useState<TrainingProfile>(DEFAULT);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!loaded && me) {
      if (me.personalInfo?.trainingProfile) setProfile(me.personalInfo.trainingProfile);
      setLoaded(true);
    }
  }, [me, loaded]);

  const patch = (next: Partial<TrainingProfile>) => setProfile((current) => ({ ...current, ...next }));
  const toggle = <T extends string>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter((value) => value !== item) : [...list, item];

  function chip(label: string, selected: boolean, onPress: () => void) {
    return (
      <Pressable
        key={label}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        onPress={onPress}
        style={[
          styles.chip,
          {
            borderRadius: theme.rounded.md,
            borderColor: selected ? theme.colors.accent : theme.colors.borderHairline,
            backgroundColor: selected ? theme.colors.accent : 'transparent',
          },
        ]}
      >
        <Text style={{ color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary, fontWeight: '500' }}>
          {label}
        </Text>
      </Pressable>
    );
  }

  const section = (title: string, hint?: string) => (
    <View style={styles.sectionHead}>
      <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{title}</Text>
      {hint ? <Text style={[styles.hint, { color: theme.colors.inkDisabled }]}>{hint}</Text> : null}
    </View>
  );

  // Story 30.3 — what Mel wants to achieve.
  const objectives = profile.objectives ?? [];
  const patchObjective = (id: string, next: Partial<TrainingObjective>) =>
    patch({ objectives: objectives.map((item) => (item.id === id ? { ...item, ...next } : item)) });
  const addObjective = () =>
    patch({
      objectives: [
        ...objectives,
        { id: newId(), name: '', kind: 'skill', today: null, target: null, checkedAt: todayDateKey() },
      ],
    });

  const objectiveField = (value: string, onChange: (text: string) => void, label: string, maxLength: number) => (
    <TextField
      accessibilityLabel={label}
      value={value}
      onChangeText={onChange}
      placeholder={label}
      placeholderTextColor={theme.colors.inkDisabled}
      maxLength={maxLength}
      style={[
        styles.field,
        { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md, color: theme.colors.inkPrimary },
      ]}
    />
  );

  function save(): void {
    const before = me?.personalInfo?.trainingProfile?.objectives;
    const { objectives: edited = [], ...rest } = profile;
    const kept = savedObjectives(edited, before ?? [], todayDateKey());
    update.mutate({
      trainingProfile: {
        ...rest,
        notes: profile.notes?.trim() || null,
        // Not sent when there never was one: an older server refuses the field.
        ...((kept.length > 0 || before) && { objectives: kept }),
      },
    });
    router.back();
  }

  return (
    <>
      <Stack.Screen options={{ title: L().sport.profile.title }} />
      <KeyboardAwareScrollView
        style={{ backgroundColor: theme.colors.surfaceBase }}
        contentContainerStyle={styles.content}
      >
        <Text style={[styles.intro, { color: theme.colors.inkSecondary }]}>
          {L().sport.profile.intro}
        </Text>
        {section(L().sport.profile.goalsTitle, L().sport.profile.severalChoices)}
        <View style={styles.chips}>
          {TRAINING_GOALS.map((goal) =>
            chip(L().sport.profile.goals[goal], profile.goals.includes(goal), () => {
              const goals = toggle(profile.goals, goal);
              if (goals.length > 0) patch({ goals });
            }),
          )}
        </View>
        {section(L().sport.profile.objectivesTitle, L().sport.profile.objectivesHint)}
        {objectives.map((objective) => (
          <View
            key={objective.id}
            style={[styles.objective, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
          >
            {objectiveField(
              objective.name,
              (name) => patchObjective(objective.id, { name }),
              L().sport.profile.objectiveName,
              OBJECTIVE_NAME_MAX,
            )}
            <View style={styles.chips}>
              {OBJECTIVE_KINDS.map((kind) =>
                chip(L().sport.profile.objectiveKinds[kind], objective.kind === kind, () =>
                  patchObjective(objective.id, { kind }),
                ),
              )}
            </View>
            {objectiveField(
              objective.today ?? '',
              (today) => patchObjective(objective.id, { today }),
              L().sport.profile.objectiveToday,
              OBJECTIVE_TEXT_MAX,
            )}
            {objectiveField(
              objective.target ?? '',
              (target) => patchObjective(objective.id, { target }),
              L().sport.profile.objectiveTarget,
              OBJECTIVE_TEXT_MAX,
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().sport.profile.objectiveRemoveLabel(objective.name)}
              style={styles.objectiveLink}
              onPress={() => patch({ objectives: objectives.filter((item) => item.id !== objective.id) })}
            >
              <Text style={{ color: theme.colors.danger, fontWeight: '600' }}>{L().sport.profile.objectiveRemove}</Text>
            </Pressable>
          </View>
        ))}
        {objectives.length < OBJECTIVES_MAX ? (
          <Pressable accessibilityRole="button" style={styles.objectiveLink} onPress={addObjective}>
            <Text style={{ color: theme.colors.accentText, fontWeight: '600' }}>{L().sport.profile.objectiveAdd}</Text>
          </Pressable>
        ) : null}
        {section(L().sport.profile.levelTitle)}
        <View style={styles.chips}>
          {TRAINING_LEVELS.map((level) => chip(L().sport.profile.levels[level], profile.level === level, () => patch({ level })))}
        </View>
        {section(L().sport.profile.equipmentTitle, L().sport.profile.equipmentHint)}
        <View style={styles.chips}>
          {TRAINING_EQUIPMENT.map((item) =>
            chip(L().sport.profile.equipment[item], profile.equipment.includes(item), () =>
              patch({ equipment: toggle(profile.equipment, item) }),
            ),
          )}
        </View>
        {section(L().sport.profile.placeTitle)}
        <View style={styles.chips}>
          {TRAINING_PLACES.map((place) => chip(L().sport.profile.places[place], profile.place === place, () => patch({ place })))}
        </View>
        {section(L().sport.profile.minutesTitle)}
        <View style={styles.chips}>
          {MINUTES.map((minutes) => chip(`${minutes} min`, profile.minutes === minutes, () => patch({ minutes })))}
        </View>
        {section(L().sport.profile.perWeekTitle)}
        <View style={styles.chips}>
          {PER_WEEK.map((perWeek) => chip(String(perWeek), profile.perWeek === perWeek, () => patch({ perWeek })))}
        </View>
        {section(L().sport.profile.notesTitle, L().sport.profile.notesHint)}
        <TextField
          value={profile.notes ?? ''}
          onChangeText={(notes) => patch({ notes })}
          placeholder={L().sport.profile.notesPlaceholder}
          placeholderTextColor={theme.colors.inkDisabled}
          multiline
          maxLength={1000}
          style={[
            styles.notes,
            {
              borderColor: theme.colors.borderHairline,
              borderRadius: theme.rounded.md,
              color: theme.colors.inkPrimary,
            },
          ]}
        />
        <Pressable
          accessibilityRole="button"
          style={[styles.save, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
          onPress={save}
        >
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().sport.profile.save}</Text>
        </Pressable>
      </KeyboardAwareScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 10 },
  intro: { fontSize: 13 },
  sectionHead: { marginTop: 8, gap: 2 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  hint: { fontSize: 11 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, paddingHorizontal: 12, minHeight: 38, justifyContent: 'center' },
  notes: { borderWidth: 1, minHeight: 80, padding: 12, fontSize: 15, textAlignVertical: 'top' },
  objective: { borderWidth: 1, padding: 10, gap: 8 },
  field: { borderWidth: 1, minHeight: 48, paddingHorizontal: 12, fontSize: 15 },
  objectiveLink: { minHeight: 44, justifyContent: 'center' },
  save: { minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  saveText: { fontSize: 16, fontWeight: '600' },
});
