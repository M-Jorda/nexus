import { Image, StyleSheet, Text, View } from 'react-native';
import type { Person } from '@nexus/types';
import { CategoryChip } from '../ui/CategoryChip';
import { EntryRow } from '../ui/EntryRow';
import { useTheme } from '../../theme/useTheme';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function PersonRow({ person, onPress }: { person: Person; onPress: () => void }) {
  const theme = useTheme();

  return (
    <EntryRow
      onPress={onPress}
      leading={
        person.photoUrl ? (
          <Image source={{ uri: person.photoUrl }} style={styles.photo} />
        ) : (
          <View style={[styles.placeholder, { backgroundColor: theme.colors.surfaceOverlay }]}>
            <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{initials(person.name)}</Text>
          </View>
        )
      }
    >
      <Text style={[styles.name, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
        {person.name}
      </Text>
      {person.relationType ? <CategoryChip label={person.relationType} /> : null}
    </EntryRow>
  );
}

const styles = StyleSheet.create({
  photo: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  placeholder: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    fontSize: 13,
    fontWeight: '500',
  },
  name: {
    fontSize: 15,
  },
});
