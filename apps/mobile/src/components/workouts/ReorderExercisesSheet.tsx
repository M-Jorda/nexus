import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { orderBySection, sectionIdOf, type SessionSection, type WorkoutExercise } from '@nexus/types';
import { sectionName } from '../../hooks/useSessionSections';
import { DragHandle, DragList, DragScroll } from '../ui/DragList';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

export interface ArrangedRow {
  id: string;
  name: string;
  // In the same superset as the row above.
  linked: boolean;
  // Story 30.2: its section's id.
  section: string;
}

function rowsOf(entries: WorkoutExercise[]): ArrangedRow[] {
  return entries.map((entry, index) => ({
    id: entry.id,
    name: entry.exercise.name,
    linked: index > 0 && !!entry.supersetId && entries[index - 1]!.supersetId === entry.supersetId,
    section: sectionIdOf(entry),
  }));
}

// Story 30.2 — the order is each section's own: a row dragged into another one
// goes back to its section, and a superset stays within one.
function inSections(rows: ArrangedRow[], sections: readonly SessionSection[]): ArrangedRow[] {
  const sorted = orderBySection(
    rows.map((row, position) => ({ row, section: row.section, position })),
    sections,
  ).map((item) => item.row);
  return sorted.map((row, index) => ({
    ...row,
    linked: row.linked && index > 0 && sorted[index - 1]!.section === row.section,
  }));
}

const sameOrder = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

// After a drag: the row moved joins a superset when dropped inside one
// (between two linked rows), not otherwise; the row that followed it keeps
// its link only if the moved one was itself linked above.
function afterDrag(before: ArrangedRow[], after: ArrangedRow[]): ArrangedRow[] {
  const ids = (rows: ArrangedRow[], without: string) => rows.filter((row) => row.id !== without).map((row) => row.id);
  const moved = before.find((row) => sameOrder(ids(before, row.id), ids(after, row.id)));
  if (!moved) return after;
  const oldIndex = before.findIndex((row) => row.id === moved.id);
  const follower = before[oldIndex + 1];
  const newIndex = after.findIndex((row) => row.id === moved.id);
  const next = after[newIndex + 1];
  return after.map((row, index) => {
    if (index === 0) return { ...row, linked: false };
    if (row.id === moved.id) return { ...row, linked: !!next?.linked && next.id !== follower?.id };
    if (row.id === follower?.id) return { ...row, linked: row.linked && moved.linked };
    return row;
  });
}

// Mel, 2026-10-10 — « remplace tous les déplacements par le drag & drop »:
// long press and drag, each drop saved at once. Mel, 2026-11-11 — « je veux
// pouvoir ranger les exos dans les supersets »: each exercise on its own
// line (a superset's too, so their order inside it changes), and 🔗 on a
// line ties it to the one above: linked lines are one superset.
export function ReorderExercisesSheet({
  open,
  entries,
  sections,
  onArrange,
  onClose,
}: {
  open: boolean;
  // In session order.
  entries: WorkoutExercise[];
  sections: readonly SessionSection[];
  onArrange: (rows: ArrangedRow[]) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [order, setOrder] = useState<ArrangedRow[]>([]);

  useEffect(() => {
    if (open) setOrder(rowsOf(entries));
    // Only when it opens: the changes below are the truth meanwhile.
  }, [open]);

  const sectioned = order.some((row) => row.section !== 'main');
  const apply = (arranged: ArrangedRow[]) => {
    const next = inSections(arranged, sections);
    setOrder(next);
    onArrange(next);
  };
  const toggleLink = (id: string) =>
    apply(order.map((row, index) => (row.id === id && index > 0 ? { ...row, linked: !row.linked } : row)));

  return (
    <KeyboardModal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      {/* A Modal renders outside the app's root: its own gesture root. */}
      <GestureHandlerRootView style={styles.root}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
          accessibilityRole="button"
          accessibilityLabel={L().common.close}
          onPress={onClose}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderColor: theme.colors.borderHairline,
              paddingBottom: insets.bottom + 16,
            },
          ]}
        >
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().sport.reorder.title}</Text>
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().sport.reorder.hintLinks}</Text>
          <DragScroll style={styles.list}>
            <DragList
              data={order}
              keyOf={(row) => row.id}
              onReorder={(next) => apply(afterDrag(order, next))}
              renderRow={(item, row) => {
                const index = order.findIndex((other) => other.id === item.id);
                const inSuperset = item.linked || !!order[index + 1]?.linked;
                const above = index > 0 && order[index - 1]!.section === item.section;
                return (
                  <Pressable
                    onLongPress={row.drag}
                    delayLongPress={200}
                    style={[
                      styles.row,
                      item.linked && styles.linkedRow,
                      {
                        backgroundColor: row.active ? theme.colors.surfaceOverlay : theme.colors.surfaceRaised,
                        borderColor: row.active ? theme.colors.accent : theme.colors.borderHairline,
                        borderLeftColor: inSuperset ? theme.colors.accent : theme.colors.borderHairline,
                      },
                      inSuperset && styles.supersetRow,
                    ]}
                  >
                    {above ? (
                      <Pressable
                        accessibilityRole="switch"
                        accessibilityState={{ checked: item.linked }}
                        accessibilityLabel={L().sport.reorder.linkLabel(item.name, order[index - 1]!.name)}
                        hitSlop={6}
                        style={[
                          styles.link,
                          {
                            borderColor: item.linked ? theme.colors.accent : theme.colors.borderHairline,
                            backgroundColor: item.linked ? theme.colors.accent : 'transparent',
                          },
                        ]}
                        onPress={() => toggleLink(item.id)}
                      >
                        <Text
                          style={[
                            styles.linkText,
                            { color: item.linked ? theme.colors.accentForeground : theme.colors.inkDisabled },
                          ]}
                        >
                          🔗
                        </Text>
                      </Pressable>
                    ) : (
                      <View style={styles.linkSpace} />
                    )}
                    <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
                      {item.name}
                      {sectioned ? (
                        <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>
                          {`  ${sectionName(sections, item.section)}`}
                        </Text>
                      ) : null}
                    </Text>
                    <DragHandle row={row} label={item.name} />
                  </Pressable>
                );
              }}
            />
          </DragScroll>
          <Pressable
            accessibilityRole="button"
            style={[styles.done, { backgroundColor: theme.colors.accent }]}
            onPress={onClose}
          >
            <Text style={[styles.doneText, { color: theme.colors.accentForeground }]}>{L().sport.reorder.done}</Text>
          </Pressable>
        </View>
      </GestureHandlerRootView>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: { flex: 1 },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
    maxHeight: '80%',
  },
  title: { fontSize: 18, fontWeight: '600' },
  hint: { fontSize: 13 },
  list: { flexGrow: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 12,
    paddingLeft: 8,
    marginBottom: 8,
  },
  supersetRow: { borderLeftWidth: 4 },
  // Pulled up against the row above: one block.
  linkedRow: { marginTop: -6 },
  link: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  linkSpace: { width: 34 },
  linkText: { fontSize: 15 },
  name: { flex: 1, fontSize: 16, fontWeight: '500' },
  section: { fontSize: 12, fontWeight: '400' },
  done: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontSize: 16, fontWeight: '700' },
});
