import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import {
  ITEMS,
  QUEST_BONUS_PER_GOAL,
  REGIONS,
  RELICS,
  SHARPEN_MAX_LEVEL,
  TROPHY_PREFIX,
  STREAK_DAY_MIN_XP,
  XP_RINGS,
  YESTERDAY_BONUS_XP,
  regionById,
  withRegionLines,
  type Boss,
  type QuestGoal,
  type Region,
  type RegionAsk,
  type RegionMissing,
  type XpRing,
} from '@nexus/types';
import { endRest, equipItem, setIntention, startRest, takeRebirth } from '../src/offline/xp-repo';
import { acceptQuest, ignoreQuest, type QuestResult } from '../src/offline/xp-quest-repo';
import { useTraveller } from '../src/hooks/useTraveller';
import { useQuest } from '../src/hooks/useQuest';
import { useChapters } from '../src/hooks/useChapters';
import { travellerTitle } from '../src/lib/xp-display';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';
import { formatDate } from '../src/i18n/format';

// Story 31.1 — le voyageur: the global level and what is left to the next,
// one line and one bar per ring, the title, the last 30 gains, the Héritage
// in one line. Text and numbers; all derived from the phone's ledger.
export default function VoyageurScreen() {
  const theme = useTheme();
  const { data } = useTraveller();
  const { data: questView } = useQuest();
  const { data: chapters } = useChapters();
  const [openChapter, setOpenChapter] = useState<string | null>(null);
  // One write at a time: the buttons are off while one runs (a double tap).
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (err) {
      console.warn('XP streak action failed', err);
    } finally {
      setBusy(false);
    }
  };
  const t = L().voyageur;
  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];

  const button = [styles.button, { borderColor: theme.colors.borderHairline }];

  const goalLabel = (goal: QuestGoal): string => {
    const q = t.quest;
    if (goal.kind === 'sessions') return q.goal.sessions(goal.target);
    if (goal.kind === 'lessons') return q.goal.lessons(goal.target);
    return q.goal.habit(goal.target, (goal.ref && questView?.habitNames[goal.ref]) || q.habitFallback);
  };
  const resultLine = (result: QuestResult): string =>
    result.status === 'done'
      ? t.quest.success(result.bonusXp)
      : result.bonusXp > 0
        ? t.quest.partial(result.bonusXp)
        : t.quest.missed;
  const bossName = (boss: Boss): string =>
    boss.name ?? (boss.goal ? t.quest.boss.goalName[boss.goal.kind](boss.goal.target) : t.quest.boss.title);

  const adv = t.adventure;
  const ref = t.refuge;
  const eq = t.equipment;
  const regionText = (region: Region): { name: string; description: string } =>
    adv.regions[region.id as keyof typeof adv.regions] ?? { name: region.name, description: region.description };
  const asksText = (asks: RegionAsk): string =>
    [
      adv.level(asks.level),
      asks.streak ? adv.streak(asks.streak) : null,
      asks.battles ? adv.battles(asks.battles) : null,
    ]
      .filter((part): part is string => part !== null)
      .join(', ');
  const missingText = (missing: RegionMissing): string =>
    [
      missing.level ? adv.missingLevel(missing.level) : null,
      missing.streak ? adv.missingStreak(missing.streak) : null,
      missing.battles ? adv.missingBattles(missing.battles) : null,
    ]
      .filter((part): part is string => part !== null)
      .join(', ');
  const weekLabel = (weekStart: string): string =>
    adv.chapters.week(formatDate(`${weekStart}T00:00:00Z`, { timeZone: 'UTC', day: 'numeric', month: 'long' }));

  const bar = (into: number, needed: number) => (
    <View style={[styles.track, { backgroundColor: theme.colors.borderHairline }]}>
      <View
        style={[
          styles.fill,
          {
            backgroundColor: theme.colors.accent,
            width: `${needed > 0 ? Math.min(100, (into / needed) * 100) : 100}%`,
          },
        ]}
      />
    </View>
  );

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: t.title }} />
      {data ? (
        <>
          <View style={card}>
            <Text style={[styles.level, { color: theme.colors.inkPrimary }]}>{t.level(data.summary.level)}</Text>
            <Text style={[styles.title, { color: theme.colors.accentText }]}>{travellerTitle(data.summary)}</Text>
            {bar(data.summary.into, data.summary.needed)}
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
              {t.toNext(data.summary.needed - data.summary.into, data.summary.level + 1)} · {t.total(data.summary.xp)}
            </Text>
            {data.yesterday.state !== 'none' ? (
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                {t.yesterday.line(data.yesterday.yesterday, data.yesterday.today)} ·{' '}
                {data.yesterday.state === 'ahead' || data.yesterday.granted
                  ? t.yesterday.ahead(YESTERDAY_BONUS_XP)
                  : t.yesterday.toBeat(data.yesterday.toBeat)}
              </Text>
            ) : null}
            {data.today.levelReached ? (
              <Text style={[styles.meta, { color: theme.colors.accentText }]}>
                {t.levelUp(data.today.levelReached)}
              </Text>
            ) : null}
          </View>

          {questView ? (
            <>
              <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{t.quest.title}</Text>
              <View style={card}>
                {questView.quest ? (
                  <>
                    {questView.quest.summary.progress.map((one, index) => (
                      <View key={`${one.goal.kind}-${one.goal.ref ?? index}`} style={styles.ring}>
                        <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                          {goalLabel(one.goal)} · {t.rings[one.goal.ring]} · {t.quest.progress(one.done, one.target)}
                        </Text>
                        {bar(one.done, one.target)}
                      </View>
                    ))}
                    {questView.quest.status === 'open' ? (
                      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                        {t.quest.open(QUEST_BONUS_PER_GOAL)} {t.quest.pending}
                      </Text>
                    ) : (
                      <Text style={[styles.meta, { color: theme.colors.accentText }]}>
                        {resultLine({
                          weekStart: questView.weekStart,
                          status: questView.quest.status,
                          bonusXp: questView.quest.bonusXp,
                          goals: questView.quest.goals.length,
                        })}
                      </Text>
                    )}
                  </>
                ) : null}
                {questView.proposals.length > 0 ? (
                  <>
                    <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{t.quest.intro}</Text>
                    {questView.focus ? (
                      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                        {questView.focus.oriented
                          ? t.quest.focusOriented(t.rings[questView.focus.ring])
                          : questView.focus.covered
                            ? t.quest.focusNothing(t.rings[questView.focus.ring])
                            : t.quest.focusNoGoal(t.rings[questView.focus.ring])}
                      </Text>
                    ) : null}
                    {questView.proposals.map((goal, index) => (
                      <View key={`${goal.kind}-${goal.ref ?? index}`} style={styles.chips}>
                        <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                          {goalLabel(goal)} · {t.rings[goal.ring]}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          onPress={() => void run(async () => void (await acceptQuest(questView.weekStart, [goal])))}
                          style={button}
                        >
                          <Text style={[styles.body, { color: theme.colors.accentText }]}>{t.quest.accept}</Text>
                        </Pressable>
                      </View>
                    ))}
                    <View style={styles.chips}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() =>
                          void run(async () => void (await acceptQuest(questView.weekStart, questView.proposals)))
                        }
                        style={button}
                      >
                        <Text style={[styles.body, { color: theme.colors.accentText }]}>{t.quest.acceptAll}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void run(() => ignoreQuest(questView.weekStart))}
                        style={button}
                      >
                        <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{t.quest.ignore}</Text>
                      </Pressable>
                    </View>
                  </>
                ) : !questView.quest ? (
                  <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                    {questView.ignored ? t.quest.ignored : t.quest.none}
                  </Text>
                ) : null}
                {questView.boss ? (
                  <View style={styles.ring}>
                    <Text style={[styles.title, { color: theme.colors.accentText }]}>
                      {t.quest.boss.title} · {bossName(questView.boss)}
                    </Text>
                    {bar(100 - questView.boss.healthPct, 100)}
                    <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                      {questView.boss.won ? t.quest.boss.won : t.quest.boss.health(questView.boss.healthPct)}
                      {questView.boss.daysLeft !== null ? ` · ${t.quest.boss.daysLeft(questView.boss.daysLeft)}` : ''}
                    </Text>
                    {questView.boss.reward ? (
                      <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                        {t.quest.boss.reward(questView.boss.reward)}
                      </Text>
                    ) : null}
                    <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{t.quest.boss.note}</Text>
                  </View>
                ) : null}
                {questView.last ? (
                  <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                    {t.quest.last(
                      formatDate(`${questView.last.weekStart}T00:00:00Z`, {
                        timeZone: 'UTC',
                        day: 'numeric',
                        month: 'long',
                      }),
                    )}{' '}
                    · {resultLine(questView.last)}
                  </Text>
                ) : null}
              </View>
            </>
          ) : null}

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{adv.title}</Text>
          <View style={card}>
            <Text style={[styles.title, { color: theme.colors.accentText }]}>
              {adv.here(regionText(data.adventure.state.current).name)}
            </Text>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
              {regionText(data.adventure.state.current).description}
            </Text>
            {data.adventure.state.next ? (
              <View style={styles.ring}>
                <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                  {adv.next} · {regionText(data.adventure.state.next).name}
                </Text>
                <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                  {adv.asks(asksText(data.adventure.state.next.asks))}
                  {data.adventure.state.missing
                    ? ` · ${adv.missingLine(missingText(data.adventure.state.missing))}`
                    : ''}
                </Text>
              </View>
            ) : null}
            {REGIONS.map((region) => {
              const isReached = data.adventure.state.reached.some((one) => one.id === region.id);
              const isNext = data.adventure.state.next?.id === region.id;
              if (isNext) return null;
              return (
                <Text
                  key={region.id}
                  style={[styles.meta, { color: isReached ? theme.colors.inkPrimary : theme.colors.inkSecondary }]}
                >
                  {isReached
                    ? `${adv.reached} · ${regionText(region).name}`
                    : `${adv.locked} · ${regionText(region).name} · ${adv.asks(asksText(region.asks))}`}
                </Text>
              );
            })}
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{adv.intro}</Text>
          </View>

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{adv.chapters.title}</Text>
          <View style={card}>
            {!chapters || chapters.length === 0 ? (
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{adv.chapters.empty}</Text>
            ) : (
              chapters.map((chapter, index) => {
                const open = openChapter === chapter.id || (openChapter === null && index === 0);
                const region = regionById(chapter.regionId);
                return (
                  <Pressable
                    key={chapter.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${weekLabel(chapter.weekStart)} · ${open ? adv.chapters.fold : adv.chapters.read}`}
                    onPress={() => setOpenChapter(open ? '' : chapter.id)}
                    style={styles.ring}
                  >
                    <Text style={[styles.title, { color: theme.colors.accentText }]}>
                      {weekLabel(chapter.weekStart)}
                      {region ? ` · ${regionText(region).name}` : ''}
                    </Text>
                    <Text
                      numberOfLines={open ? undefined : 2}
                      style={[styles.body, { color: theme.colors.inkPrimary }]}
                    >
                      {chapter.text}
                    </Text>
                    <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                      {adv.chapters.origin[chapter.origin]} · {open ? adv.chapters.fold : adv.chapters.read}
                    </Text>
                  </Pressable>
                );
              })
            )}
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{adv.chapters.note}</Text>
          </View>

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{ref.title}</Text>
          <View style={card}>
            {data.refuge.map(({ building, level, stage, next }) => (
              <View key={building.id} style={styles.ring}>
                <Text style={[styles.title, { color: theme.colors.accentText }]}>
                  {building.name} · {ref.level(level)}
                </Text>
                <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                  {stage.name}. {stage.line}
                </Text>
                <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                  {building.description} {next ? ref.next(next.name, next.from) : ref.last}
                </Text>
              </View>
            ))}
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{ref.intro}</Text>
          </View>

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>
            {ref.relics} · {ref.relicsCount(data.relics.length, RELICS.length)}
          </Text>
          <View style={card}>
            {data.relics.length === 0 ? (
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{ref.relicsEmpty}</Text>
            ) : (
              [...data.relics]
                .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
                .map((relic) => (
                  <View key={relic.id} style={styles.ring}>
                    <Text style={[styles.title, { color: theme.colors.accentText }]}>{relic.name}</Text>
                    <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                      {relic.line} ·{' '}
                      {ref.since(
                        formatDate(`${relic.day}T00:00:00Z`, { timeZone: 'UTC', day: 'numeric', month: 'long' }),
                      )}
                    </Text>
                  </View>
                ))
            )}
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{ref.relicsNote}</Text>
          </View>

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{eq.title}</Text>
          <View style={card}>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{eq.intro}</Text>
            {data.equipment.gained.map((item) => (
              <Text key={item.id} style={[styles.meta, { color: theme.colors.accentText }]}>
                {eq.gained(item.name)}
              </Text>
            ))}
            {data.equipment.slots.map((slot) => (
              <View key={slot.slot} style={styles.ring}>
                <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                  {eq.slots[slot.slot]} · {t.rings[slot.ring]}
                </Text>
                {slot.item ? (
                  <>
                    <Text style={[styles.title, { color: theme.colors.accentText }]}>
                      {slot.item.name} · {eq.rarity[slot.item.rarity]}
                    </Text>
                    <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                      {slot.item.line} · {eq.sharp(slot.item.sharp.level, SHARPEN_MAX_LEVEL)}
                      {slot.item.sharp.nextIn !== null ? ` · ${eq.sharpNext(slot.item.sharp.nextIn)}` : ''}
                    </Text>
                    {slot.item.effect ? (
                      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                        {eq.effect[slot.item.effect]}
                      </Text>
                    ) : slot.item.title ? (
                      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                        {eq.itemTitle(slot.item.title)}
                      </Text>
                    ) : null}
                  </>
                ) : (
                  <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{eq.empty}</Text>
                )}
                {slot.options.length > 0 ? (
                  <View style={styles.chips}>
                    {slot.options.map((option) => {
                      const isWorn = slot.item?.id === option.id;
                      return (
                        <Pressable
                          key={option.id}
                          accessibilityRole="button"
                          disabled={busy}
                          onPress={() =>
                            void run(async () => void (await equipItem(slot.slot, isWorn ? null : option.id)))
                          }
                          style={button}
                        >
                          <Text
                            style={[
                              styles.body,
                              { color: isWorn ? theme.colors.inkSecondary : theme.colors.accentText },
                            ]}
                          >
                            {isWorn ? `${eq.takeOff} · ${option.name}` : `${eq.wear} · ${option.name}`}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            ))}
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{eq.sharpNote}</Text>
          </View>

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>
            {eq.owned(data.equipment.owned.filter((item) => !item.id.startsWith(TROPHY_PREFIX)).length, ITEMS.length)}
          </Text>
          <View style={card}>
            {data.equipment.owned.length === 0 ? (
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{eq.ownedEmpty}</Text>
            ) : (
              [...data.equipment.owned]
                .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
                .map((item) => (
                  <View key={item.id} style={styles.ring}>
                    <Text style={[styles.title, { color: theme.colors.accentText }]}>
                      {item.name} · {eq.rarity[item.rarity]}
                    </Text>
                    <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                      {eq.slots[item.slot]} · {item.line} ·{' '}
                      {ref.since(
                        formatDate(`${item.day}T00:00:00Z`, { timeZone: 'UTC', day: 'numeric', month: 'long' }),
                      )}
                    </Text>
                  </View>
                ))
            )}
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{eq.trophyNote}</Text>
          </View>

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{eq.locked}</Text>
          <View style={card}>
            {data.equipment.locked.map((item) => (
              <View key={item.id} style={styles.ring}>
                <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                  {item.name} · {eq.slots[item.slot]} · {eq.rarity[item.rarity]}
                </Text>
                <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{eq.earnsBy(item.earns)}</Text>
              </View>
            ))}
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{eq.note}</Text>
          </View>

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{eq.intention.title}</Text>
          <View style={card}>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
              {data.equipment.intention ? eq.intention.current(data.equipment.intention.name) : eq.intention.none}
            </Text>
            {data.equipment.owned.length > 0 ? (
              <View style={styles.chips}>
                {data.equipment.owned
                  .filter((item) => item.id !== data.equipment.intention?.id)
                  .map((item) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => void run(async () => void (await setIntention(item.id)))}
                      style={button}
                    >
                      <Text style={[styles.body, { color: theme.colors.accentText }]}>
                        {eq.intention.pick} · {item.name}
                      </Text>
                    </Pressable>
                  ))}
                {data.equipment.intention ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => void run(async () => void (await setIntention(null)))}
                    style={button}
                  >
                    <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{eq.intention.clear}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{eq.intention.note}</Text>
          </View>

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{t.streak.title}</Text>
          <View style={card}>
            <Text style={[styles.level, { color: theme.colors.inkPrimary }]}>
              {data.streak.current > 0 ? t.streak.days(data.streak.current) : t.streak.none(STREAK_DAY_MIN_XP)}
            </Text>
            {data.streak.lengthBefore > 0 && data.streak.bonusPct > 0 ? (
              <Text style={[styles.meta, { color: theme.colors.accentText }]}>
                {t.streak.bonus(data.streak.bonusPct)}
              </Text>
            ) : null}
            {data.streak.broken ? (
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                {t.streak.broken(data.streak.broken.length)}
              </Text>
            ) : null}
            {data.streak.resting ? (
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{t.streak.resting}</Text>
            ) : null}
            {XP_RINGS.map((ring: XpRing) => (
              <Text key={ring} style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                {t.regularity.line(t.rings[ring], data.regularity[ring].activeDays, data.regularity[ring].weeks)}
              </Text>
            ))}
          </View>

          {!data.rebirth.available && data.rebirth.nextFrom && data.rebirth.breakDay ? (
            <View style={card}>
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                {t.rebirth.cooldown(
                  formatDate(`${data.rebirth.nextFrom}T00:00:00Z`, { timeZone: 'UTC', day: 'numeric', month: 'long' }),
                )}
              </Text>
            </View>
          ) : null}

          {data.rebirth.available ? (
            <View style={card}>
              <Text style={[styles.title, { color: theme.colors.accentText }]}>{t.rebirth.title}</Text>
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                {t.rebirth.help(data.rebirth.length, data.rebirth.needActions, data.rebirth.needRings)}
              </Text>
              <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                {t.rebirth.progress(data.rebirth.actions, data.rebirth.needActions, data.rebirth.needRings)}
              </Text>
              {data.rebirth.ready ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void run(async () => void (await takeRebirth()))}
                  style={button}
                >
                  <Text style={[styles.body, { color: theme.colors.accentText }]}>{t.rebirth.take}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View style={card}>
            <Text style={[styles.title, { color: theme.colors.accentText }]}>{t.rest.title}</Text>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{t.rest.note}</Text>
            <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
              {t.rest.quota(data.rest.quota.left, data.rest.quota.limit)}
            </Text>
            {data.rest.today ? (
              <>
                <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                  {t.rest.active(data.rest.days.length)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void run(async () => void (await endRest()))}
                  style={button}
                >
                  <Text style={[styles.body, { color: theme.colors.accentText }]}>{t.rest.end}</Text>
                </Pressable>
              </>
            ) : data.rest.quota.left > 0 ? (
              <View style={styles.chips}>
                {Array.from({ length: data.rest.quota.left }, (_, index) => index + 1).map((n) => (
                  <Pressable
                    key={n}
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() =>
                      void run(async () => {
                        const started = await startRest(n);
                        if (started.length === 0) Alert.alert(t.rest.title, t.rest.exhausted);
                      })
                    }
                    style={button}
                  >
                    <Text style={[styles.body, { color: theme.colors.accentText }]}>{t.rest.start(n)}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{t.ringsTitle}</Text>
          <View style={card}>
            {XP_RINGS.map((ring: XpRing) => {
              const line = data.summary.rings[ring];
              return (
                <View key={ring} style={styles.ring}>
                  <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                    {t.ringLine(t.rings[ring], line.level, line.into, line.needed)}
                  </Text>
                  {bar(line.into, line.needed)}
                </View>
              );
            })}
          </View>

          <Pressable accessibilityRole="link" onPress={() => router.push('/xp-rules')} style={card}>
            <Text style={[styles.body, { color: theme.colors.accentText }]}>{t.rulesLink}</Text>
          </Pressable>

          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{t.recent}</Text>
          <View style={card}>
            {data.recent.length === 0 && data.legacy.count === 0 && data.adventure.reachedDays.length === 0 ? (
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{t.empty}</Text>
            ) : null}
            {withRegionLines(data.recent, data.adventure.reachedDays).map((item) => {
              if (item.kind === 'region') {
                return (
                  <Text key={`region-${item.regionId}`} style={[styles.meta, { color: theme.colors.accentText }]}>
                    {adv.regionReached(regionText(regionById(item.regionId) ?? REGIONS[0]!).name)}
                  </Text>
                );
              }
              const gain = item.gain;
              return (
                <View key={gain.id}>
                  <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                    {gain.bonusPct > 0
                      ? t.gainBonus(
                          gain.amount,
                          t.sources[gain.source as keyof typeof t.sources] ?? gain.source,
                          t.rings[gain.ring],
                          t.proofs[gain.proof],
                          gain.bonusPct,
                        )
                      : t.gain(
                          gain.amount,
                          t.sources[gain.source as keyof typeof t.sources] ?? gain.source,
                          t.rings[gain.ring],
                          t.proofs[gain.proof],
                        )}
                  </Text>
                  {gain.levelReached ? (
                    <Text style={[styles.meta, { color: theme.colors.accentText }]}>
                      {t.levelUp(gain.levelReached)}
                    </Text>
                  ) : null}
                </View>
              );
            })}
            {data.legacy.count > 0 ? (
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                {t.heritage(data.legacy.amount, data.legacy.count)}
              </Text>
            ) : null}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 14, gap: 8 },
  level: { fontSize: 28, fontWeight: '800' },
  title: { fontSize: 16, fontWeight: '700' },
  section: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginTop: 6 },
  body: { fontSize: 15 },
  meta: { fontSize: 13 },
  ring: { gap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
