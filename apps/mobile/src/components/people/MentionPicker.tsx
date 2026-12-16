import { useRef, useState } from 'react';
import type { NativeSyntheticEvent, TextInputSelectionChangeEventData } from 'react-native';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Person } from '@nexus/types';
import { usePeopleList } from '../../hooks/usePeople';
import { useTheme } from '../../theme/useTheme';

interface Trigger {
  start: number;
  query: string;
}

// Caret-scan algorithm (Story 11.3) — scans
// backward from the caret to the nearest whitespace/string-start to find the
// "word" containing it; if that word starts with `@`, the remainder is the
// live filter query.
function detectTrigger(text: string, caret: number): Trigger | null {
  let i = caret - 1;
  while (i >= 0 && !/\s/.test(text.charAt(i))) {
    i -= 1;
  }
  const wordStart = i + 1;
  const word = text.slice(wordStart, caret);
  return word.startsWith('@') ? { start: wordStart, query: word.slice(1) } : null;
}

export function MentionPicker({
  value,
  onChangeText,
  onMention,
  placeholder,
  multiline = true,
  maxLength,
  autoFocus,
  style,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onMention: (person: Person) => void;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  autoFocus?: boolean;
  style?: object;
}) {
  const theme = useTheme();
  const { data: people } = usePeopleList();
  const insets = useSafeAreaInsets();
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [trigger, setTrigger] = useState<Trigger | null>(null);
  // Updated synchronously on every keystroke (ahead of this component's own
  // re-render) so the selection-change handler always scans the freshest
  // text, regardless of whether onChangeText or onSelectionChange fires
  // first on a given RN platform/version.
  const textRef = useRef(value);
  textRef.current = value;

  const matches: Person[] =
    trigger && people ? people.filter((p) => p.name.toLowerCase().includes(trigger.query.toLowerCase())).slice(0, 8) : [];

  function handleSelectionChange(event: NativeSyntheticEvent<TextInputSelectionChangeEventData>): void {
    const nextSelection = event.nativeEvent.selection;
    setSelection(nextSelection);
    setTrigger(detectTrigger(textRef.current, nextSelection.start));
  }

  function selectPerson(person: Person): void {
    if (!trigger) {
      return;
    }
    const before = textRef.current.slice(0, trigger.start);
    const after = textRef.current.slice(selection.start);
    const inserted = `@${person.name} `;
    onChangeText(`${before}${inserted}${after}`);
    onMention(person);
    setTrigger(null);
  }

  return (
    <>
      <TextField
        value={value}
        onChangeText={onChangeText}
        onSelectionChange={handleSelectionChange}
        multiline={multiline}
        maxLength={maxLength}
        placeholder={placeholder}
        autoFocus={autoFocus}
        style={style}
      />
      <KeyboardModal
        transparent
        animationType="slide"
        visible={trigger !== null && matches.length > 0}
        onRequestClose={() => setTrigger(null)}
      >
        <Pressable style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]} onPress={() => setTrigger(null)} />
        {/* Review fix: without the safe-area bottom inset, this sheet sat
            flush against the screen edge — on Android devices with on-screen
            navigation buttons, the list rendered underneath them, making the
            bottom row(s) nearly untappable (taps landed on the nav bar
            instead). */}
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderTopLeftRadius: theme.rounded.lg,
              borderTopRightRadius: theme.rounded.lg,
              paddingBottom: 8 + insets.bottom,
            },
          ]}
        >
          <FlatList
            data={matches}
            keyExtractor={(person) => person.id}
            renderItem={({ item }) => (
              <Pressable style={styles.row} onPress={() => selectPerson(item)}>
                <Text style={[styles.rowText, { color: theme.colors.inkPrimary }]}>{item.name}</Text>
              </Pressable>
            )}
          />
        </View>
      </KeyboardModal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  sheet: {
    maxHeight: '50%',
    paddingVertical: 8,
  },
  row: {
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  rowText: {
    fontSize: 15,
  },
});
