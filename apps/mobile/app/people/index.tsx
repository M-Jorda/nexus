import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { Stack, useRouter } from 'expo-router';
import { usePeopleList } from '../../src/hooks/usePeople';
import { useBirthdayImport } from '../../src/hooks/useBirthdayImport';
import { Icon } from '../../src/components/ui/Icon';
import { SkeletonRow } from '../../src/components/ui/SkeletonRow';
import { PersonRow } from '../../src/components/people/PersonRow';
import { useTheme } from '../../src/theme/useTheme';
import { withSyncDot } from '../../src/components/ui/HeaderRight';
import { L } from '../../src/i18n';

export default function PeopleScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { data: people, isLoading, isError, refetch } = usePeopleList();
  const [searchQuery, setSearchQuery] = useState('');
  const birthdays = useBirthdayImport();

  // AC: real-time client-side filter over the already-fetched list — same
  // no-network-round-trip rationale as the web PeopleView.
  const filteredPeople = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query || !people) {
      return people ?? [];
    }
    return people.filter((person) => person.name.toLowerCase().includes(query));
  }, [people, searchQuery]);

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: L().memoire.people.title,
          headerRight: withSyncDot(() => (
            <Pressable
              accessibilityRole="button"
              style={styles.headerButton}
              onPress={() => router.push('/people/new')}
            >
              <Text style={[styles.headerAction, { color: theme.colors.accentText }]}>{L().memoire.people.new}</Text>
            </Pressable>
          )),
        }}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: birthdays.importing }}
        disabled={birthdays.importing}
        style={[styles.importRow, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
        onPress={() => void birthdays.run()}
      >
        {birthdays.importing ? (
          <ActivityIndicator color={theme.colors.accentText} />
        ) : (
          <Icon name="cake" size={18} color={theme.colors.accentText} />
        )}
        <Text style={[styles.importText, { color: theme.colors.accentText }]}>
          {L().memoire.people.importBirthdays}
        </Text>
      </Pressable>

      {people && people.length > 0 ? (
        <TextField
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={L().memoire.people.searchPlaceholder}
          style={[
            styles.search,
            {
              borderColor: theme.colors.borderHairline,
              borderRadius: theme.rounded.md,
              color: theme.colors.inkPrimary,
            },
          ]}
        />
      ) : null}

      {isLoading ? (
        <View style={styles.content}>
          {[1, 2, 3].map((n) => (
            <SkeletonRow key={n} />
          ))}
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <Text style={[styles.metaText, { color: theme.colors.inkSecondary }]}>{L().memoire.people.loadError}</Text>
          <Pressable
            accessibilityRole="button"
            style={[styles.retryButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
            onPress={() => refetch()}
          >
            <Text style={[styles.retryButtonText, { color: theme.colors.accentForeground }]}>{L().common.retry}</Text>
          </Pressable>
        </View>
      ) : people && people.length > 0 ? (
        <FlatList
          data={filteredPeople}
          keyExtractor={(person) => person.id}
          contentContainerStyle={styles.content}
          renderItem={({ item }) => <PersonRow person={item} onPress={() => router.push(`/people/${item.id}`)} />}
        />
      ) : (
        <View style={styles.center}>
          <Text style={[styles.metaText, { color: theme.colors.inkSecondary }]}>{L().memoire.people.empty}</Text>
          <Pressable
            accessibilityRole="button"
            style={[styles.retryButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
            onPress={() => router.push('/people/new')}
          >
            <Text style={[styles.retryButtonText, { color: theme.colors.accentForeground }]}>
              {L().memoire.people.newTitle}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  importRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  importText: {
    fontSize: 14,
    fontWeight: '500',
  },
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  search: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 16,
  },
  metaText: {
    fontSize: 15,
    textAlign: 'center',
  },
  retryButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryButtonText: {
    fontWeight: '500',
  },
  headerButton: {
    minHeight: 48,
    justifyContent: 'center',
  },
  headerAction: {
    fontWeight: '500',
    fontSize: 15,
  },
});
