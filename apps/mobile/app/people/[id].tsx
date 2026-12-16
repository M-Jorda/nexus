import { Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { MentionEntryType, PersonLinkType } from '@nexus/types';
import { useDeletePerson, usePerson, usePersonMentions } from '../../src/hooks/usePeople';
import { CategoryChip } from '../../src/components/ui/CategoryChip';
import { formatEntryTimestamp } from '../../src/lib/format';
import { birthdayLabel } from '../../src/lib/memoire';
import { FactsSection } from '../../src/components/memoire/FactsSection';
import { useCards } from '../../src/hooks/useMemoire';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

const linkLabel = (type: PersonLinkType): string => L().memoire.people.links[type];

function linkHref(type: PersonLinkType, value: string): string {
  if (type === 'phone') return `tel:${value}`;
  if (type === 'email') return `mailto:${value}`;
  if (/^https?:\/\//.test(value)) return value;
  if (type === 'github') return `https://github.com/${value}`;
  if (type === 'linkedin') return `https://www.linkedin.com/in/${value}`;
  return `https://${value}`;
}

const ENTRY_ROUTE: Record<MentionEntryType, (entryId: string) => string> = {
  note: (entryId) => `/notes/${entryId}`,
  dream: (entryId) => `/dreams/${entryId}`,
  // Events have no dedicated detail route on mobile either — same fallback
  // destination as the web detail view.
  event: () => '/calendar',
};

const entryLabel = (type: MentionEntryType): string => L().memoire.people.entries[type];

export default function PersonDetailScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id: string | string[] }>();
  // `?? ''` applies to both branches (an empty array's `[0]` is `undefined`
  // too) — same guard as dreams/[id].tsx's `id ?? ''` at its useDream call.
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const router = useRouter();
  const { data: person, isLoading, isError } = usePerson(id);
  const { data: mentions } = usePersonMentions(id);
  // Epic 24 (Vent): filtered again here — an empty id would match every card.
  const taught = useCards({ personId: id }).data?.filter((card) => card.personId === id);
  const deletePerson = useDeletePerson();

  function onDelete(): void {
    if (!person || deletePerson.isPending) {
      return;
    }
    Alert.alert(L().memoire.people.deleteTitle, L().memoire.people.deleteBody, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () => {
          deletePerson.mutate(person.id, {
            onSuccess: () => router.back(),
            onError: () => Alert.alert(L().common.error, L().common.deleteFailed),
          });
        },
      },
    ]);
  }

  if (isLoading) {
    return (
      <View style={styles.center}>
        <Text style={[styles.metaText, { color: theme.colors.inkSecondary }]}>{L().common.loading}</Text>
      </View>
    );
  }

  if (isError || !person) {
    return (
      <View style={styles.center}>
        <Text style={[styles.metaText, { color: theme.colors.inkSecondary }]}>{L().memoire.people.notFound}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: person.name }} />

      <View style={styles.header}>
        {person.photoUrl ? (
          <Image source={{ uri: person.photoUrl }} style={styles.photo} />
        ) : (
          <View style={[styles.placeholder, { backgroundColor: theme.colors.surfaceOverlay }]}>
            <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>
              {person.name.slice(0, 1).toUpperCase()}
            </Text>
          </View>
        )}
        <View style={styles.headerText}>
          <Text style={[styles.name, { color: theme.colors.inkPrimary }]}>{person.name}</Text>
          {person.relationType ? <CategoryChip label={person.relationType} /> : null}
          {person.birthday ? (
            <Text style={[styles.metaText, { color: theme.colors.inkSecondary }]}>
              Anniversaire : {birthdayLabel(person.birthday)}
            </Text>
          ) : null}
        </View>
      </View>

      {person.links.length > 0 ? (
        <View style={styles.linksRow}>
          {person.links.map((link, index) => (
            <Pressable
              key={index}
              style={[styles.linkChip, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
              onPress={() =>
                Linking.openURL(linkHref(link.type, link.value)).catch(() =>
                  Alert.alert(L().common.error, L().memoire.people.linkFailed),
                )
              }
            >
              <Text style={[styles.linkChipText, { color: theme.colors.accentText }]}>
                {linkLabel(link.type)}: {link.value}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {person.note ? <Text style={[styles.note, { color: theme.colors.inkPrimary }]}>{person.note}</Text> : null}

      {/* Story 17.3 (FR-35): facts the AI (or Mel) attached to this person. */}
      <FactsSection subject={{ personId: person.id }} />

      {/* Epic 24 (Vent): what Mel learnt from this person. */}
      {taught && taught.length > 0 ? (
        <>
          <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>
            {L().memoire.learned.fromPerson(person.name)}
          </Text>
          {taught.map((card) => (
            <Pressable
              key={card.id}
              style={[styles.mentionRow, { borderBottomColor: theme.colors.borderHairline }]}
              onPress={() => router.push(`/cards/${card.id}`)}
            >
              <Text style={[styles.mentionPreview, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {card.title}
              </Text>
            </Pressable>
          ))}
        </>
      ) : null}

      <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>{L().memoire.people.mentions}</Text>
      {!mentions || mentions.length === 0 ? (
        <Text style={[styles.metaText, { color: theme.colors.inkSecondary }]}>{L().memoire.people.noMentions}</Text>
      ) : (
        mentions.map((mention) => (
          <Pressable
            key={mention.id}
            style={[styles.mentionRow, { borderBottomColor: theme.colors.borderHairline }]}
            onPress={() => router.push(ENTRY_ROUTE[mention.entryType](mention.entryId))}
          >
            <CategoryChip label={entryLabel(mention.entryType)} />
            <View style={styles.mentionText}>
              <Text style={[styles.mentionPreview, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                {mention.entryPreview}
              </Text>
              {mention.entryDate ? (
                <Text style={[styles.metaText, { color: theme.colors.inkSecondary }]}>
                  {formatEntryTimestamp(mention.entryDate)}
                </Text>
              ) : null}
            </View>
          </Pressable>
        ))
      )}

      <Pressable
        accessibilityRole="button"
        style={[styles.editButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
        onPress={() => router.push(`/people/new?personId=${person.id}`)}
      >
        <Text style={[styles.editButtonText, { color: theme.colors.accentForeground }]}>{L().memoire.people.edit}</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        disabled={deletePerson.isPending}
        style={[styles.deleteButton, { borderRadius: theme.rounded.md }]}
        onPress={onDelete}
      >
        <Text style={[styles.deleteButtonText, { color: theme.colors.danger }]}>
          {deletePerson.isPending ? L().common.deleting : L().common.delete}
        </Text>
      </Pressable>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  photo: {
    width: 64,
    height: 64,
    borderRadius: 32,
  },
  placeholder: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    fontSize: 20,
  },
  headerText: {
    gap: 4,
  },
  name: {
    fontSize: 20,
    fontWeight: '700',
  },
  linksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  linkChip: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  linkChipText: {
    fontSize: 13,
  },
  note: {
    fontSize: 15,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  metaText: {
    fontSize: 13,
  },
  mentionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  mentionText: {
    flex: 1,
    minWidth: 0,
  },
  mentionPreview: {
    fontSize: 14,
  },
  editButton: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 24,
  },
  editButtonText: {
    fontWeight: '500',
  },
  deleteButton: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  deleteButtonText: {
    fontWeight: '500',
  },
});
