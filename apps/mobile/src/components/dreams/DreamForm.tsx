import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import type { Dream } from '@nexus/types';
import { useDreamsList } from '../../hooks/useDreams';
import { useMentionTracking } from '../../hooks/usePeople';
import { MentionPicker } from '../people/MentionPicker';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// epics.md's literal example set (Story 4.3); the emotions already used in
// Mel's dreams are offered too (Story 4.1: custom emotions need no table).
// Read when shown, in the language in use.
const defaultEmotions = (): string[] => [L().notes.dreamScreens.fear, L().notes.dreamScreens.joy, L().notes.dreamScreens.sadness, L().notes.dreamScreens.curiosity, L().notes.dreamScreens.calm];

export interface DreamDraft {
  title: string | undefined;
  narrative: string;
  emotions: string[];
  symbols: string[];
  clarityRating: number | undefined;
}

// The dream form shared by the new-dream screen and the edit sheet: title,
// narrative (with @mentions), emotions (their own sheet), symbols, clarity.
// `onSubmit` saves and returns the dream's id (mentions are attached to it),
// or null when the save failed. `resetKey` re-fills the form from `initial`.
export function DreamForm({
  initial,
  resetKey,
  autoFocus,
  saving,
  onSubmit,
}: {
  initial?: Dream;
  resetKey?: unknown;
  autoFocus?: boolean;
  saving: boolean;
  onSubmit: (draft: DreamDraft) => Promise<string | null>;
}) {
  const theme = useTheme();
  const mentions = useMentionTracking('dream');
  const { data: allDreams } = useDreamsList();

  const [title, setTitle] = useState(initial?.title ?? '');
  const [narrative, setNarrative] = useState(initial?.narrative ?? '');
  const [emotions, setEmotions] = useState<string[]>(initial?.emotions ?? []);
  const [symbols, setSymbols] = useState<string[]>(initial?.symbols ?? []);
  const [symbolInput, setSymbolInput] = useState('');
  const [clarityRating, setClarityRating] = useState<number | null>(initial?.clarityRating ?? null);
  const [emotionsOpen, setEmotionsOpen] = useState(false);
  const [customEmotion, setCustomEmotion] = useState('');

  useEffect(() => {
    setTitle(initial?.title ?? '');
    setNarrative(initial?.narrative ?? '');
    setEmotions(initial?.emotions ?? []);
    setSymbols(initial?.symbols ?? []);
    setClarityRating(initial?.clarityRating ?? null);
    mentions.reset();
    // Deliberate dependencies: refill on a new key or dream only.
  }, [resetKey, initial]);

  const emotionPresets = useMemo(
    () => [...new Set([...defaultEmotions(), ...(allDreams ?? []).flatMap((d) => d.emotions)])],
    [allDreams],
  );

  const toggleEmotion = (emotion: string) =>
    setEmotions((prev) => (prev.includes(emotion) ? prev.filter((e) => e !== emotion) : [...prev, emotion]));
  const addTo = (setList: (update: (prev: string[]) => string[]) => void, value: string, clear: () => void) => {
    const trimmed = value.trim();
    if (trimmed.length === 0) return;
    setList((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    clear();
  };

  const trimmedNarrative = narrative.trim();
  const disabled = saving || trimmedNarrative.length === 0;
  const inputStyle = [
    styles.input,
    { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md, color: theme.colors.inkPrimary },
  ];
  const label = (text: string) => <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{text}</Text>;

  async function save(): Promise<void> {
    if (disabled) return;
    const id = await onSubmit({
      title: title.trim() || undefined,
      narrative: trimmedNarrative,
      emotions,
      symbols,
      clarityRating: clarityRating ?? undefined,
    });
    if (id) mentions.createMentionsFor(id, trimmedNarrative);
  }

  return (
    <>
      {label(L().notes.dreamScreens.title)}
      <TextField value={title} onChangeText={setTitle} maxLength={200} style={inputStyle} />

      {label(L().notes.dreamScreens.story)}
      <MentionPicker
        autoFocus={autoFocus}
        multiline
        maxLength={10000}
        value={narrative}
        onChangeText={setNarrative}
        onMention={mentions.onMention}
        placeholder={L().notes.dreamScreens.storyPlaceholder}
        style={[...inputStyle, styles.textarea]}
      />

      {label(L().notes.dreamScreens.emotions)}
      <Pressable
        accessibilityRole="button"
        style={[styles.emotionsButton, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
        onPress={() => setEmotionsOpen(true)}
      >
        <Text style={[styles.emotionsButtonText, { color: theme.colors.inkPrimary }]}>
          {emotions.length > 0 ? emotions.join(', ') : L().notes.dreamScreens.pickEmotions}
        </Text>
      </Pressable>

      {label(L().notes.dreamScreens.symbols)}
      {symbols.length > 0 && (
        <View style={styles.chipRow}>
          {symbols.map((symbol) => (
            <Pressable
              key={symbol}
              accessibilityLabel={L().notes.dreamScreens.removeSymbol(symbol)}
              style={[
                styles.symbolChip,
                { backgroundColor: theme.colors.surfaceOverlay, borderRadius: theme.rounded.full },
              ]}
              onPress={() => setSymbols((prev) => prev.filter((s) => s !== symbol))}
            >
              <Text style={[styles.symbolChipText, { color: theme.colors.inkPrimary }]}>#{symbol}</Text>
              <Icon name="close" size={12} />
            </Pressable>
          ))}
        </View>
      )}
      <TextField
        value={symbolInput}
        onChangeText={setSymbolInput}
        placeholder={L().notes.dreamScreens.addSymbol}
        style={inputStyle}
        onSubmitEditing={() => addTo(setSymbols, symbolInput, () => setSymbolInput(''))}
        returnKeyType="done"
      />

      {label(L().notes.dreamScreens.clarity)}
      <View style={styles.clarityRow} accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((dot) => {
          const on = clarityRating != null && dot <= clarityRating;
          return (
            <Pressable
              key={dot}
              accessibilityRole="radio"
              accessibilityState={{ checked: dot === clarityRating }}
              accessibilityLabel={L().notes.dreamScreens.outOfFive(dot)}
              onPress={() => setClarityRating((prev) => (prev === dot ? null : dot))}
            >
              <Text style={[styles.clarityDot, { color: on ? theme.colors.accentText : theme.colors.inkSecondary }]}>
                {on ? '●' : '○'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        style={[
          styles.saveButton,
          { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
          disabled && styles.saveButtonDisabled,
        ]}
        onPress={() => void save()}
      >
        <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
          {saving ? L().notes.dreamScreens.saving : L().notes.dreamScreens.save}
        </Text>
      </Pressable>

      <KeyboardModal
        transparent
        animationType="slide"
        visible={emotionsOpen}
        onRequestClose={() => setEmotionsOpen(false)}
      >
        <Pressable
          style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
          onPress={() => setEmotionsOpen(false)}
        />
        <KeyboardSheet
          style={[
            styles.emotionsSheet,
            theme.shadow.float,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderTopWidth: 1,
              borderTopColor: theme.colors.borderHairline,
              borderTopLeftRadius: theme.rounded.lg,
              borderTopRightRadius: theme.rounded.lg,
            },
          ]}
        >
          <Text style={[styles.emotionsSheetTitle, { color: theme.colors.inkPrimary }]}>{L().notes.dreamScreens.emotions}</Text>
          <View style={styles.chipRow}>
            {emotionPresets.map((emotion) => {
              const selected = emotions.includes(emotion);
              return (
                <Pressable
                  key={emotion}
                  accessibilityState={{ selected }}
                  style={[
                    styles.emotionChip,
                    { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.full },
                    selected && { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
                  ]}
                  onPress={() => toggleEmotion(emotion)}
                >
                  <Text
                    style={[
                      styles.emotionChipText,
                      { color: selected ? theme.colors.accentForeground : theme.colors.inkSecondary },
                    ]}
                  >
                    {emotion}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <TextField
            value={customEmotion}
            onChangeText={setCustomEmotion}
            placeholder={L().notes.dreamScreens.addEmotion}
            style={inputStyle}
            onSubmitEditing={() => addTo(setEmotions, customEmotion, () => setCustomEmotion(''))}
            returnKeyType="done"
          />
          <Pressable accessibilityRole="button" style={styles.doneButton} onPress={() => setEmotionsOpen(false)}>
            <Text style={[styles.doneButtonText, { color: theme.colors.accentText }]}>{L().notes.dreamScreens.done}</Text>
          </Pressable>
        </KeyboardSheet>
      </KeyboardModal>
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '500', marginBottom: 4, marginTop: 16 },
  input: { borderWidth: 1, padding: 12, fontSize: 15 },
  textarea: { minHeight: 120, textAlignVertical: 'top' },
  emotionsButton: { borderWidth: 1, padding: 12 },
  emotionsButtonText: { fontSize: 15 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  symbolChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4 },
  symbolChipText: { fontSize: 13 },
  clarityRow: { flexDirection: 'row', gap: 8 },
  clarityDot: { fontSize: 24 },
  saveButton: { paddingVertical: 12, alignItems: 'center', marginTop: 24 },
  saveButtonDisabled: { opacity: 0.6 },
  saveButtonText: { fontWeight: '500' },
  backdrop: { flex: 1 },
  emotionsSheet: { padding: 24 },
  emotionsSheetTitle: { fontSize: 17, fontWeight: '600', marginBottom: 16 },
  emotionChip: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  emotionChipText: { fontSize: 14 },
  doneButton: { marginTop: 16, alignItems: 'center', paddingVertical: 12 },
  doneButtonText: { fontSize: 15, fontWeight: '500' },
});
