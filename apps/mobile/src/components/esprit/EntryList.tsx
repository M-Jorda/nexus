import { useRef, useState, type ReactNode } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { SkeletonRow } from '../ui/SkeletonRow';
import { EntryRow } from '../ui/EntryRow';
import { useTheme } from '../../theme/useTheme';
import { runSync } from '../../offline/sync-executor';
import { L } from '../../i18n';

// Esprit's entry lists (notes, dreams): skeleton while loading, a retry
// when nothing could be loaded, an empty state with its call to action,
// pull-to-refresh, and rows opening their detail screen.
export function EntryList<T extends { id: string }>({
  query,
  href,
  emptyText,
  ctaLabel,
  onCta,
  leading,
  header,
  children,
}: {
  query: {
    data: T[] | undefined;
    isLoading: boolean;
    isError: boolean;
    isRefetching: boolean;
    refetch: () => unknown;
  };
  href: (item: T) => Href;
  emptyText: string;
  ctaLabel: string;
  onCta: () => void;
  leading?: (item: T) => ReactNode;
  // Mel, 2026-10-05: scrolls with the list (Esprit's filters and banners).
  header?: ReactNode;
  children: (item: T) => ReactNode;
}) {
  const theme = useTheme();
  const router = useRouter();
  const isNavigating = useRef(false);
  // Only Mel's own pull shows the spinner: a background refetch (a voice note
  // waiting for its transcript is re-read every 4 s) flashed it each time
  // (Mel, 2026-10-06). The pull also sends what waits for the PC.
  const [pulling, setPulling] = useState(false);

  async function onPull(): Promise<void> {
    setPulling(true);
    void runSync();
    try {
      await query.refetch();
    } finally {
      setPulling(false);
    }
  }

  function open(item: T): void {
    // Guards against a rapid double-tap pushing the same detail screen twice.
    if (isNavigating.current) return;
    isNavigating.current = true;
    router.push(href(item));
    setTimeout(() => {
      isNavigating.current = false;
    }, 600);
  }

  if (query.isLoading) {
    return (
      <ScrollView>
        {[1, 2, 3, 4, 5].map((n) => (
          <SkeletonRow key={n} />
        ))}
      </ScrollView>
    );
  }

  // The full-screen error only when there is nothing to show: a failed
  // background refetch keeps the loaded list (and pull-to-refresh).
  if (!query.data && query.isError) {
    return (
      <View style={styles.placeholder}>
        <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>
          {L().notes.capture.loadError}
        </Text>
        <Pressable
          accessibilityRole="button"
          style={[styles.retryButton, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
          onPress={() => query.refetch()}
        >
          <Text style={[styles.buttonText, { color: theme.colors.inkPrimary }]}>{L().common.retry}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <FlatList
      contentContainerStyle={styles.listContent}
      data={query.data ?? []}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={header ? <>{header}</> : null}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void onPull()} />}
      ListEmptyComponent={
        <View style={styles.placeholder}>
          <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{emptyText}</Text>
          <Pressable
            accessibilityRole="button"
            style={[styles.ctaButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
            onPress={onCta}
          >
            <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{ctaLabel}</Text>
          </Pressable>
        </View>
      }
      renderItem={({ item }) => (
        <EntryRow onPress={() => open(item)} leading={leading?.(item)}>
          {children(item)}
        </EntryRow>
      )}
    />
  );
}

const styles = StyleSheet.create({
  // EntryRow pads 8 → rows line up with the 16 px compose field.
  listContent: { paddingHorizontal: 8 },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 16,
    paddingVertical: 64,
  },
  placeholderText: { fontSize: 15, textAlign: 'center' },
  ctaButton: { paddingHorizontal: 16, paddingVertical: 10 },
  retryButton: { paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1 },
  buttonText: { fontWeight: '500' },
});
