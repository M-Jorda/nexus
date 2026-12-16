import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { useRouter, type Href } from 'expo-router';
import { SpaceHeader } from '../../src/components/ui/SpaceHeader';
import { Icon, type IconName } from '../../src/components/ui/Icon';
import { ArrangeableStack } from '../../src/components/ui/ArrangeableStack';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';
import type { Strings } from '../../src/i18n/fr';
import { EDITION, isOn, type FeatureId } from '../../src/features';

interface Destination {
  id: ItemId;
  // Shown when this feature is on (none: the core).
  feature?: FeatureId;
  icon: IconName;
  // A space + sub-tab (tab route) or a stack screen.
  space?: { pathname: '/sante' | '/sport' | '/esprit'; tab: string };
  href?: Href;
}

// EXPERIENCE.md → Menu grid (DL-V2-13, DL-V2-18): every destination, grouped
// by domain. Outline icons, no per-module color (DL-V2-25).
// `id`: the group's old French title, kept as the key of Mel's saved order;
// names in L().common.menu. An item shows when its feature is on.
type ItemId = keyof Strings['common']['menu']['items'];
type GroupId = keyof Strings['common']['menu']['groups'];
const GROUPS: Array<{ id: GroupId; items: Destination[] }> = [
  {
    id: 'SANTÉ',
    items: [
      { id: 'nutrition', feature: 'repas', icon: 'utensils', space: { pathname: '/sante', tab: 'apercu' } },
      { id: 'foodLog', feature: 'repas', icon: 'notebook', space: { pathname: '/sante', tab: 'journal' } },
      { id: 'weight', feature: 'poids', icon: 'scale', space: { pathname: '/sante', tab: 'poids' } },
    ],
  },
  {
    id: 'SPORT',
    items: [
      { id: 'workouts', feature: 'sport', icon: 'dumbbell', space: { pathname: '/sport', tab: 'seances' } },
      { id: 'progress', feature: 'sport', icon: 'chart', space: { pathname: '/sport', tab: 'progression' } },
      { id: 'recovery', feature: 'sport', icon: 'heart', space: { pathname: '/sport', tab: 'recuperation' } },
      { id: 'program', feature: 'sport', icon: 'calendar', space: { pathname: '/sport', tab: 'programme' } },
    ],
  },
  {
    id: 'ESPRIT',
    items: [
      { id: 'notes', feature: 'notes', icon: 'notebook', space: { pathname: '/esprit', tab: 'notes' } },
      { id: 'dreams', feature: 'reves', icon: 'moon', space: { pathname: '/esprit', tab: 'reves' } },
      { id: 'graph', feature: 'graphe', icon: 'graph', space: { pathname: '/esprit', tab: 'graphe' } },
      { id: 'search', feature: 'notes', icon: 'search', space: { pathname: '/esprit', tab: 'recherche' } },
      { id: 'journal', feature: 'journal', icon: 'write', space: { pathname: '/esprit', tab: 'intime' } },
      { id: 'aiActions', feature: 'notes', icon: 'brainCircuit', space: { pathname: '/esprit', tab: 'journal' } },
    ],
  },
  {
    // Mel, 2026-09-28: what the Tête tab held (Personnes stays below).
    id: 'TÊTE',
    items: [
      { id: 'tasks', feature: 'memoire', icon: 'tasks', href: { pathname: '/memoire', params: { tab: 'taches' } } },
      { id: 'cards', feature: 'memoire', icon: 'memory', href: { pathname: '/memoire', params: { tab: 'fiches' } } },
      { id: 'jobs', feature: 'memoire', icon: 'profile', href: { pathname: '/memoire', params: { tab: 'emplois' } } },
      { id: 'places', feature: 'memoire', icon: 'place', href: { pathname: '/memoire', params: { tab: 'lieux' } } },
    ],
  },
  {
    id: 'ORGANISATION',
    items: [
      { id: 'calendar', feature: 'calendrier', icon: 'calendar', href: '/calendar' },
      { id: 'habits', feature: 'habitudes', icon: 'habits', href: '/habits' },
      { id: 'people', feature: 'memoire', icon: 'people', href: '/people' },
    ],
  },
  {
    id: 'COMPTE',
    items: [
      { id: 'profile', icon: 'profile', href: '/profile' },
      { id: 'settings', icon: 'settings', href: '/settings' },
      { id: 'feedback', icon: 'bug', href: '/feedback' },
    ],
  },
];

// Accent- and case-insensitive: "reve" finds "Rêves".
function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export default function MenuScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const needle = normalize(query);

  function open(destination: Destination): void {
    // Leaving the Menu: the screen stays mounted, so reset it for next time.
    Keyboard.dismiss();
    setQuery('');
    if (destination.space) {
      // `n` changes on every tap so the space re-selects this sub-tab even if
      // the link is identical to the previous one (useSubTab).
      router.navigate({
        pathname: destination.space.pathname,
        params: { tab: destination.space.tab, n: String(Date.now()) },
      });
    } else if (destination.href) {
      router.push(destination.href);
    }
  }

  function searchContent(): void {
    const text = query.trim();
    if (!text || !isOn('notes')) return;
    Keyboard.dismiss();
    setQuery('');
    router.navigate({ pathname: '/esprit', params: { tab: 'recherche', q: text, n: String(Date.now()) } });
  }

  const texts = L().common.menu;
  const label = (item: Destination) => texts.items[item.id];
  // Searching the notes and dreams: only with the notes feature.
  const canSearch = isOn('notes');
  const groups = GROUPS.map((group) => ({
    ...group,
    items: group.items
      // The web demo has no server to send a ticket to.
      .filter((item) => (!item.feature || isOn(item.feature)) && !(EDITION === 'demo' && item.id === 'feedback'))
      .filter((item) => !needle || normalize(label(item)).includes(needle)),
  })).filter((group) => group.items.length > 0);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
      <SpaceHeader title={texts.title} menu={false} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.search, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <Icon name="search" size={18} />
          <TextField
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={searchContent}
            placeholder={canSearch ? texts.placeholder : texts.placeholderGo}
            placeholderTextColor={theme.colors.inkSecondary}
            returnKeyType="search"
            accessibilityLabel={canSearch ? texts.searchLabel : texts.goLabel}
            style={[styles.searchInput, { color: theme.colors.inkPrimary }]}
          />
        </View>

        {/* Mel, 2026-10-11: the groups in Mel's order (« Ranger les cartes »). */}
        <ArrangeableStack
          storageKey="menu"
          cards={GROUPS.filter(({ items }) => items.some((item) => !item.feature || isOn(item.feature))).map(
            ({ id }) => {
              const group = groups.find((shown) => shown.id === id);
              return {
                id,
                name: texts.groups[id],
                node: group ? (
                  <View style={styles.group}>
                    <Text style={[styles.groupTitle, { color: theme.colors.inkSecondary }]}>
                      {texts.groups[group.id].toUpperCase()}
                    </Text>
                    <View style={styles.grid}>
                      {group.items.map((item) => (
                        <Pressable
                          key={item.id}
                          accessibilityRole="button"
                          accessibilityLabel={label(item)}
                          style={({ pressed }) => [
                            styles.tile,
                            { backgroundColor: theme.colors.surfaceOverlay },
                            pressed && styles.pressed,
                          ]}
                          onPress={() => open(item)}
                        >
                          <Icon name={item.icon} size={20} color={theme.colors.inkPrimary} />
                          <Text style={[styles.tileLabel, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                            {label(item)}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null,
              };
            },
          )}
        />

        {needle && groups.length === 0 && canSearch ? (
          <Pressable accessibilityRole="button" style={styles.searchHint} onPress={searchContent}>
            <Text style={[styles.searchHintText, { color: theme.colors.accentText }]}>
              {texts.searchIn(query.trim())}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 8,
  },
  group: {
    marginBottom: 18,
  },
  groupTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.32,
    marginBottom: 8,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tile: {
    width: '23%',
    flexGrow: 0,
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 4,
    paddingVertical: 10,
    borderRadius: 14,
  },
  pressed: {
    opacity: 0.7,
  },
  tileLabel: {
    fontSize: 12,
    textAlign: 'center',
  },
  searchHint: {
    minHeight: 48,
    justifyContent: 'center',
  },
  searchHintText: {
    fontSize: 15,
  },
});
