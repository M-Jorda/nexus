import { useState, type ReactNode } from 'react';
import { LayoutAnimation, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { useRouter } from 'expo-router';
import { useUiStore } from '../../src/store/ui.store';
import { useAppearanceStore } from '../../src/store/appearance.store';
import { useSpaceStore } from '../../src/store/space.store';
import { checkPc } from '../../src/offline/network-monitor';
import { useTheme } from '../../src/theme/useTheme';
import { Icon, type IconName } from '../../src/components/ui/Icon';
import { HealthConnectSection } from '../../src/components/settings/HealthConnectSection';
import { AppearanceSection } from '../../src/components/settings/AppearanceSection';
import { weightUnit } from '../../src/lib/units';
import { LanguageSection, WeightUnitSection } from '../../src/components/settings/LanguageSection';
import { L, locale } from '../../src/i18n';
import { StartSpaceSection } from '../../src/components/settings/StartSpaceSection';
import { RemindersSection } from '../../src/components/settings/RemindersSection';
import { DictationSection } from '../../src/components/settings/DictationSection';
import { AiSection } from '../../src/components/settings/AiSection';
import { BackupSection } from '../../src/components/settings/BackupSection';
import { WidgetTimingsSection } from '../../src/components/settings/WidgetTimingsSection';
import { EDITION, isOn } from '../../src/features';
import { AccountSection } from '../../src/components/settings/AccountSection';
import { useAuthStore } from '../../src/store/auth.store';
import { queryClient } from '../../src/lib/query-client';
import type { UserProfile } from '@nexus/types';
import { twoWorlds as hasTwoWorlds } from '../../src/lib/space-prefs';
import { REMINDER_FEATURES } from '../../src/components/settings/RemindersSection';

// Mel, 2026-10-10 — « des réglages plus épurés, rangés par catégories, qu'on
// puisse ouvrir, mais propre »: one row per category (an icon, its name, a
// short summary); a tap opens it in place, one at a time.
export default function SettingsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const appearance = useAppearanceStore((state) => state.pref);
  const startSpace = useSpaceStore((state) => state.startSpace);
  const currentUrl = useUiStore((state) => state.pcBaseUrl);
  const [open, setOpen] = useState<string | null>(null);

  function category(id: string, icon: IconName, title: string, summary: string, body: ReactNode) {
    const expanded = open === id;
    return (
      <View
        key={id}
        style={[
          styles.category,
          {
            backgroundColor: theme.colors.surfaceRaised,
            borderColor: expanded ? theme.colors.accent : theme.colors.borderHairline,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`${title}. ${summary}`}
          style={({ pressed }) => [styles.head, pressed && styles.pressed]}
          onPress={() => {
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            setOpen(expanded ? null : id);
          }}
        >
          <View style={[styles.iconWrap, { backgroundColor: theme.colors.surfaceOverlay }]}>
            <Icon name={icon} size={20} color={theme.colors.accentText} />
          </View>
          <View style={styles.headText}>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{title}</Text>
            <Text style={[styles.summary, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
              {summary}
            </Text>
          </View>
          <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={20} color={theme.colors.inkSecondary} />
        </Pressable>
        {expanded ? <View style={[styles.body, { borderTopColor: theme.colors.borderHairline }]}>{body}</View> : null}
      </View>
    );
  }

  const label = (text: string) => <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{text}</Text>;

  const texts = L().socle.settings;
  // Mel, 2026-11-04 — each section shows when its feature is on (NEXUS Alpha).
  const twoWorlds = hasTwoWorlds();
  const hasReminders = REMINDER_FEATURES.some(([, feature]) => isOn(feature));
  const dictation = isOn('dictee');
  // Mel, 2026-11-04 — « peut-on se déconnecter ? » (Réglages opens logged out too).
  const signedIn = useAuthStore((state) => state.signedIn);
  const authEmail = useAuthStore((state) => state.user?.email ?? null);
  const email = signedIn ? (queryClient.getQueryData<UserProfile>(['user', 'me'])?.email ?? authEmail) : null;
  return (
    <KeyboardAwareScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {category(
        'display',
        'moon',
        texts.display,
        texts.displaySummary(
          texts.theme[appearance],
          twoWorlds ? texts.space[startSpace] : null,
          L().common.language.names[locale()],
          weightUnit(),
        ),
        <>
          {label(texts.themeLabel)}
          <AppearanceSection />
          {twoWorlds ? label(texts.openOn) : null}
          {twoWorlds ? <StartSpaceSection /> : null}
          {label(L().common.language.title.toUpperCase())}
          <LanguageSection />
          {label(L().common.weightUnit.title.toUpperCase())}
          <WeightUnitSection />
        </>,
      )}
      {/* Mel, 2026-11-07 — the web demo: the display only (no server, account, watch, AI…). */}
      {EDITION !== 'demo' ? (
        <>
          {hasReminders
            ? category('reminders', 'timer', texts.reminders, texts.remindersSummary, <RemindersSection />)
            : null}
          {category(
            'ai',
            'brainCircuit',
            dictation ? texts.ai : texts.aiOnly,
            dictation ? texts.aiSummary : texts.aiOnlySummary,
            <>
              <AiSection />
              {dictation ? label(texts.dictation) : null}
              {dictation ? <DictationSection /> : null}
            </>,
          )}
          {isOn('energie')
            ? category('health', 'watch', texts.health, texts.healthSummary, <HealthConnectSection />)
            : null}
          {category('backup', 'memory', texts.backup, texts.backupSummary, <BackupSection />)}
          {category(
            'server',
            'graph',
            texts.server,
            currentUrl ? texts.serverActive(currentUrl) : texts.serverNone,
            <ServerSection />,
          )}
          {signedIn
            ? category(
                'account',
                'profile',
                texts.account.title,
                texts.account.summary(email),
                <AccountSection email={email} />,
              )
            : null}
          {category('diagnostic', 'bug', texts.diagnostic, texts.diagnosticSummary, <WidgetTimingsSection />)}
          {/* Mel, 2026-11-04 (NEXUS Alpha) — « Bug et retour ». */}
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            onPress={() => router.push('/feedback')}
          >
            <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{texts.feedback}</Text>
            <Icon name="chevronRight" size={18} color={theme.colors.accentText} />
          </Pressable>
        </>
      ) : null}
      {/* Mel, 2026-11-05 — the tickets, read in Mel's NEXUS (the owner's account). */}
      {EDITION === 'full' && signedIn ? (
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          onPress={() => router.push('/feedback-received')}
        >
          <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{L().socle.feedback.received.link}</Text>
          <Icon name="chevronRight" size={18} color={theme.colors.accentText} />
        </Pressable>
      ) : null}
      {/* Mel, 2026-10-10: the former layout, to compare — a picture only (Mel's NEXUS only). */}
      {EDITION === 'full' ? (
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          onPress={() => router.push('/settings/old-look')}
        >
          <Text style={[styles.linkText, { color: theme.colors.inkSecondary }]}>{texts.oldLook}</Text>
          <Icon name="chevronRight" size={18} color={theme.colors.inkSecondary} />
        </Pressable>
      ) : null}
      <Text style={[styles.notMedical, { color: theme.colors.inkSecondary }]}>{texts.notMedical}</Text>
    </KeyboardAwareScrollView>
  );
}

// The PC's addresses, the first that answers wins.
function ServerSection() {
  const router = useRouter();
  const theme = useTheme();
  const currentUrl = useUiStore((state) => state.pcBaseUrl);
  const knownUrls = useUiStore((state) => state.pcBaseUrls);
  const setPcBaseUrls = useUiStore((state) => state.setPcBaseUrls);
  const [urls, setUrls] = useState(knownUrls.join('\n'));

  async function onSave(): Promise<void> {
    await setPcBaseUrls(urls.split('\n'));
    void checkPc();
    router.back();
  }

  return (
    <View style={styles.server}>
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
        {L().socle.settings.serverHint}
        {currentUrl ? L().socle.settings.serverCurrent(currentUrl) : ''}
      </Text>
      <TextField
        style={[
          styles.input,
          { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md, color: theme.colors.inkPrimary },
        ]}
        placeholderTextColor={theme.colors.inkDisabled}
        value={urls}
        onChangeText={setUrls}
        multiline
        placeholder={'http://192.168.1.42:3001\nhttp://100.64.0.1:3001'}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      <TouchableOpacity
        style={[styles.button, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
        onPress={onSave}
      >
        <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  notMedical: { fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 16, paddingHorizontal: 12 },
  container: { padding: 16, paddingTop: 20, gap: 10 },
  category: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 14 },
  pressed: { opacity: 0.7 },
  iconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  headText: { flex: 1 },
  title: { fontSize: 16, fontWeight: '600' },
  summary: { fontSize: 13, marginTop: 1 },
  body: { borderTopWidth: 1, padding: 14, gap: 10 },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, marginTop: 4 },
  link: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 8,
  },
  linkText: { fontSize: 14 },
  server: { gap: 10 },
  hint: { fontSize: 13 },
  input: { borderWidth: 1, padding: 12, minHeight: 72 },
  button: { minHeight: 48, justifyContent: 'center', padding: 12, alignItems: 'center' },
  buttonText: { fontWeight: '500' },
});
