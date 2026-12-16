import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '../../src/components/ui/Icon';
import { colorsFor, useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// The tab bar NEXUS had until 2026-10-10: one orange world, seven tabs.
const OLD_TABS: Array<{ title: string; icon: IconName; blocks: number[] }> = [
  { title: 'Regard', icon: 'eye', blocks: [120, 70, 90] },
  { title: 'Cap', icon: 'compass', blocks: [90, 140, 60] },
  { title: 'Cœur', icon: 'heartPulse', blocks: [150, 56, 80] },
  { title: 'Corps', icon: 'biceps', blocks: [170, 70] },
  { title: 'Esprit', icon: 'brain', blocks: [40, 80, 80, 80] },
  { title: 'Savoir', icon: 'lightbulb', blocks: [80, 110, 60] },
  { title: 'Menu', icon: 'menu', blocks: [60, 60, 60, 60] },
];

// Mel, 2026-10-10 — « garder l'ancienne app pour comparer… juste visuel »:
// a still picture of the former layout (one orange world, seven tabs), a
// tab chosen above. Nothing in it leads anywhere.
export default function OldLookScreen() {
  const theme = useTheme();
  const old = colorsFor('corps', theme.scheme);
  const [shown, setShown] = useState(0);
  const tab = OLD_TABS[shown]!;

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <Text style={[styles.intro, { color: theme.colors.inkSecondary }]}>
        {L().socle.oldLook.intro}
      </Text>
      <View style={styles.pills}>
        {OLD_TABS.map((item, index) => (
          <Pressable
            key={item.title}
            accessibilityRole="button"
            accessibilityState={{ selected: index === shown }}
            style={[
              styles.pill,
              index === shown
                ? { backgroundColor: theme.colors.accent }
                : { backgroundColor: theme.colors.surfaceOverlay },
            ]}
            onPress={() => setShown(index)}
          >
            <Text
              style={{
                color: index === shown ? theme.colors.accentForeground : theme.colors.inkPrimary,
                fontWeight: '600',
              }}
            >
              {item.title}
            </Text>
          </Pressable>
        ))}
      </View>

      <View
        accessible
        accessibilityLabel={L().socle.oldLook.preview(tab.title)}
        style={[styles.phone, { backgroundColor: old.surfaceBase, borderColor: theme.colors.borderHairline }]}
      >
        <View style={styles.screen}>
          <Text style={[styles.title, { color: old.inkPrimary }]}>
            {tab.title === 'Regard' ? L().socle.oldLook.today : tab.title}
          </Text>
          {tab.blocks.map((height, index) => (
            <View
              key={index}
              style={[styles.block, { height, backgroundColor: old.surfaceRaised, borderColor: old.borderHairline }]}
            >
              <View style={[styles.line, { width: '35%', backgroundColor: old.inkDisabled }]} />
              <View style={[styles.line, { width: '70%', backgroundColor: old.surfaceOverlay }]} />
              {index === 0 ? <View style={[styles.line, { width: '50%', backgroundColor: old.accent }]} /> : null}
            </View>
          ))}
        </View>
        <View style={[styles.bar, { backgroundColor: old.surfaceRaised, borderTopColor: old.borderHairline }]}>
          {OLD_TABS.map((item, index) => {
            const color = index === shown ? old.accentText : old.inkSecondary;
            return (
              <View key={item.title} style={styles.tab}>
                <Icon name={item.icon} size={18} color={color} />
                <Text style={[styles.tabLabel, { color }]} numberOfLines={1}>
                  {item.title}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, alignItems: 'center' },
  intro: { fontSize: 14, lineHeight: 20, alignSelf: 'stretch' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignSelf: 'stretch' },
  pill: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center' },
  phone: { width: 300, height: 600, borderWidth: 6, borderRadius: 32, overflow: 'hidden' },
  screen: { flex: 1, padding: 12, gap: 10, paddingTop: 28 },
  title: { fontSize: 18, fontWeight: '700' },
  block: { borderWidth: 1, borderRadius: 14, padding: 10, gap: 8 },
  line: { height: 8, borderRadius: 4 },
  bar: { flexDirection: 'row', borderTopWidth: 1, height: 54, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 2 },
  tabLabel: { fontSize: 8 },
});
