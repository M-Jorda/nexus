import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SPACE_TABS, spaceOfTab, type Space } from '../../lib/space-prefs';
import { useSpaceStore } from '../../store/space.store';
import { useTheme } from '../../theme/useTheme';
import { Icon, type IconName } from './Icon';
import { isOn, isTabOn } from '../../features';
import { L } from '../../i18n';

const TAB_ICONS: Record<string, IconName> = {
  index: 'eye',
  voies: 'compass',
  sante: 'heartPulse',
  sport: 'biceps',
  esprit: 'notebook',
  savoir: 'lightbulb',
};

const SWITCH_SIZE = 56;

// Mel, 2026-10-10 — « le B, de loin »: Regard · the world's two tabs around
// a round switch · Cap. The switch goes to the other world — from one of its
// tabs to the matching one there. Mel, 2026-11-02 — « aller dans les notes »
// took too long: towards Esprit it opens Notes from anywhere, towards Corps the
// Corps tab last seen. A tab of the other world reached some other way (a
// notification, a link) brings its world along.
export function SpaceTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const space = useSpaceStore((s) => s.space);
  const setSpace = useSpaceStore((s) => s.setSpace);
  const focused = state.routes[state.index]?.name ?? 'index';
  // A custom bar hides itself while typing (tabBarHideOnKeyboard is the
  // default bar's own).
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  // Only when the tab shown changes (a switch changes the world first).
  const seen = useRef<string | null>(null);
  const lastCorps = useRef<string>(SPACE_TABS.corps[0]);
  useEffect(() => {
    if (seen.current === focused) return;
    seen.current = focused;
    if (spaceOfTab(focused) === 'corps') lastCorps.current = focused;
    const own = spaceOfTab(focused);
    if (own && own !== useSpaceStore.getState().space) setSpace(own);
  }, [focused, setSpace]);

  function go(name: string): void {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (focused !== name && !event.defaultPrevented) navigation.navigate(name);
  }

  function swap(): void {
    const next: Space = space === 'corps' ? 'esprit' : 'corps';
    setSpace(next);
    go(next === 'esprit' ? SPACE_TABS.esprit[0] : lastCorps.current);
  }

  function tab(name: string) {
    const route = state.routes.find((r) => r.name === name);
    // Mel, 2026-11-04: a tab whose features are off (NEXUS Alpha) isn't drawn.
    if (!route || !isTabOn(name)) return null;
    const label = descriptors[route.key]?.options.title ?? name;
    const active = focused === name;
    const color = active ? theme.colors.accentText : theme.colors.inkSecondary;
    return (
      <Pressable
        key={name}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={label}
        style={styles.tab}
        onPress={() => go(name)}
      >
        <Icon name={TAB_ICONS[name] ?? 'grid'} color={color} size={24} />
        <Text style={[styles.label, { color }, active && styles.labelActive]}>{label}</Text>
      </Pressable>
    );
  }

  const [left, right] = SPACE_TABS[space];
  // The switch only when the other world has a tab left; its long press, the
  // assistant. Without it, the assistant takes its place.
  const other: Space = space === 'corps' ? 'esprit' : 'corps';
  const canSwap = SPACE_TABS[other].some(isTabOn);
  if (typing) return null;
  return (
    <View
      style={[
        styles.bar,
        {
          height: 64 + insets.bottom,
          paddingBottom: insets.bottom,
          backgroundColor: theme.colors.surfaceRaised,
          borderTopColor: theme.colors.borderHairline,
        },
      ]}
    >
      {tab('index')}
      {tab(left)}
      {canSwap ? (
        <View style={styles.tab}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().socle.switchTo(space === 'corps')}
            accessibilityHint={isOn('assistant') ? L().socle.assistantHint : undefined}
            style={[styles.switch, { backgroundColor: theme.colors.accent, borderColor: theme.colors.surfaceBase }]}
            onPress={swap}
            // Mel, 2026-10-10: a long press opens the assistant (app/assistant.tsx).
            onLongPress={
              isOn('assistant') ? () => router.push({ pathname: '/assistant', params: { from: focused } }) : undefined
            }
            delayLongPress={350}
          >
            <Icon name="swap" color={theme.colors.accentForeground} size={24} />
          </Pressable>
        </View>
      ) : isOn('assistant') ? (
        // Mel, 2026-11-04 — one world only (NEXUS Alpha): the round button is
        // the assistant itself, a tap away (« les repas à la voix »).
        <View style={styles.tab}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().assistant.open}
            style={[styles.switch, { backgroundColor: theme.colors.accent, borderColor: theme.colors.surfaceBase }]}
            onPress={() => router.push({ pathname: '/assistant', params: { from: focused } })}
          >
            <Icon name="chat" color={theme.colors.accentForeground} size={24} />
          </Pressable>
        </View>
      ) : null}
      {tab(right)}
      {tab('voies')}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 48 },
  label: { fontSize: 12 },
  labelActive: { fontWeight: '700' },
  switch: {
    width: SWITCH_SIZE,
    height: SWITCH_SIZE,
    borderRadius: SWITCH_SIZE / 2,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -26,
  },
});
