import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMarkReviewed, useReview, useRevisionUpcoming, useSaveTask } from '../../hooks/useMemoire';
import { addDaysKey, dueLabel, localDateKey } from '../../lib/memoire';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { Tile } from './Tile';
import { L } from '../../i18n';

// Story 18.4 (FR-39): "À revoir" on Accueil — the next revision (an
// interview or a correction within two days), due tasks to check off, and
// one card to revisit. Hidden when there is nothing.
export function ReviewTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data: review } = useReview();
  const { data: upcoming } = useRevisionUpcoming();
  const saveTask = useSaveTask();
  const markReviewed = useMarkReviewed();

  const soon = addDaysKey(localDateKey(new Date()), 2);
  const next = (upcoming ?? []).find((event) => event.date <= soon);
  const tasks = review?.tasks ?? [];
  const card = review?.card ?? null;
  if (!next && tasks.length === 0 && !card) {
    return null;
  }

  function checkOff(index: number): void {
    const task = tasks[index];
    if (task) {
      saveTask.mutate({
        id: task.id,
        input: { title: task.title, dueDate: task.dueDate, dueTime: task.dueTime, done: true },
      });
    }
  }

  const nextLabel = next
    ? L().accueil.review.next(
        next.kind === 'interview',
        next.date === localDateKey(new Date())
          ? 'today'
          : next.date === addDaysKey(localDateKey(new Date()), 1)
            ? 'tomorrow'
            : 'soon',
        next.title,
      )
    : null;
  const summary = [
    nextLabel ? L().accueil.review.notions(nextLabel, next!.itemCount) : null,
    ...tasks.map((task) => L().accueil.review.task(task.title)),
    card ? L().accueil.review.card(card.title) : null,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <Tile
      label={L().accueil.cards.review}
      accessibilityLabel={`${L().accueil.cards.review}. ${summary}`}
      onPress={() => (next ? router.push(`/revision/${next.eventId}`) : router.push('/memoire?tab=taches'))}
      accessibilityActions={[
        ...tasks.map((task, index) => ({ name: `task-${index}`, label: L().accueil.review.markDone(task.title) })),
        ...(card
          ? [
              { name: 'card-open', label: L().accueil.review.openCard(card.title) },
              { name: 'card-reviewed', label: L().accueil.review.cardReviewed },
            ]
          : []),
      ]}
      onAccessibilityAction={(event) => {
        const name = event.nativeEvent.actionName;
        if (name.startsWith('task-')) checkOff(Number(name.slice(5)));
        if (name === 'card-open' && card) router.push(`/cards/${card.id}`);
        if (name === 'card-reviewed' && card) markReviewed.mutate(card.id);
      }}
    >
      <View style={styles.body}>
        {next ? (
          <Text style={[styles.next, { color: theme.colors.accentText }]} numberOfLines={2}>
            {nextLabel} — {next.itemCount} notion{next.itemCount > 1 ? 's' : ''}
          </Text>
        ) : null}
        {tasks.map((task, index) => (
          <View key={task.id} style={styles.row}>
            <Pressable style={styles.check} onPress={() => checkOff(index)} hitSlop={8}>
              <Icon name="square" size={20} color={theme.colors.inkSecondary} />
            </Pressable>
            <Text style={[styles.text, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
              {task.title}
            </Text>
            <Text style={[styles.meta, { color: theme.colors.danger }]}>{dueLabel(task.dueDate, task.dueTime)}</Text>
          </View>
        ))}
        {card ? (
          <View style={styles.row}>
            <Pressable style={styles.cardText} onPress={() => router.push(`/cards/${card.id}`)}>
              <Text style={[styles.text, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {card.title}
              </Text>
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
                {card.body}
              </Text>
            </Pressable>
            <Pressable style={styles.reviewed} onPress={() => markReviewed.mutate(card.id)} hitSlop={8}>
              <Text style={[styles.reviewedText, { color: theme.colors.accentText }]}>
                {L().accueil.review.reviewed}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </Tile>
  );
}

const styles = StyleSheet.create({
  body: { gap: 8, marginTop: 4 },
  next: { fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  check: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 14, flexShrink: 1 },
  meta: { fontSize: 12 },
  cardText: { flex: 1 },
  reviewed: { minWidth: 56, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  reviewedText: { fontSize: 14, fontWeight: '600' },
});
