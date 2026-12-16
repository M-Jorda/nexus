import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDeleteDream, useDream } from '../../src/hooks/useDreams';
import { CategoryChip } from '../../src/components/ui/CategoryChip';
import { DreamEditModal } from '../../src/components/capture/DreamEditModal';
import { formatEntryTimestamp } from '../../src/lib/format';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

export default function DreamDetailScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { data: dream, isLoading, isError } = useDream(id ?? '');
  const deleteDream = useDeleteDream();
  const [isEditOpen, setIsEditOpen] = useState(false);

  function onDelete(): void {
    if (!dream || deleteDream.isPending) {
      return;
    }
    Alert.alert(L().notes.dreamScreens.deleteQuestion, L().notes.dreamScreens.irreversible, [
      { text: L().notes.dreamScreens.cancel, style: 'cancel' },
      {
        text: L().notes.dreamScreens.delete,
        style: 'destructive',
        onPress: () => {
          deleteDream.mutate(dream.id, {
            onSuccess: () => router.back(),
            onError: () => Alert.alert(L().notes.dreamScreens.error, L().notes.dreamScreens.deleteFailed),
          });
        },
      },
    ]);
  }

  if (isLoading) {
    return (
      <View style={styles.center}>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().notes.dreamScreens.loading}</Text>
      </View>
    );
  }

  if (isError || !dream) {
    return (
      <View style={styles.center}>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().notes.dreamScreens.notFound}</Text>
      </View>
    );
  }

  const displayTitle = dream.title ?? dream.narrative.split('\n')[0];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{displayTitle}</Text>

      {dream.emotions.length > 0 && (
        <View style={styles.chips}>
          {dream.emotions.map((emotion) => (
            <CategoryChip key={emotion} label={emotion} />
          ))}
        </View>
      )}

      <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{dream.narrative}</Text>

      {dream.symbols.length > 0 && (
        <View style={styles.symbols}>
          {dream.symbols.map((symbol) => (
            <Text key={symbol} style={[styles.symbol, { color: theme.colors.inkSecondary }]}>
              #{symbol}
            </Text>
          ))}
        </View>
      )}

      {dream.clarityRating != null && (
        <Text style={[styles.clarity, { color: theme.colors.inkPrimary }]}>
          {'●'.repeat(dream.clarityRating)}
          {'○'.repeat(5 - dream.clarityRating)}
        </Text>
      )}

      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{formatEntryTimestamp(dream.createdAt)}</Text>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          style={[styles.editButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
          onPress={() => setIsEditOpen(true)}
        >
          <Text style={[styles.editButtonText, { color: theme.colors.accentForeground }]}>{L().notes.dreamScreens.edit}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={deleteDream.isPending}
          style={[styles.deleteButton, { borderRadius: theme.rounded.md }]}
          onPress={onDelete}
        >
          <Text style={[styles.deleteButtonText, { color: theme.colors.danger }]}>
            {deleteDream.isPending ? L().notes.dreamScreens.deleting : L().notes.dreamScreens.delete}
          </Text>
        </Pressable>
      </View>

      <DreamEditModal open={isEditOpen} dream={dream} onClose={() => setIsEditOpen(false)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 24,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 12,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginBottom: 12,
  },
  body: {
    fontSize: 15,
    marginBottom: 16,
  },
  symbols: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  symbol: {
    fontSize: 12,
  },
  clarity: {
    fontSize: 16,
    marginBottom: 12,
  },
  meta: {
    fontSize: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 24,
  },
  editButton: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignSelf: 'flex-start',
  },
  editButtonText: {
    fontWeight: '500',
  },
  deleteButton: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignSelf: 'flex-start',
  },
  deleteButtonText: {
    fontWeight: '500',
  },
});
