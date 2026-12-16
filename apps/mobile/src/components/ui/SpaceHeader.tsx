import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from './Icon';
import { SyncDot } from './SyncDot';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// DESIGN.md v2 → Screen header: the space title (22/700) with the sync dot
// right-aligned; Accueil adds a date line above its title. Space tabs have no
// navigator header, so this also pads for the status bar.
// Mel, 2026-10-10: the Menu left the tab bar — a round button here, on every
// tab but the Menu itself; Esprit's titles in a serif (its own world).
export function SpaceHeader({
  title,
  dateLine,
  right,
  menu = true,
}: {
  title: string;
  dateLine?: string;
  right?: ReactNode;
  menu?: boolean;
}) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12, backgroundColor: theme.colors.surfaceBase }]}>
      {dateLine ? <Text style={[styles.date, { color: theme.colors.inkSecondary }]}>{dateLine}</Text> : null}
      <View style={styles.row}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: theme.colors.inkPrimary }, theme.space === 'esprit' && styles.serif]}
        >
          {title}
        </Text>
        <View style={styles.right}>
          {right}
          <SyncDot />
          {menu ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().socle.tabs.menu}
              style={[
                styles.menu,
                { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
              ]}
              onPress={() => router.navigate('/menu')}
            >
              <Icon name="menu" color={theme.colors.inkPrimary} size={20} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  date: {
    fontSize: 12,
    marginBottom: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  serif: { fontFamily: 'serif', fontWeight: '700', fontSize: 24 },
  menu: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
});
