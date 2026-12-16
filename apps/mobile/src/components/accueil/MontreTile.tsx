import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useActivityDays, useEnergyEstimate } from '../../hooks/useWeight';
import { useUiStore } from '../../store/ui.store';
import { formatSleep, formatNumber } from '../../lib/display';
import { pastDays } from '../../lib/energy-days';
import { todayDateKey } from '../../lib/format';
import { addDaysKey } from '../../lib/week';
import { Icon } from '../ui/Icon';
import { Tile } from './Tile';
import { TileMessage } from './TileMessage';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Accueil → Montre (DL-V2-20): today's steps, last night's sleep and the
// watch's active kcal, from the energy estimate (Health Connect data pushed
// to the PC). Opens the watch data screen.
export function MontreTile() {
  const theme = useTheme();
  const router = useRouter();
  const today = todayDateKey();
  const hasPc = useUiStore((state) => state.pcBaseUrl) !== null;
  const estimate = useEnergyEstimate({ enabled: hasPc });
  // Mel, 2026-09-30 — the night's stages and blood oxygen (today's night, or
  // yesterday's until it is read).
  const { data: nights } = useActivityDays(addDaysKey(today, -1), today);
  const night =
    [...(nights ?? [])]
      .reverse()
      .find((row) => row.deepSleepMinutes != null || row.remSleepMinutes != null || row.spo2Avg != null) ?? null;
  const nightParts = night
    ? [
        night.deepSleepMinutes != null ? L().accueil.montre.deep(formatSleep(night.deepSleepMinutes)) : null,
        night.remSleepMinutes != null ? L().accueil.montre.rem(formatSleep(night.remSleepMinutes)) : null,
        night.spo2Avg != null ? `SpO2 ${Math.round(night.spo2Avg)} %` : null,
      ].filter((part): part is string => part !== null)
    : [];
  const right = <Icon name="watch" size={16} />;
  const open = () => router.push('/health/activity');

  if (!hasPc) {
    return (
      <Tile
        label={L().accueil.cards.montre}
        right={right}
        accessibilityLabel={L().accueil.montre.noPcLabel}
        onPress={() => router.push('/settings')}
      >
        <TileMessage text={L().accueil.montre.noPc} />
      </Tile>
    );
  }
  if (estimate.isError && !estimate.data) {
    return (
      <Tile
        label={L().accueil.cards.montre}
        right={right}
        accessibilityLabel={L().accueil.loadFailedLabel(L().accueil.cards.montre)}
        onPress={() => void estimate.refetch()}
      >
        <TileMessage text={L().accueil.montre.loadFailed} action={L().common.retry} />
      </Tile>
    );
  }

  const past = estimate.data ? pastDays(estimate.data.days, today) : [];
  const todayDay = past.find((day) => day.date === today) ?? null;
  const yesterday = past.filter((day) => day.date < today).pop() ?? null;
  const steps = todayDay?.steps ?? null;
  // Sleep is attributed to the day it ends; fall back to the previous day
  // when today's night has not been synced yet.
  const sleep = todayDay?.sleepMinutes ?? yesterday?.sleepMinutes ?? null;
  // What NEXUS counts for the steps, not the watch's own (inflated) figure.
  const activeKcal = todayDay && todayDay.activitySource === 'steps' ? todayDay.activityKcal : null;

  if (estimate.data && steps === null && sleep === null && activeKcal === null) {
    return (
      <Tile
        label={L().accueil.cards.montre}
        right={right}
        accessibilityLabel={L().accueil.montre.nothingLabel}
        onPress={open}
      >
        <TileMessage text={L().accueil.montre.nothing} />
      </Tile>
    );
  }

  const loading = !estimate.data;
  const spokenParts = [
    sleep !== null ? L().accueil.montre.sleepSpoken(formatSleep(sleep)) : null,
    activeKcal !== null ? L().accueil.montre.activeSpoken(formatNumber(activeKcal)) : null,
    ...nightParts,
  ].filter(Boolean);

  return (
    <Tile
      label={L().accueil.cards.montre}
      right={right}
      accessibilityLabel={L().accueil.montre.spoken(spokenParts.join(', '))}
      onPress={open}
    >
      <View style={styles.row}>
        <Figure value={loading ? '…' : sleep !== null ? formatSleep(sleep) : '—'} unit={L().accueil.montre.sleep} />
        <Figure
          value={loading ? '…' : activeKcal !== null ? `+${formatNumber(activeKcal)}` : '—'}
          unit={L().accueil.montre.active}
        />
      </View>
      {nightParts.length > 0 ? (
        <Text style={[styles.night, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
          {nightParts.join(' · ')}
        </Text>
      ) : null}
    </Tile>
  );
}

function Figure({ value, unit }: { value: string; unit: string }) {
  const theme = useTheme();
  return (
    <View style={styles.figure}>
      <Text style={[styles.value, { color: theme.colors.inkPrimary }]}>{value}</Text>
      <Text style={[styles.unit, { color: theme.colors.inkSecondary }]}>{unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  figure: {
    flex: 1,
  },
  value: {
    fontSize: 16,
    fontWeight: '700',
  },
  unit: {
    fontSize: 11,
  },
  night: {
    fontSize: 11,
    marginTop: 4,
  },
});
