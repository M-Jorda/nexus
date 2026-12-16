import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { LayoutAnimation, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { database } from '../../offline/database';
import { FoldHeader } from '../health/FoldHeader';
import { DragHandle, DragList, DragScroll } from './DragList';
import { KeyboardModal } from './Keyboard';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-11 — « je veux que dans tous les onglets on puisse bouger les
// cartes »: a tab's cards in Mel's order. « ⇅ Ranger les cartes » under them
// opens the list to drag; with `foldable`, each card also has its title to
// fold it (Poids). The order lives on the phone (WatermelonDB localStorage),
// a card added to the app later is appended. Every tab uses it
// (scripts/check-ui-rules.mjs).

export interface StackCard {
  id: string;
  // In « Ranger », and as the title when foldable.
  name: string;
  // null: nothing to show now (the card is skipped, still listed in « Ranger »).
  node: ReactNode;
}

interface Layout {
  order: string[];
  folded: string[];
}

// `first`: cards that, when the saved order has never seen them, arrive at the top
// instead of the bottom (a new card of Cap, Story 31.1).
export function resolveOrder(raw: string | null | undefined, ids: string[], first: readonly string[] = []): Layout {
  try {
    const value = raw ? (JSON.parse(raw) as Partial<Layout>) : null;
    const known = (list: unknown) =>
      Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string' && ids.includes(id)) : [];
    const order = [...new Set(known(value?.order))];
    const added = ids.filter((id) => !order.includes(id));
    return {
      order: [...added.filter((id) => first.includes(id)), ...order, ...added.filter((id) => !first.includes(id))],
      folded: known(value?.folded),
    };
  } catch {
    return { order: ids, folded: [] };
  }
}

export function ArrangeableStack({
  storageKey,
  cards,
  foldable = false,
  gap = 0,
  first = [],
}: {
  storageKey: string;
  cards: StackCard[];
  foldable?: boolean;
  gap?: number;
  first?: readonly string[];
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const ids = cards.map((card) => card.id);
  const key = `layout.${storageKey}`;
  const [layout, setLayout] = useState<Layout>({ order: ids, folded: [] });
  const [arranging, setArranging] = useState(false);

  useEffect(() => {
    void database.localStorage
      .get<string>(key)
      .then((raw) => setLayout(resolveOrder(raw as string | null, ids, first)))
      .catch(() => undefined);
    // Once per tab (the card list is the tab's, fixed).
  }, [key]);

  function save(next: Layout): void {
    setLayout(next);
    void database.localStorage.set(key, JSON.stringify(next)).catch(() => undefined);
  }

  const order = resolveOrder(JSON.stringify(layout), ids).order;
  const byId = new Map(cards.map((card) => [card.id, card]));

  return (
    <View style={{ gap }}>
      {order.map((id) => {
        const card = byId.get(id)!;
        if (card.node === null || card.node === undefined || card.node === false) return null;
        if (!foldable) return <Fragment key={id}>{card.node}</Fragment>;
        const folded = layout.folded.includes(id);
        return (
          <View key={id}>
            <FoldHeader
              title={card.name}
              folded={folded}
              onToggle={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                save({
                  ...layout,
                  folded: folded ? layout.folded.filter((other) => other !== id) : [...layout.folded, id],
                });
              }}
              onArrange={() => setArranging(true)}
            />
            {folded ? null : card.node}
          </View>
        );
      })}

      {cards.length > 1 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().socle.arrange.label}
          style={styles.arrangeLink}
          onPress={() => setArranging(true)}
        >
          <Text style={[styles.arrangeLinkText, { color: theme.colors.inkSecondary }]}>{L().socle.arrange.link}</Text>
        </Pressable>
      ) : null}

      <KeyboardModal visible={arranging} animationType="slide" onRequestClose={() => setArranging(false)}>
        <View style={[styles.sheet, { backgroundColor: theme.colors.surfaceBase, paddingTop: insets.top + 12 }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.inkPrimary }]}>
            {L().socle.arrange.title}
          </Text>
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().socle.hints.arrange}</Text>
          <DragScroll contentContainerStyle={styles.list}>
            <DragList
              data={order}
              keyOf={(id) => id}
              onReorder={(next) => save({ ...layout, order: next })}
              renderRow={(id, row) => {
                const name = byId.get(id)!.name;
                return (
                  <Pressable
                    onLongPress={row.drag}
                    delayLongPress={250}
                    style={[
                      styles.row,
                      { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
                      row.active && { borderColor: theme.colors.accent },
                    ]}
                  >
                    <Text style={[styles.rowName, { color: theme.colors.inkPrimary }]}>{name}</Text>
                    <DragHandle row={row} label={name} />
                  </Pressable>
                );
              }}
            />
          </DragScroll>
          <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
            <Pressable accessibilityRole="button" style={styles.reset} onPress={() => save({ ...layout, order: ids })}>
              <Text style={[styles.resetText, { color: theme.colors.inkSecondary }]}>{L().socle.arrange.reset}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={[styles.done, { backgroundColor: theme.colors.accent }]}
              onPress={() => setArranging(false)}
            >
              <Text style={[styles.doneText, { color: theme.colors.accentForeground }]}>{L().socle.arrange.done}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardModal>
    </View>
  );
}

const styles = StyleSheet.create({
  arrangeLink: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  arrangeLinkText: { fontSize: 13, fontWeight: '600' },
  sheet: { flex: 1, paddingHorizontal: 16, gap: 8 },
  title: { fontSize: 22, fontWeight: '800' },
  hint: { fontSize: 14, lineHeight: 20 },
  list: { gap: 8, paddingVertical: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 14,
    minHeight: 52,
  },
  rowName: { flex: 1, fontSize: 15, fontWeight: '600' },
  footer: { gap: 8 },
  reset: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  resetText: { fontSize: 14 },
  done: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontSize: 15, fontWeight: '700' },
});
