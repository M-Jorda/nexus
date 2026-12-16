import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { EmptyState, MemoireOffline } from '../src/components/memoire/MemoireBits';
import { Icon } from '../src/components/ui/Icon';
import { useVent } from '../src/hooks/useVoies';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';

// Epic 24 — La Voie, le Vent: the schools Mel learnt from (a book, a video,
// an article, someone) and the latest lessons.
export default function VentScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { data: vent, isLoading, isError } = useVent();

  if (isLoading) return null;
  if (!vent) return isError ? <MemoireOffline /> : null;

  const section = (label: string) => (
    <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{label}</Text>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
      <Stack.Screen options={{ title: L().cap.vent.title }} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.lead, { color: theme.colors.inkSecondary }]}>{L().cap.vent.lead}</Text>
        {vent.schools.length === 0 ? (
          <EmptyState text={L().cap.vent.empty} />
        ) : (
          <>
            {section(L().cap.vent.schools)}
            <View style={styles.schools}>
              {vent.schools.map((school) => (
                <Pressable
                  key={school.name.toLowerCase()}
                  accessibilityRole={school.personId ? 'button' : 'text'}
                  disabled={!school.personId}
                  onPress={() => school.personId && router.push(`/people/${school.personId}`)}
                  style={[styles.school, { borderColor: theme.colors.borderHairline }]}
                >
                  <Text style={[styles.schoolName, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                    {school.name}
                  </Text>
                  <Text style={[styles.schoolCount, { color: theme.colors.accentText }]}>{school.count}</Text>
                </Pressable>
              ))}
            </View>
            {section(L().cap.vent.recent)}
            {vent.recent.map((card) => (
              <Pressable
                key={card.id}
                accessibilityRole="button"
                style={[styles.row, { borderBottomColor: theme.colors.borderHairline }]}
                onPress={() => router.push(`/cards/${card.id}`)}
              >
                <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{card.title}</Text>
                <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{card.source}</Text>
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().cap.vent.dictateLabel}
        style={[styles.dictate, { backgroundColor: theme.colors.accent }]}
        onPress={() => router.push('/dictate?mode=vent')}
      >
        <Icon name="mic" size={20} color={theme.colors.accentForeground} />
        <Text style={[styles.dictateText, { color: theme.colors.accentForeground }]}>{L().cap.vent.learned}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 8, paddingBottom: 96 },
  lead: { fontSize: 15 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 16 },
  schools: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  school: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    minHeight: 40,
    maxWidth: '100%',
  },
  schoolName: { fontSize: 14, flexShrink: 1 },
  schoolCount: { fontSize: 14, fontWeight: '700' },
  row: { paddingVertical: 12, borderBottomWidth: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '600' },
  meta: { fontSize: 13 },
  dictate: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    minHeight: 52,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dictateText: { fontSize: 16, fontWeight: '700' },
});
