import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  checkInDue,
  OBJECTIVE_TEXT_MAX,
  PROPOSAL_SECTIONS,
  withCheckIn,
  type ProposalSection,
  type ProposedExercise,
  type SessionProposals,
  type TrainingObjective,
} from '@nexus/types';
import { KeyboardModal } from '../ui/Keyboard';
import { TextField } from '../ui/TextField';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { useMe, useUpdatePersonalInfo } from '../../hooks/useUser';
import { useSessionSections } from '../../hooks/useSessionSections';
import { TRAINING_KEY } from '../../hooks/useTraining';
import { todayDateKey } from '../../lib/format';
import { acceptProposals, proposeForSession } from '../../training/session-proposals';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

function amount(item: ProposedExercise): string {
  const work =
    item.durationSec !== null
      ? item.durationSec < 120
        ? `${item.durationSec} s`
        : `${Math.round(item.durationSec / 60)} min`
      : item.reps !== null
        ? L().sport.proposals.reps(item.reps)
        : null;
  if (work === null) return item.sets > 1 ? `${item.sets} ×` : '';
  return item.sets > 1 ? `${item.sets} × ${work}` : work;
}

// Story 30.3 — the coach's warm-up, skill work and stretches for a session:
// three groups, each added or ignored; nothing enters the session without
// « Ajouter ». An objective not confirmed for 3 weeks is asked about here (the
// proposal doesn't wait for the answer).
export function CoachProposalSheet({
  open,
  workoutId,
  onClose,
  onAdded,
}: {
  open: boolean;
  workoutId: string;
  onClose: () => void;
  onAdded: (section: ProposalSection) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me, isPending } = useMe();
  const update = useUpdatePersonalInfo();
  const profile = me?.personalInfo?.trainingProfile ?? null;
  const { nameOf } = useSessionSections();
  const texts = L().sport.proposals;
  const [proposals, setProposals] = useState<SessionProposals | null>(null);
  const [answered, setAnswered] = useState<Partial<Record<ProposalSection, 'added' | 'ignored'>>>({});
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What is typed in « Où en es-tu ? », by objective.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [checkedIn, setCheckedIn] = useState(false);
  // A closed or replaced request's answer is dropped.
  const request = useRef(0);

  const due = (profile?.objectives ?? []).filter((objective) => checkInDue(objective, todayDateKey()));

  async function propose(): Promise<void> {
    const mine = ++request.current;
    setLoading(true);
    setError(null);
    setProposals(null);
    setAnswered({});
    try {
      const next = await proposeForSession(workoutId, profile);
      if (mine === request.current) setProposals(next);
    } catch (err) {
      if (mine === request.current) {
        setError(err instanceof Error && err.message ? err.message : L().sport.planner.noAnswer);
      }
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }

  useEffect(() => {
    if (open && !isPending) void propose();
    if (!open) {
      request.current += 1;
      setProposals(null);
      setError(null);
      setLoading(false);
      setDrafts({});
      setCheckedIn(false);
    }
    // Once per opening (once the profile is read).
  }, [open, isPending]);

  function saveCheckIn(objective: TrainingObjective): void {
    if (!profile?.objectives) return;
    const text = drafts[objective.id] ?? objective.today ?? '';
    update.mutate({
      trainingProfile: { ...profile, objectives: withCheckIn(profile.objectives, objective.id, text, todayDateKey()) },
    });
    setCheckedIn(true);
  }

  async function accept(section: ProposalSection): Promise<void> {
    if (!proposals || adding) return;
    setAdding(true);
    setError(null);
    try {
      await acceptProposals(workoutId, section, proposals[section]);
      setAnswered((current) => ({ ...current, [section]: 'added' }));
      onAdded(section);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : texts.notAdded);
    } finally {
      // Whatever got in before a failure shows too.
      await queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
      setAdding(false);
    }
  }

  function openProfile(): void {
    onClose();
    router.push('/training-profile');
  }

  const link = (label: string, onPress: () => void, color = theme.colors.accentText) => (
    <Pressable accessibilityRole="button" style={styles.link} onPress={onPress}>
      <Text style={[styles.linkText, { color }]}>{label}</Text>
    </Pressable>
  );

  const hint = (text: string) => <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{text}</Text>;

  function groupCard(section: ProposalSection, items: ProposedExercise[]) {
    const state = answered[section];
    return (
      <View key={section} style={[styles.group, { borderColor: theme.colors.borderHairline }]}>
        <Text accessibilityRole="header" style={[styles.groupName, { color: theme.colors.inkPrimary }]}>
          {nameOf(section)}
        </Text>
        {items.length === 0 ? hint(texts.emptyGroup) : null}
        {state === 'ignored'
          ? null
          : items.map((item) => (
              <View key={item.name} style={styles.item}>
                <Text style={[styles.itemName, { color: theme.colors.inkPrimary }]}>
                  {item.name}
                  {item.exerciseId ? '' : ` · ${texts.newExercise}`}
                </Text>
                {amount(item) ? (
                  <Text style={[styles.itemAmount, { color: theme.colors.accentText }]}>{amount(item)}</Text>
                ) : null}
                {item.why ? hint(item.why) : null}
              </View>
            ))}
        {items.length === 0 ? null : state ? (
          <Text
            style={[styles.state, { color: state === 'added' ? theme.colors.successText : theme.colors.inkSecondary }]}
          >
            {state === 'added' ? texts.added : texts.ignored}
          </Text>
        ) : (
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={texts.addGroup(nameOf(section))}
              accessibilityState={{ disabled: adding }}
              disabled={adding}
              style={[styles.add, { backgroundColor: theme.colors.accent }, adding && styles.disabled]}
              onPress={() => void accept(section)}
            >
              <Text style={[styles.linkText, { color: theme.colors.accentForeground }]}>{texts.add}</Text>
            </Pressable>
            {link(texts.ignore, () => setAnswered((current) => ({ ...current, [section]: 'ignored' })))}
          </View>
        )}
      </View>
    );
  }

  return (
    <KeyboardModal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <View
        ref={keyboard.ref}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            paddingBottom: (keyboard.overlap > 0 ? keyboard.overlap : insets.bottom) + 16,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{texts.title}</Text>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {due.map((objective) => (
            <View key={objective.id} style={[styles.group, { borderColor: theme.colors.accent }]}>
              <Text style={[styles.groupName, { color: theme.colors.inkPrimary }]}>
                {texts.checkIn(objective.name)}
              </Text>
              {objective.target ? hint(texts.aim(objective.target)) : null}
              <TextField
                accessibilityLabel={texts.checkIn(objective.name)}
                value={drafts[objective.id] ?? objective.today ?? ''}
                onChangeText={(text) => setDrafts((current) => ({ ...current, [objective.id]: text }))}
                placeholder={L().sport.profile.objectiveToday}
                placeholderTextColor={theme.colors.inkDisabled}
                maxLength={OBJECTIVE_TEXT_MAX}
                multiline
                style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
              />
              {link(texts.saveCheckIn, () => saveCheckIn(objective))}
            </View>
          ))}
          {checkedIn ? hint(texts.checkedIn) : null}

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={theme.colors.accentText} />
              {hint(texts.preparing)}
            </View>
          ) : null}
          {proposals ? PROPOSAL_SECTIONS.map((section) => groupCard(section, proposals[section])) : null}
          {error ? <Text style={[styles.hint, { color: theme.colors.danger }]}>{error}</Text> : null}
          {!loading && (profile?.objectives ?? []).length === 0 ? hint(texts.noObjective) : null}

          {loading || adding
            ? null
            : link(proposals ? L().sport.planner.another : L().common.retry, () => void propose())}
          {link(L().sport.planner.profile, openProfile)}
        </ScrollView>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: '600' },
  body: { gap: 10 },
  hint: { fontSize: 13, lineHeight: 18 },
  loading: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  group: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  groupName: { fontSize: 16, fontWeight: '700' },
  item: { gap: 2 },
  itemName: { fontSize: 15, fontWeight: '600' },
  itemAmount: { fontSize: 13, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  add: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  state: { fontSize: 14, fontWeight: '600' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15 },
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
  linkText: { fontSize: 14, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
