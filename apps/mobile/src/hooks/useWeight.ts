import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LogWeightRequest, UpdateWeightLogRequest, WeightLog } from '@nexus/types';
import * as energyRepo from '../offline/energy-repo';
import { todayDateKey } from '../lib/format';
import * as weightRepo from '../offline/weight-repo';
import * as photoRepo from '../offline/photo-repo';
import * as energyRatingRepo from '../offline/energy-rating-repo';
import { forecastEnergy } from '../lib/energy-forecast';
import * as energyApi from '../api/energy.api';
import { useUiStore } from '../store/ui.store';
import { useRefreshLocalOnSync } from './useRefreshLocalOnSync';
import { useMe } from './useUser';
import { dailyWeighIns } from '../lib/weight-weeks';
import { currentGoal, effectiveGoals, goalPlans } from '../lib/weight-goals';

// Story 26.6: weigh-ins live on the phone (offline/weight-repo.ts).
export function useWeightLogs() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['weight', 'logs'], queryFn: () => weightRepo.listWeightLogs() });
}

// ['weight'] also refreshes the energy estimate (Story 13.3).
export function useLogWeight() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<LogWeightRequest, 'idempotencyKey'>): Promise<WeightLog> => weightRepo.logWeight(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['weight'] }),
  });
}

export function useUpdateWeightLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: UpdateWeightLogRequest & { id: string }): Promise<WeightLog> =>
      weightRepo.updateWeightLog(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['weight'] }),
  });
}

export function useDeleteWeightLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string): Promise<void> => weightRepo.deleteWeightLog(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['weight'] }),
  });
}

// Story 13.3 — computed on the phone since Story 27.1 (below).
// Story 27.1: computed on the phone from its own tables, with the API's
// function (offline/energy-repo.ts).
export function useEnergyEstimate({ enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: ['weight', 'estimate'],
    queryFn: () => energyRepo.localEnergyEstimate(todayDateKey()),
    enabled,
  });
}

// Mel, 2026-09-26 — the watch days of one week (Accueil steps graph), from
// the phone's reading of Health Connect.
export function useActivityWeek(monday: string, sunday: string, { enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: ['activity', 'week', monday],
    queryFn: () => energyRepo.activityBetween(monday, sunday),
    enabled,
  });
}

// Mel, 2026-09-30 — the watch's days in [from, to] (the Montre tile's night).
export function useActivityDays(from: string, to: string) {
  return useQuery({
    queryKey: ['activity', 'days', from, to],
    queryFn: () => energyRepo.activityBetween(from, to),
  });
}

// Mel, 2026-10-04 — the dated weight milestones against today's weight (the
// estimate's, steadier than a raw weigh-in; else the last weigh-in).
export function useGoalPlans() {
  const { data: logs } = useWeightLogs();
  const { data: me } = useMe();
  const { data: estimate } = useEnergyEstimate({ enabled: true });
  const daily = dailyWeighIns(logs ?? []);
  const today = todayDateKey();
  const estimated = estimate?.days.find((day) => day.date === today)?.estimatedWeightKg ?? null;
  const currentKg = estimated ?? daily[daily.length - 1]?.weightKg ?? null;
  const goals = effectiveGoals(me?.personalInfo);
  const plans = goalPlans(goals, currentKg, daily[0]?.weightKg ?? null, today);
  return { goals, plans, current: currentGoal(plans), currentKg };
}

// Mel, 2026-10-04 — progress photos (offline/photo-repo.ts).
export function useWeightPhotos() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['weight', 'photos'], queryFn: () => photoRepo.listWeightPhotos() });
}

export function useAddWeightPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { date: string; weightLogId: string | null; sourceUri: string }) =>
      photoRepo.addWeightPhoto(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['weight', 'photos'] }),
  });
}

export function useDeleteWeightPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => photoRepo.deleteWeightPhoto(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['weight', 'photos'] }),
  });
}

// Mel, 2026-10-04 — the Sunday reviews (newest first), kept for offline.
export function useWeightReviews() {
  const hasPc = useUiStore((state) => state.pcBaseUrl) !== null;
  return useQuery({ queryKey: ['weight-review'], queryFn: () => energyApi.listWeightReviews(), enabled: hasPc });
}

export function useDecideWeightReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'applied' | 'dismissed' }) =>
      energyApi.decideWeightReview(id, decision),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['weight-review'] }),
  });
}

// Mel, 2026-10-04 — the felt energy: the evening ratings and the morning
// forecast (lib/energy-forecast.ts), all on the phone.
export function useEnergyRatings() {
  useRefreshLocalOnSync();
  return useQuery({ queryKey: ['energy-ratings'], queryFn: () => energyRatingRepo.listEnergyRatings() });
}

export function useRateEnergy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: energyRatingRepo.EnergyRatingRow) => energyRatingRepo.rateEnergy(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['energy-ratings'] }),
  });
}

export function useEnergyForecast(date: string) {
  const { data: estimate } = useEnergyEstimate({ enabled: true });
  const { data: ratings } = useEnergyRatings();
  const forecast = estimate ? forecastEnergy(date, estimate.days, ratings ?? []) : null;
  return { forecast, rating: (ratings ?? []).find((row) => row.date === date) ?? null };
}
