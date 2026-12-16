import type { ViewStyle } from 'react-native';
import { useColorScheme } from 'react-native';
import {
  darkColors,
  espritDarkColors,
  espritLightColors,
  lightColors,
  rounded,
  shadow,
  spacing,
  typography,
  type ThemeColors,
} from './tokens';
import { useAppearanceStore } from '../store/appearance.store';
import { resolveScheme } from '../lib/appearance-prefs';
import { useSpaceStore } from '../store/space.store';
import type { Space } from '../lib/space-prefs';

interface ThemeShadow {
  card: ViewStyle;
  float: ViewStyle;
}

interface Theme {
  scheme: 'light' | 'dark';
  // Mel, 2026-10-10: the world shown (Corps orange, Esprit lavender).
  space: Space;
  colors: ThemeColors;
  shadow: ThemeShadow;
  rounded: typeof rounded;
  spacing: typeof spacing;
  typography: typeof typography;
}

// Story 15.1: the scheme comes from Réglages → Apparence (dark by default),
// held in appearance.store — Sombre / Clair ignore the phone entirely; only
// "Comme le téléphone" follows useColorScheme(). Call sites are unchanged.
export function useTheme(): Theme {
  const pref = useAppearanceStore((state) => state.pref);
  const systemScheme = useColorScheme();
  const scheme = resolveScheme(pref, systemScheme);
  const space = useSpaceStore((state) => state.space);
  return {
    scheme,
    space,
    colors: colorsFor(space, scheme),
    shadow: scheme === 'dark' ? shadow.dark : shadow.light,
    rounded,
    spacing,
    typography,
  };
}

// A world's colors whatever the world shown (the Regard's two cards).
export function colorsFor(space: Space, scheme: 'light' | 'dark'): ThemeColors {
  if (space === 'esprit') return scheme === 'dark' ? espritDarkColors : espritLightColors;
  return scheme === 'dark' ? darkColors : lightColors;
}
