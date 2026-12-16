import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { HabitLog } from '@nexus/types';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const HEATMAP_DAYS = 90;

type CellStatus = 'completed' | 'skipped' | 'none';

interface Cell {
  dateKey: string;
  status: CellStatus;
}

function todayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysToKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function buildCells(logs: HabitLog[]): Cell[] {
  const completedByDate = new Map(logs.map((l) => [l.date, l.completed]));
  const today = todayUtcKey();
  const cells: Cell[] = [];
  for (let i = HEATMAP_DAYS - 1; i >= 0; i -= 1) {
    const dateKey = addDaysToKey(today, -i);
    const completed = completedByDate.get(dateKey);
    cells.push({ dateKey, status: completed === undefined ? 'none' : completed ? 'completed' : 'skipped' });
  }
  return cells;
}

// Grouped into 7-day columns (oldest column first) — the mobile equivalent
// of the web heatmap's CSS grid, since RN has no grid-flow-col primitive.
function toColumns(cells: Cell[]): Cell[][] {
  const columns: Cell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    columns.push(cells.slice(i, i + 7));
  }
  return columns;
}

function labelFor(cell: Cell): string {
  const formatted = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(`${cell.dateKey}T00:00:00.000Z`),
  );
  const statusLabel = cell.status === 'completed' ? L().cap.habits.done : cell.status === 'skipped' ? L().cap.habits.notDone : L().cap.habits.noData;
  return `${formatted} — ${statusLabel}`;
}

export function HabitHeatmap({ logs, colour }: { logs: HabitLog[]; colour: string }) {
  const theme = useTheme();
  const [selected, setSelected] = useState<Cell | null>(null);
  const columns = toColumns(buildCells(logs));

  // `colour` (completed fill) is the habit's own custom colour — data-driven,
  // left untouched by the retheme pass per the brief's exclusion rule.
  function backgroundFor(cell: Cell): string {
    if (cell.status === 'completed') return colour;
    if (cell.status === 'skipped') return theme.colors.borderHairline;
    return theme.colors.surfaceOverlay;
  }

  return (
    <View>
      <View style={styles.tooltip}>
        <Text style={[styles.tooltipText, { color: theme.colors.inkSecondary }]}>
          {selected ? labelFor(selected) : L().cap.habits.tapCell}
        </Text>
      </View>
      <View style={styles.grid} accessibilityLabel={L().cap.habits.history}>
        {columns.map((column, columnIndex) => (
          <View key={columnIndex} style={styles.column}>
            {column.map((cell) => (
              <Pressable
                key={cell.dateKey}
                accessibilityRole="button"
                accessibilityLabel={labelFor(cell)}
                style={[styles.cell, { backgroundColor: backgroundFor(cell), borderColor: theme.colors.borderHairline }]}
                onPress={() => setSelected(cell)}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tooltip: {
    minHeight: 28,
    marginBottom: 8,
    justifyContent: 'center',
  },
  tooltipText: {
    fontSize: 12,
  },
  grid: {
    flexDirection: 'row',
    gap: 4,
  },
  column: {
    gap: 4,
  },
  cell: {
    width: 12,
    height: 12,
    borderRadius: 3,
    borderWidth: 1,
  },
});
