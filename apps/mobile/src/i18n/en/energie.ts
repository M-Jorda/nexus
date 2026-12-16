import type { Strings } from '../fr';
import { unit } from '../unit';

export const energie: Strings['energie'] = {
  activity: {
    steps: (n: string): string => `${n} steps`,
    totalKcal: (n: string): string => `${n} kcal total`,
    activeKcal: (n: string): string => `${n} active kcal`,
    restingHr: (n: number): string => `resting HR ${n}`,
    sleep: (duration: string): string => `sleep ${duration}`,
    unreadable: "Health Connect can't be read (permissions?).",
    empty: "Health Connect holds no data: turn on sharing in your watch's app (Mi Fitness, Samsung Health…).",
    pushed: 'Saved on the phone and sent to NEXUS.',
    local: 'Saved on the phone; your PC will get it as soon as it can be reached.',
    failed: "Saved on the phone; couldn't send it (PC unreachable?).",
    notConnected: 'Read on the phone. Connect Health Connect in Settings to send it to NEXUS.',
    connected: (last: string | null): string => `Connected${last ? ` · last sent ${last}` : ' · nothing sent yet'}`,
    available: 'Available, not connected yet (Settings → Connected health).',
    notInstalled: 'Health Connect is not installed.',
    updateRequired: 'Health Connect needs an update.',
    unavailable: 'Unavailable in this version of the app.',
    title: 'Health data',
    reading: 'Reading…',
    readNow: 'Read Health Connect now',
    openWatch: "Open the watch's app (sync)",
    watchOpened: (app: string): string =>
      `${app} opened: wait for the watch to sync, come back and tap "Read Health Connect now".`,
    noWatch: 'No watch app found (Mi Fitness, Samsung Health, Garmin Connect, Fitbit, Zepp).',
    onPhone: 'On the phone (14 days)',
    noActivity: 'No activity.',
    weighIn: (kg: string): string => `weigh-in ${kg} ${unit()}`,
    readLog: 'Recorded reads (home)',
    readLogHint:
      "Today's steps read from Health Connect, and those kept on the phone before and after; below, each app's steps.",
    forced: ' · requested',
    auto: ' · auto',
    error: (error: string): string => ` · failed: ${error}`,
    readKept: (read: string, before: string, after: string, rows: number): string =>
      ` · read ${read} · kept ${before} → ${after}${rows > 1 ? ` · ${rows} rows for this day!` : ''}`,
    aggregate: (n: string): string => ` · Health Connect total ${n}, duplicates removed`,
    cappedFrom: (n: string): string => ` · ${n} read, too many for the day's distance: brought back to your stride`,
    beforeDuplicates: (n: string): string => ` (${n} before duplicates)`,
    received: 'Received by NEXUS (30 days)',
    signIn: 'Sign in to the PC to see what was received.',
    loadFailed: "Couldn't load (pull to retry).",
    nothing: 'Nothing received yet.',
  },
  card: {
    missing: { heightCm: 'your height', dateOfBirth: 'your date of birth', sex: 'your sex', weighIn: 'a weigh-in' },
    title: 'Estimated weight',
    firstWeighIn: 'Add a weigh-in below to start the estimate.',
    completeProfile: (fields: string): string => `Complete your profile: ${fields} missing. Tap to open it.`,
    withSteps: 'with your steps',
    withWorkouts: 'with your workouts',
    weighed: 'WEIGHED THIS MORNING',
    estimated: 'ESTIMATED WEIGHT THIS MORNING',
    pace: (kg: string): string => `Your 4-week pace: ${kg} ${unit()} a week`,
    tomorrow: (kg: string, margin: string): string => `Tomorrow morning: ${kg} ${unit()} ${margin}`,
    ifGoal: (kcal: string): string => `, if you end at your ${kcal} goal`,
    spent: 'Burned',
    eaten: 'Eaten',
    ongoing: 'so far',
    balance: 'Balance',
    tonight: 'tonight',
    deficit: 'deficit',
    surplus: 'surplus',
    watch: (kcal: string): string => `The watch reports +${kcal} of activity.`,
    learned: (kcal: string): string => `Real expenditure: ${kcal}/day, recalibrated on your weigh-ins.`,
    formula: (reason: string): string => `Expenditure from a formula. ${reason}`,
    projection: (percent: number, less: boolean): string =>
      `Estimated curve recalibrated on your weigh-ins: you burn about ${percent}% ${less ? 'less' : 'more'} than calculated.`,
    noSex: 'Sex not set in the profile: an average formula is used.',
    water: (): string =>
      unit() === 'lb'
        ? 'Water moves your weight by 2 to 4 lb from one day to the next.'
        : 'Water moves your weight by 1 to 2 kg from one day to the next.',
  },
  forecast: {
    shortNight: (hours: string): string => `Short night: ${hours}`,
    goodNight: (hours: string): string => `Good night: ${hours}`,
    restingHr: (bpm: number): string => `Resting pulse +${bpm} above your usual`,
    deficitStreak: (n: number): string => `Day ${n} of deficit in a row`,
    yesterdayDeficit: (kcal: number): string => `Yesterday's deficit: −${kcal} kcal`,
    yesterdayLoad: 'Big active day yesterday',
  },
  watch: {
    title: 'WATCH',
    signIn: "Connect your PC to see your watch's data.",
    nothing: 'Nothing received yet.',
    day: (day: string, steps: string, sleep: string, active: string): string =>
      `${day}: ${steps}, sleep ${sleep}, ${active} active`,
    details: 'Details and sync →',
  },
  diagnostic: {
    androidOnly: 'Android only.',
    module: (present: boolean): string => `Native module: ${present ? 'present' : 'missing (reinstall the APK)'}`,
  },
  links: {
    sessions: (on: string, off: string): string =>
      `Your energy on days with a session: ${on}/5, against ${off}/5 without.`,
    sleep: (on: string, off: string): string =>
      `Your energy after a night of 7 h or more: ${on}/5, against ${off}/5 after a shorter one.`,
  },
};
