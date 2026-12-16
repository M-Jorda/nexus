import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { SpaceHeader } from '../../src/components/ui/SpaceHeader';
import { UpdateCard } from '../../src/components/accueil/UpdateCard';
import { Icon } from '../../src/components/ui/Icon';
import { AccueilCardContext } from '../../src/components/accueil/AccueilCardContext';
import { JournalEveningBanner } from '../../src/components/accueil/JournalEveningBanner';
import { RESUME_URL } from '../resume';
import { WorldCards } from '../../src/components/accueil/WorldCards';
import {
  ACCUEIL_CARD_IDS,
  ACCUEIL_DEFAULT_CARDS,
  ACCUEIL_TOP_CARDS,
  accueilCard,
  availableCards,
} from '../../src/components/accueil/cards';
import { toRows } from '../../src/lib/accueil-layout';
import { DragHandle, DragList, DragScroll } from '../../src/components/ui/DragList';
import { useAccueilStore } from '../../src/store/accueil.store';
import { TRAINING_KEY } from '../../src/hooks/useTraining';
import { todayStepsRead, useWatchSync } from '../../src/hooks/useWatchSync';
import { formatNumber } from '../../src/lib/display';
import { dayLabel } from '../../src/lib/calendar';
import { todayDateKey } from '../../src/lib/format';
import { useTheme } from '../../src/theme/useTheme';
import { EDITION, isOn } from '../../src/features';
import { useRouter } from 'expo-router';
import { twoWorlds } from '../../src/lib/space-prefs';
import { L } from '../../src/i18n';

// Accueil (Story 15.3, DL-V2-6/16/20): the day at a glance. Each block loads
// and fails on its own (FR-21) and is a shortcut to its place (DL-V2-15).
// Mel, 2026-09-27: which cards show and in which order is Mel's — a long
// press on a card opens the editor (move ↑ ↓, remove ✕, add a hidden one).
export default function AccueilScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);
  const layout = useAccueilStore((state) => state.layout);
  const hydrate = useAccueilStore((state) => state.hydrate);
  const setCards = useAccueilStore((state) => state.setCards);
  const cards = layout?.cards ?? ACCUEIL_DEFAULT_CARDS;
  const available = availableCards();
  const hidden = available.filter((card) => !cards.includes(card.id));
  // The cards of features that are off stay saved, at the end (for when they
  // come back).
  const save = (next: string[]) =>
    setCards([...next, ...cards.filter((id) => !accueilCard(id) && !next.includes(id))], ACCUEIL_CARD_IDS);
  // Mel, 2026-09-29: one tap syncs the watch and refreshes every screen.
  const watch = useWatchSync();

  async function syncWatch(): Promise<void> {
    const result = await watch.sync();
    if (result === 'local') {
      const steps = await todayStepsRead();
      Alert.alert(
        L().accueil.watchRead,
        `${steps !== null ? L().accueil.watchSteps(formatNumber(steps)) : ''}${L().accueil.watchSaved}`,
      );
    } else if (result === 'skipped') {
      Alert.alert(L().accueil.watch, L().accueil.watchOff);
    }
  }

  useEffect(() => {
    void hydrate(ACCUEIL_CARD_IDS, ACCUEIL_DEFAULT_CARDS, ACCUEIL_TOP_CARDS);
  }, [hydrate]);

  // Android back leaves the editor instead of the app.
  useEffect(() => {
    if (!editing) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setEditing(false);
      return true;
    });
    return () => subscription.remove();
  }, [editing]);

  async function refresh(): Promise<void> {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['nutrition'] }),
        queryClient.invalidateQueries({ queryKey: ['weight'] }),
        queryClient.invalidateQueries({ queryKey: ['user', 'me'] }),
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: TRAINING_KEY }),
        queryClient.invalidateQueries({ queryKey: ['memoire'] }),
        queryClient.invalidateQueries({ queryKey: ['digest'] }),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.surfaceBase }]}>
      <SpaceHeader
        title={L().accueil.title}
        dateLine={dayLabel(todayDateKey())}
        right={
          editing ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().accueil.editDone}
              hitSlop={8}
              style={[styles.done, { backgroundColor: theme.colors.accent }]}
              onPress={() => setEditing(false)}
            >
              <Text style={[styles.doneText, { color: theme.colors.accentForeground }]}>{L().socle.arrange.done}</Text>
            </Pressable>
          ) : (
            <View style={styles.headerActions}>
              {/* Mel, 2026-11-07 — « d'un simple clic montrer un QR code pour dl ce CV ». */}
              {EDITION === 'full' && RESUME_URL ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={L().accueil.resume.open}
                  hitSlop={8}
                  style={styles.sync}
                  onPress={() => router.push('/resume')}
                >
                  <Icon name="qr" size={22} color={theme.colors.accentText} />
                </Pressable>
              ) : null}
              {/* The watch (Health Connect): not in the web demo. */}
              {isOn('energie') && EDITION !== 'demo' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={L().accueil.syncWatch}
                  accessibilityState={{ busy: watch.syncing }}
                  hitSlop={8}
                  disabled={watch.syncing}
                  style={styles.sync}
                  onPress={() => void syncWatch()}
                >
                  {watch.syncing ? (
                    <ActivityIndicator color={theme.colors.accentText} />
                  ) : (
                    <Icon name="watch" size={22} color={theme.colors.accentText} />
                  )}
                </Pressable>
              ) : null}
            </View>
          )
        }
      />
      <DragScroll
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      >
        {/* Mel, 2026-11-04 (NEXUS Alpha): a newer APK, first of all. */}
        {editing ? null : <UpdateCard />}
        {editing || !isOn('journal') ? null : <JournalEveningBanner />}
        {/* Mel, 2026-10-10: the two worlds' doors, in their own colors. */}
        {editing || !twoWorlds() ? null : <WorldCards />}
        {editing ? (
          <>
            <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().accueil.editHint}</Text>
            {/* Mel, 2026-10-10: dragged into place (DragList), no more ↑ ↓. */}
            <DragList
              data={cards.filter((id) => accueilCard(id))}
              keyOf={(id) => id}
              onReorder={save}
              renderRow={(id, row) => {
                const card = accueilCard(id)!;
                return (
                  <Pressable
                    onLongPress={row.drag}
                    delayLongPress={250}
                    style={[styles.editCard, { borderColor: theme.colors.accent }, row.active && styles.lifted]}
                  >
                    <View style={styles.editBar}>
                      <DragHandle row={row} label={card.name} />
                      <Text style={[styles.editName, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                        {card.name}
                      </Text>
                      <EditButton
                        icon="close"
                        label={L().accueil.remove(card.name)}
                        onPress={() => save(cards.filter((other) => other !== id))}
                      />
                    </View>
                    <View pointerEvents="none" style={styles.editPreview}>
                      <card.Component />
                    </View>
                  </Pressable>
                );
              }}
            />
            <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().accueil.addCard}</Text>
            {hidden.length === 0 ? (
              <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().accueil.allShown}</Text>
            ) : (
              <View style={styles.chips}>
                {hidden.map((card) => (
                  <Pressable
                    key={card.id}
                    accessibilityRole="button"
                    accessibilityLabel={L().accueil.add(card.name)}
                    style={[styles.chip, { borderColor: theme.colors.accent }]}
                    onPress={() => save([...cards, card.id])}
                  >
                    <Icon name="plus" size={16} color={theme.colors.accentText} />
                    <Text style={[styles.chipText, { color: theme.colors.accentText }]}>{card.name}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              style={styles.reset}
              onPress={() => save(available.map((card) => card.id))}
            >
              <Text style={[styles.resetText, { color: theme.colors.inkSecondary }]}>{L().accueil.reset}</Text>
            </Pressable>
          </>
        ) : (
          <AccueilCardContext.Provider value={{ onLongPress: () => setEditing(true) }}>
            {toRows(cards, (id) => accueilCard(id)?.half ?? false).map((row) =>
              row.length === 2 ? (
                <View key={row.join('+')} style={styles.pair}>
                  {row.map((id) => {
                    const Card = accueilCard(id)!.Component;
                    return (
                      <View key={id} style={styles.half}>
                        <Card />
                      </View>
                    );
                  })}
                </View>
              ) : (
                (() => {
                  const Card = accueilCard(row[0]!)?.Component;
                  return Card ? <Card key={row[0]} /> : null;
                })()
              ),
            )}
          </AccueilCardContext.Provider>
        )}
      </DragScroll>
    </View>
  );
}

function EditButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'chevronUp' | 'chevronDown' | 'close';
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={[styles.editButton, disabled && styles.disabled]}
      onPress={onPress}
    >
      <Icon name={icon} size={20} color={icon === 'close' ? theme.colors.danger : theme.colors.accentText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // A dragged card: lifted above the others.
  lifted: { opacity: 0.92, transform: [{ scale: 1.02 }] },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  sync: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 9,
  },
  pair: {
    flexDirection: 'row',
    gap: 8,
  },
  half: {
    flex: 1,
  },
  done: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  doneText: {
    fontSize: 14,
    fontWeight: '700',
  },
  hint: {
    fontSize: 13,
  },
  editCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 22,
    padding: 4,
    // The drag list doesn't take the screen's gap.
    marginBottom: 9,
  },
  editBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
  },
  editName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  editButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.3,
  },
  editPreview: {
    opacity: 0.6,
  },
  section: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginTop: 8,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 40,
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  reset: {
    alignSelf: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  resetText: {
    fontSize: 13,
    textDecorationLine: 'underline',
  },
});
