import { FlexWidget, TextWidget } from 'react-native-android-widget';
// Widgets are plain functions rendered outside the app's component tree by
// react-native-android-widget — they cannot call useTheme(). Their colors
// come from widget-colors.ts (the stored Apparence preference), passed in.
import { rounded, type ThemeColors } from '../../theme/tokens';
import { L } from '../../i18n';

// Story 10.7 AC1: Android RemoteViews (what this library compiles to) has no
// text-input primitive at all — this widget can only ever be a static,
// tappable button. The whole surface opens a deep link via the library's
// special-cased `OPEN_URI` click action (handled natively, before any JS task
// runs). Since Story 17.6 (FR-4 amended) it is one-press dictation:
// nexus://dictate starts recording at once — see app/dictate.tsx.
// (app/widget-capture.tsx, the former text entry, stays for old links.)
export function CaptureWidget({ colors }: { colors: ThemeColors }) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: 'nexus://dictate' }}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.accent,
        borderRadius: rounded.lg,
      }}
    >
      <TextWidget
        text={L().dictee.widget.dictate}
        style={{ fontSize: 15, fontWeight: 'bold', color: colors.accentForeground }}
      />
    </FlexWidget>
  );
}
