import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { SaveCardRequest } from '@nexus/types';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { formStyles as styles } from '../../src/components/memoire/formStyles';
import { useCard, useSaveCard } from '../../src/hooks/useMemoire';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Read when shown, in the language in use.
const kinds = () =>
  [
    { value: 'notion', label: L().notes.cards.notion },
    { value: 'stumble', label: L().notes.cards.stumble },
  ] as const;
const contexts = () =>
  [
    { value: 'none', label: L().notes.cards.none },
    { value: 'school', label: L().notes.cards.school },
    { value: 'work', label: L().notes.cards.work },
  ] as const;

// New or edited knowledge card / coding stumble (Story 17.3, FR-36).
export default function CardEditScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data: card } = useCard(id ?? '');
  const saveCard = useSaveCard();
  const [kind, setKind] = useState<'notion' | 'stumble'>('notion');
  const [context, setContext] = useState<'none' | 'school' | 'work'>('none');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [problem, setProblem] = useState('');
  const [fix, setFix] = useState('');
  const [project, setProject] = useState('');
  const [source, setSource] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (card) {
      setKind(card.kind);
      setContext(card.context ?? 'none');
      setTitle(card.title);
      setBody(card.body);
      setProblem(card.problem ?? '');
      setFix(card.fix ?? '');
      setProject(card.project ?? '');
      setSource(card.source ?? '');
    }
  }, [card]);

  function save(): void {
    if (!title.trim() || !body.trim()) {
      setError(L().notes.cards.needed);
      return;
    }
    const input: SaveCardRequest = {
      kind,
      title: title.trim(),
      body: body.trim(),
      problem: kind === 'stumble' ? problem.trim() || null : null,
      fix: kind === 'stumble' ? fix.trim() || null : null,
      source: source.trim() || null,
      project: kind === 'stumble' ? project.trim() || null : null,
      context: context === 'none' ? null : context,
    };
    saveCard.mutate(
      { ...(id ? { id } : {}), input },
      { onSuccess: () => router.back(), onError: () => setError(L().notes.cards.saveFailed) },
    );
  }

  const inputStyle = [styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }];

  function field(label: string, value: string, onChange: (text: string) => void, multiline = false) {
    return (
      <View style={styles.field}>
        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{label}</Text>
        <TextField
          value={value}
          onChangeText={onChange}
          accessibilityLabel={label}
          multiline={multiline}
          style={[...inputStyle, multiline && styles.multiline]}
        />
      </View>
    );
  }

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
    >
      <Stack.Screen options={{ title: id ? L().notes.cards.editTitle : L().notes.cards.newTitle }} />
      <SegmentedControl options={kinds()} value={kind} onChange={setKind} />
      {field('TITRE', title, setTitle)}
      {field('TEXTE', body, setBody, true)}
      {kind === 'stumble' ? (
        <>
          {field('PROBLÈME', problem, setProblem, true)}
          {field('SOLUTION', fix, setFix, true)}
          {field('PROJET', project, setProject)}
        </>
      ) : null}
      {field(L().notes.cards.learnedFrom, source, setSource)}
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().notes.cards.context}</Text>
      <SegmentedControl options={contexts()} value={context} onChange={setContext} />
      {error ? <Text style={[styles.error, { color: theme.colors.danger }]}>{error}</Text> : null}
      <Pressable
        accessibilityRole="button"
        disabled={saveCard.isPending}
        style={[styles.save, { backgroundColor: theme.colors.accent }]}
        onPress={save}
      >
        <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
      </Pressable>
    </KeyboardAwareScrollView>
  );
}
