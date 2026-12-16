import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatDate, dayKeyDate } from '../../i18n/format';
import {
  APP_BUILD,
  endedSeen,
  markEndedSeen,
  dismissBuild,
  dismissedBuild,
  downloadUrl,
  fetchLatest,
  isNewer,
  updateNotes,
} from '../../lib/app-update';

const HALF_HOUR = 30 * 60 * 1000;

// Mel, 2026-11-04 (NEXUS Alpha) — « Mise à jour disponible », at the top of
// Accueil while a newer APK is published (lib/app-update.ts): Télécharger
// opens it (Android downloads and offers to install), Plus tard hides this
// build until the next one. Asked at start, then at most every 30 minutes;
// offline: nothing. The background task notifies it too (lib/app-update.ts).
export function UpdateCard() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const latest = useQuery({
    queryKey: ['app', 'latest'],
    queryFn: fetchLatest,
    enabled: APP_BUILD !== null,
    staleTime: HALF_HOUR,
    retry: false,
  });
  const dismissed = useQuery({ queryKey: ['app', 'dismissed'], queryFn: dismissedBuild, staleTime: Infinity });
  const seen = useQuery({ queryKey: ['app', 'endedSeen'], queryFn: endedSeen, staleTime: Infinity });
  const betaEndedOn = latest.data?.betaEndedOn ?? null;
  if (betaEndedOn) {
    return seen.isSuccess && seen.data !== betaEndedOn ? (
      <BetaEndedCard
        endsOn={betaEndedOn}
        onClose={() =>
          void markEndedSeen(betaEndedOn).then(() => queryClient.setQueryData(['app', 'endedSeen'], betaEndedOn))
        }
      />
    ) : null;
  }
  const update = latest.data?.latest ?? null;
  if (!dismissed.isSuccess || !isNewer(update, dismissed.data)) return null;

  const texts = L().accueil.update;
  const notes = updateNotes(update);
  const url = downloadUrl(update);

  return (
    <View
      accessibilityRole="summary"
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surfaceRaised,
          borderColor: theme.colors.accent,
          borderRadius: theme.rounded.lg,
        },
      ]}
    >
      <View style={styles.head}>
        <Icon name="star" size={20} color={theme.colors.accentText} />
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{texts.title}</Text>
      </View>
      <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>
        {update.version ? texts.version(update.version) : texts.body}
      </Text>
      {notes ? <Text style={[styles.notes, { color: theme.colors.inkPrimary }]}>{notes}</Text> : null}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.later, pressed && styles.pressed]}
          onPress={() => {
            void dismissBuild(update.build).then(() => queryClient.setQueryData(['app', 'dismissed'], update.build));
          }}
        >
          <Text style={[styles.laterText, { color: theme.colors.inkSecondary }]}>{texts.later}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={!url}
          style={({ pressed }) => [
            styles.download,
            { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
            (pressed || !url) && styles.pressed,
          ]}
          onPress={() => {
            if (url) void Linking.openURL(url).catch(() => Alert.alert(L().common.error, texts.failed));
          }}
        >
          <Text style={[styles.downloadText, { color: theme.colors.accentForeground }]}>{texts.download}</Text>
        </Pressable>
      </View>
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{texts.hint}</Text>
    </View>
  );
}

// Mel, 2026-11-04 — « le user peut continuer à utiliser l'app, mais ne reçoit
// plus les dernières MAJ »: said once (per end date), never blocking.
function BetaEndedCard({ endsOn, onClose }: { endsOn: string; onClose: () => void }) {
  const theme = useTheme();
  const texts = L().accueil.update;
  return (
    <View
      accessibilityRole="summary"
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surfaceRaised,
          borderColor: theme.colors.borderHairline,
          borderRadius: theme.rounded.lg,
        },
      ]}
    >
      <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{texts.endedTitle}</Text>
      <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>
        {texts.endedBody(formatDate(dayKeyDate(endsOn), { day: 'numeric', month: 'long' }))}
      </Text>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.later, pressed && styles.pressed]}
          onPress={onClose}
        >
          <Text style={[styles.laterText, { color: theme.colors.accentText }]}>{texts.understood}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 16, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 20 },
  notes: { fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 4 },
  later: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  laterText: { fontSize: 14, fontWeight: '600' },
  download: { minHeight: 44, paddingHorizontal: 18, justifyContent: 'center' },
  downloadText: { fontSize: 15, fontWeight: '700' },
  hint: { fontSize: 12, lineHeight: 17 },
  pressed: { opacity: 0.6 },
});
