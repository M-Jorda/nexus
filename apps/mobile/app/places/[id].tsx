import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { FactsSection } from '../../src/components/memoire/FactsSection';
import { AiBadge, MemoireOffline } from '../../src/components/memoire/MemoireBits';
import { Icon } from '../../src/components/ui/Icon';
import { useDeletePlace, usePlace } from '../../src/hooks/useMemoire';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// A place's card (Story 17.3, FR-35): address (opens the maps app), note,
// everything noted about it.
export default function PlaceDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: place, isLoading, isError } = usePlace(id ?? '');
  const deletePlace = useDeletePlace();

  if (isLoading) {
    return null;
  }
  if (!place) {
    return isError ? <MemoireOffline /> : null;
  }

  function onDelete(): void {
    Alert.alert(L().memoire.places.deleteTitle, L().memoire.places.deleteBody, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () => deletePlace.mutate(place!.id, { onSuccess: () => router.back() }),
      },
    ]);
  }

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: place.name }} />
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{place.name}</Text>
        {place.origin === 'ai' ? <AiBadge /> : null}
      </View>
      {place.address ? (
        <Pressable
          accessibilityRole="link"
          accessibilityHint={L().memoire.places.mapsHint}
          style={styles.addressRow}
          onPress={() => void Linking.openURL(`geo:0,0?q=${encodeURIComponent(place.address!)}`)}
        >
          <Icon name="place" size={18} color={theme.colors.accentText} />
          <Text style={[styles.address, { color: theme.colors.accentText }]}>{place.address}</Text>
        </Pressable>
      ) : null}
      {place.note ? <Text style={[styles.note, { color: theme.colors.inkPrimary }]}>{place.note}</Text> : null}
      <FactsSection subject={{ placeId: place.id }} />
      {place.sourceNoteId ? (
        <Pressable
          accessibilityRole="button"
          style={styles.link}
          onPress={() => router.push(`/notes/${place.sourceNoteId}`)}
        >
          <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{L().memoire.places.source}</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        style={[styles.button, { backgroundColor: theme.colors.accent }]}
        onPress={() => router.push(`/places/edit?id=${place.id}`)}
      >
        <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{L().memoire.places.edit}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.link} onPress={onDelete}>
        <Text style={[styles.linkText, { color: theme.colors.danger }]}>{L().common.delete}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    gap: 8,
    paddingBottom: 48,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    flexShrink: 1,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
  },
  address: {
    fontSize: 15,
  },
  note: {
    fontSize: 15,
  },
  link: {
    minHeight: 48,
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 15,
    fontWeight: '500',
  },
  button: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
