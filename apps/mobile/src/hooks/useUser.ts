import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  withTargetsChange,
  withWeekPriorities,
  type NutritionTargets,
  type PersonalInfo,
  type UpdateNutritionTargetsRequest,
  type UpdatePersonalInfoRequest,
  type UserProfile,
} from '@nexus/types';
import * as userApi from '../api/user.api';
import { readProfile, saveProfile } from '../offline/profile-store';
import { useLocaleStore } from '../store/locale.store';
import { todayDateKey } from '../lib/format';

// Read from the PC and kept on the phone (Story 27.1: the energy estimate
// needs it away from the PC); since 2026-10-02 editable away from it too.
export function useMe() {
  return useQuery({
    queryKey: ['user', 'me'],
    queryFn: async () => {
      try {
        const me = await userApi.getMe();
        await saveProfile(me).catch(() => undefined);
        return me;
      } catch (err) {
        const saved = await readProfile();
        if (saved) return saved;
        throw err;
      }
    },
    staleTime: 30_000,
  });
}

const NO_INFO: PersonalInfo = {
  dateOfBirth: null,
  sex: null,
  heightCm: null,
  country: null,
  city: null,
  photoUrl: null,
  note: null,
  links: [],
  targetWeightKg: null,
  targetWeightDate: null,
};

// Mel, 2026-10-02 — an edit shows at once in the phone's copy of the profile;
// the write itself waits for the PC in a queue (lib/query-client.ts), so the
// screens close without waiting for it.
async function editLocalProfile(queryClient: QueryClient, edit: (me: UserProfile) => UserProfile): Promise<void> {
  const me = queryClient.getQueryData<UserProfile>(['user', 'me']) ?? (await readProfile());
  if (!me) return;
  const next = edit(me);
  queryClient.setQueryData(['user', 'me'], next);
  await saveProfile(next).catch(() => undefined);
}

export function useUpdatePersonalInfo() {
  const queryClient = useQueryClient();
  return useMutation<UserProfile, Error, UpdatePersonalInfoRequest>({
    mutationKey: ['user', 'personal-info'],
    onMutate: (input) =>
      editLocalProfile(queryClient, (me) => ({
        ...me,
        personalInfo: {
          ...NO_INFO,
          ...me.personalInfo,
          ...input,
          // Mel, 2026-10-17: as the PC, the week before kept (Sunday review).
          ...(input.weekPriorities !== undefined && withWeekPriorities(me.personalInfo, input.weekPriorities)),
        },
      })),
  });
}

// Mel, 2026-12-03 — a new goal holds from today on: the days before keep
// theirs (targetsHistory, @nexus/types nutrition-targets.ts). Today is the
// phone's, fixed now: the change may reach the PC later.
export function useUpdateNutritionTargets() {
  const queryClient = useQueryClient();
  const mutation = useMutation<UserProfile, Error, UpdateNutritionTargetsRequest>({
    mutationKey: ['user', 'nutrition-targets'],
    onMutate: ({ from, ...targets }) =>
      editLocalProfile(queryClient, (me) => ({
        ...me,
        nutritionTargets: targets,
        personalInfo: {
          ...NO_INFO,
          ...me.personalInfo,
          targetsHistory: withTargetsChange(
            me.personalInfo?.targetsHistory,
            me.nutritionTargets,
            targets,
            from ?? todayDateKey(),
          ),
        },
      })),
  });
  return {
    ...mutation,
    mutate: (targets: NutritionTargets, options?: Parameters<typeof mutation.mutate>[1]) =>
      mutation.mutate({ ...targets, from: todayDateKey() }, options),
  };
}

// Mel, 2026-11-25 — « le bilan de la semaine, du mois, il faut qu'ils arrivent
// dans la version de l'app »: the app's language told to the PC (once the
// profile is read, and when it changes), which writes in it.
export function useSendAppLocale(): void {
  const appLocale = useLocaleStore((state) => state.locale);
  const { data: me } = useMe();
  const { mutate } = useUpdatePersonalInfo();
  const known = me?.personalInfo?.appLocale ?? null;
  const ready = me !== undefined;
  useEffect(() => {
    if (ready && known !== appLocale) mutate({ appLocale });
  }, [ready, known, appLocale, mutate]);
}
