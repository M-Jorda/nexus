import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMe } from '../../hooks/useUser';
import { shortProfile } from '../../lib/training-profile';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { L } from '../../i18n';

// Mel, 2026-10-06 — « où se trouve le profil sportif ? »: one tap away from
// the Sport tab and the profile, not only from the coach's proposal.
export function TrainingProfileLink({ style }: { style?: object }) {
  const theme = useTheme();
  const router = useRouter();
  const { data: me } = useMe();
  const summary = shortProfile(me?.personalInfo?.trainingProfile);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={L().sport.profile.linkLabel(summary)}
      style={[
        styles.row,
        { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
        style,
      ]}
      onPress={() => router.push('/training-profile')}
    >
      <View style={styles.texts}>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().sport.profile.title}</Text>
        <Text
          style={[styles.summary, { color: summary ? theme.colors.inkSecondary : theme.colors.accentText }]}
          numberOfLines={1}
        >
          {summary ?? L().sport.profile.toFill}
        </Text>
      </View>
      <Icon name="chevronRight" size={18} color={theme.colors.accentText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '600' },
  summary: { fontSize: 13 },
});
