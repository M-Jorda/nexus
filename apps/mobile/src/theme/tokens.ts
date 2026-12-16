// Mirrors _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-09-24/DESIGN.md
// (v2 — graphite dark by default + warm light, one ember orange). Update both together.
// Existing key names are kept from v1 so every useTheme() call site picks up
// the v2 palette unchanged; the DESIGN.md role of each key is noted below.

// Every value here is a hex literal — typed as such (rather than plain
// `string`) so it satisfies react-native-android-widget's `ColorProp`
// (`` `#${string}` | rgba(...) ``) at the widget files without a cast.
export type HexColor = `#${string}`;

export interface ThemeColors {
  surfaceBase: HexColor; // bg
  surfaceRaised: HexColor; // surface — cards, bottom bar, sheets
  surfaceOverlay: HexColor; // surface-raised — chips, segmented control, ring track
  inkPrimary: HexColor; // text
  inkSecondary: HexColor; // text-muted
  // Not a DESIGN.md role: disabled / placeholder ink. WCAG exempts disabled
  // text from contrast minimums, so it may sit below 4.5:1.
  inkDisabled: HexColor;
  borderHairline: HexColor; // line
  // The single accent (DL-V2-25): fills, rings, gauges, selected states. Same
  // orange in both modes (DL-V2-12). Never use it as small text on the light
  // background (2.67:1) — use `accentText` for that.
  accent: HexColor;
  // Orange as text or as an icon on the page (links, "+ repas", active tab).
  accentText: HexColor;
  accent2: HexColor; // series-2 (gold)
  accentForeground: HexColor; // on-accent — black text on orange (DL-V2-11)
  success: HexColor; // ok — graphics (sync dot, goal line)
  // Small green text (deltas, checks): text-safe in light mode (4.84:1 on
  // surfaceOverlay, where success is only 4.09:1).
  successText: HexColor;
  warning: HexColor;
  // Mel, 2026-10-10: calories past the goal, under maintenance — a yellow
  // apart from the orange accent (« jaune pour au-dessus du déficit »).
  caution: HexColor;
  danger: HexColor; // alert
  // Banner triad (offline/warning notices — sante.tsx, calendar/index.tsx,
  // nutrition screens) — a tinted-surface/border/text set derived from
  // `warning` (the gold of series-2 in v2).
  warningSurface: HexColor;
  warningBorder: HexColor;
  warningText: HexColor;
  // Data series, always used in this order (routines, macros) — data colors,
  // not module colors: the per-module cat* palette is retired (DL-V2-25).
  series1: HexColor;
  series2: HexColor;
  series3: HexColor;
  series4: HexColor;
  series5: HexColor;
  scrim: HexColor; // dims content behind bottom sheets
}

export const lightColors: ThemeColors = {
  surfaceBase: '#FAF7F2',
  surfaceRaised: '#FFFFFF',
  surfaceOverlay: '#F1ECE4',
  inkPrimary: '#1C1917',
  inkSecondary: '#736A60',
  inkDisabled: '#B5ADA3',
  borderHairline: '#E6DFD5',
  accent: '#FF6B1A',
  accentText: '#B8440A',
  accent2: '#C7841C',
  accentForeground: '#121316',
  // 4.5:1 on surfaceBase but only 4.09:1 on surfaceOverlay — no small green
  // text on surfaceOverlay.
  success: '#348144',
  successText: '#2E7440',
  warning: '#C7841C',
  caution: '#E3B505',
  danger: '#C93F43',
  warningSurface: '#FBF1DC',
  warningBorder: '#E9CF94',
  warningText: '#8A5A00',
  series1: '#FF6B1A',
  series2: '#C7841C',
  series3: '#8C8378',
  series4: '#3A78B5',
  series5: '#9A5AB0',
  scrim: '#00000099',
};

export const darkColors: ThemeColors = {
  surfaceBase: '#15181D',
  surfaceRaised: '#1C2027',
  surfaceOverlay: '#262B33',
  inkPrimary: '#F3EDE4',
  inkSecondary: '#A89F94',
  inkDisabled: '#6B655E',
  borderHairline: '#2F3540',
  accent: '#FF6B1A',
  accentText: '#FF6B1A',
  accent2: '#F5C04A',
  accentForeground: '#121316',
  success: '#6BBF7A',
  successText: '#6BBF7A',
  warning: '#F5C04A',
  caution: '#F7D84A',
  danger: '#F26D70',
  warningSurface: '#2A2518',
  warningBorder: '#5A4A22',
  warningText: '#F5C04A',
  series1: '#FF6B1A',
  series2: '#F5C04A',
  series3: '#A89F94',
  series4: '#6FA8DC',
  series5: '#C98BDB',
  scrim: '#00000099',
};

// Mel, 2026-10-10 — NEXUS Esprit (Notes, Savoir): the same app, its own
// world — bluish grounds and a lavender accent in place of the orange. Only
// the grounds, inks and accent move; the status colors (ok, caution, alert)
// keep their meaning in both worlds.
export const espritDarkColors: ThemeColors = {
  ...darkColors,
  surfaceBase: '#161827',
  surfaceRaised: '#1E2133',
  surfaceOverlay: '#262A40',
  inkPrimary: '#EEEAF6',
  inkSecondary: '#A7A3BD',
  inkDisabled: '#67637C',
  borderHairline: '#2E3250',
  accent: '#A495FF',
  accentText: '#A495FF',
  series1: '#A495FF',
};

export const espritLightColors: ThemeColors = {
  ...lightColors,
  surfaceBase: '#F6F4FB',
  surfaceRaised: '#FFFFFF',
  surfaceOverlay: '#ECE9F6',
  inkPrimary: '#1B1A24',
  inkSecondary: '#6A6680',
  inkDisabled: '#AEAAC0',
  borderHairline: '#E0DCEE',
  accent: '#7B6CF0',
  // Lavender as text on white: darker (the accent itself is only for fills).
  accentText: '#4F42C2',
  series1: '#7B6CF0',
};

// Ink for a mark (check, label) drawn on an arbitrary fill such as a
// habit's own colour: near-black on light fills, white on dark ones.
// `accentForeground` is only correct on `accent`.
export function readableInkOn(fill: string): HexColor {
  const hex = fill.replace('#', '');
  if (!/^[0-9a-fA-F]{6}/.test(hex)) return '#121316';
  const channel = (i: number) => {
    const c = parseInt(hex.substring(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return luminance > 0.18 ? '#121316' : '#FFFFFF';
}

// DESIGN.md v2 (Elevation & Depth): no shadows — depth is tonal
// (surfaceBase < surfaceRaised < surfaceOverlay) with a 1 px borderHairline
// between layers. The object shape is kept so existing `theme.shadow.card` /
// `.float` spreads still compile; they now render nothing.
export const shadow = {
  light: {
    card: {
      shadowColor: 'transparent',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
    float: {
      shadowColor: 'transparent',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
  },
  dark: {
    card: {
      shadowColor: 'transparent',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
    float: {
      shadowColor: 'transparent',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
  },
} as const;

export const rounded = {
  xs: 8,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  full: 9999,
} as const;

export const spacing = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

// Type is the platform system font (Roboto on Android), none bundled
// (DL-V2-26). `displayHero` is the heavy hero figure (DESIGN.md `metric`).
export const typography = {
  displayHero: {
    fontSize: 32,
    fontWeight: '800' as const,
    lineHeight: 36,
    letterSpacing: -0.32,
  },
  display: {
    fontSize: 28,
    fontWeight: '700' as const,
    lineHeight: 31,
    letterSpacing: -0.56,
  },
  title: {
    fontSize: 18,
    fontWeight: '600' as const,
    lineHeight: 23,
  },
  body: {
    fontSize: 15,
    fontWeight: '400' as const,
    lineHeight: 23,
  },
  label: {
    fontSize: 13,
    fontWeight: '500' as const,
    lineHeight: 18,
  },
  // Uppercase section labels borrowed from the Quiet Editorial exploration
  // (DL-UX-12) — spread this letter-spacing only where the label is also
  // rendered with `textTransform: 'uppercase'`.
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700' as const,
    lineHeight: 14,
    letterSpacing: 1.32, // 0.12em @ 11px
  },
  meta: {
    fontSize: 12,
    fontWeight: '400' as const,
    lineHeight: 16,
  },
} as const;
