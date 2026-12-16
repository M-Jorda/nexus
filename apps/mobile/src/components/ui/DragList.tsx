import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import {
  NestedReorderableList,
  reorderItems,
  ScrollViewContainer,
  useIsActive,
  useReorderableDrag,
} from 'react-native-reorderable-list';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-10 — « il y a de plus en plus de features dont j'aimerais
// pouvoir changer l'ordre… en click and drop »: one way everywhere. A long
// press on a row (or on its handle) lifts it; release where it goes. The
// screen around it scrolls in a DragScroll (react-native-reorderable-list's
// ScrollViewContainer), so a lifted row near an edge scrolls the screen.

export const DragScroll = ScrollViewContainer;

export interface DragRow {
  // Starts dragging this row (call from onLongPress).
  drag: () => void;
  // This row is being dragged.
  active: boolean;
}

function Cell<T>({
  item,
  index,
  render,
}: {
  item: T;
  index: number;
  render: (item: T, row: DragRow, index: number) => ReactElement;
}) {
  const drag = useReorderableDrag();
  const active = useIsActive();
  return render(item, { drag, active }, index);
}

export function DragList<T>({
  data,
  keyOf,
  renderRow,
  onReorder,
}: {
  data: T[];
  keyOf: (item: T) => string;
  renderRow: (item: T, row: DragRow, index: number) => ReactElement;
  // The whole list in its new order.
  onReorder: (next: T[]) => void;
}) {
  return (
    <NestedReorderableList
      data={data}
      keyExtractor={keyOf}
      scrollEnabled={false}
      renderItem={({ item, index }) => <Cell item={item} index={index} render={renderRow} />}
      onReorder={({ from, to }) => {
        if (from !== to) onReorder(reorderItems(data, from, to));
      }}
    />
  );
}

// The ⠿ grip at a row's end: a long press on it starts the drag too.
export function DragHandle({ row, label }: { row: DragRow; label: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={L().socle.arrange.move(label)}
      hitSlop={8}
      onLongPress={row.drag}
      delayLongPress={150}
      style={styles.handle}
    >
      <Text style={[styles.grip, { color: row.active ? theme.colors.accentText : theme.colors.inkDisabled }]}>⠿</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  handle: { minWidth: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  grip: { fontSize: 22, fontWeight: '700' },
});
