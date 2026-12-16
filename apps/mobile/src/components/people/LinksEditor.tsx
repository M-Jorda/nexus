import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import type { PersonLink, PersonLinkType } from '@nexus/types';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// A person's (or Mel's own) links, edited in the profile and the person
// form: tap the type to cycle it, type the value, × to remove.

const MAX_LINKS = 10;
const LINK_TYPES: readonly PersonLinkType[] = ['phone', 'email', 'github', 'linkedin', 'website'];
const linkLabel = (type: PersonLinkType): string => L().memoire.people.links[type];

// A UI-only key per row: with the index as key, removing a middle row gave
// its focus and text state to the next one. Dropped before saving.
export interface EditableLink extends PersonLink {
  key: string;
}
let linkKeyCounter = 0;
const newLinkKey = () => `link-${(linkKeyCounter += 1)}`;

export const toEditableLinks = (links: PersonLink[]): EditableLink[] =>
  links.map((link) => ({ ...link, key: newLinkKey() }));

// What gets saved: filled rows only, trimmed, without the UI key.
export const cleanLinks = (links: EditableLink[]): PersonLink[] =>
  links.filter((link) => link.value.trim().length > 0).map((link) => ({ type: link.type, value: link.value.trim() }));

function nextLinkType(current: PersonLinkType): PersonLinkType {
  const index = LINK_TYPES.indexOf(current);
  return LINK_TYPES[(index + 1) % LINK_TYPES.length]!;
}

export function LinksEditor({ links, onChange }: { links: EditableLink[]; onChange: (links: EditableLink[]) => void }) {
  const theme = useTheme();
  const patch = (key: string, change: Partial<PersonLink>) =>
    onChange(links.map((link) => (link.key === key ? { ...link, ...change } : link)));

  return (
    <>
      {links.map((link) => (
        <View key={link.key} style={styles.linkRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().memoire.people.linkType(linkLabel(link.type))}
            style={[
              styles.linkTypeButton,
              { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md },
            ]}
            onPress={() => patch(link.key, { type: nextLinkType(link.type) })}
          >
            <Text style={[styles.linkTypeButtonText, { color: theme.colors.inkPrimary }]}>{linkLabel(link.type)}</Text>
          </Pressable>
          <TextField
            value={link.value}
            onChangeText={(value) => patch(link.key, { value })}
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
          />
          <Pressable
            accessibilityLabel={L().memoire.people.removeLink}
            onPress={() => onChange(links.filter((other) => other.key !== link.key))}
          >
            <Icon name="close" size={18} />
          </Pressable>
        </View>
      ))}
      {links.length < MAX_LINKS ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => onChange([...links, { key: newLinkKey(), type: 'phone', value: '' }])}
        >
          <Text style={[styles.addLink, { color: theme.colors.accentText }]}>{L().memoire.people.addLink}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  linkTypeButton: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 10 },
  linkTypeButtonText: { fontSize: 13 },
  input: { flex: 1, borderWidth: 1, padding: 12, fontSize: 15 },
  addLink: { fontSize: 14, fontWeight: '500', marginTop: 4 },
});
