import type { ReactElement } from 'react';
import type { WidgetRepresentation } from 'react-native-android-widget';
import { darkColors, lightColors, type ThemeColors } from '../theme/tokens';
import { DEFAULT_APPEARANCE, getAppearance, type AppearancePref } from '../lib/appearance-prefs';

// Story 15.1: widgets render headless (possibly before the app's bootstrap
// applied Réglages → Apparence), so they resolve the stored preference
// themselves. "Comme le téléphone" hands Android both variants and lets the
// launcher pick by the phone's mode — no JS scheme read (RN's cached
// Appearance value can be stale right after a change).
async function storedAppearance(): Promise<AppearancePref> {
  try {
    return await getAppearance();
  } catch {
    // Unreadable local storage → dark default, never a failed render.
    return DEFAULT_APPEARANCE;
  }
}

// `pref` is passed when the caller already knows it (Réglages just changed
// it) so a failed or slow storage write can't make the widget lag behind.
export async function widgetVariants(
  render: (colors: ThemeColors) => ReactElement,
  pref?: AppearancePref,
): Promise<WidgetRepresentation> {
  const resolved = pref ?? (await storedAppearance());
  if (resolved === 'system') {
    return { light: render(lightColors), dark: render(darkColors) };
  }
  return render(resolved === 'dark' ? darkColors : lightColors);
}
