import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiError } from '@nexus/types';
import { isUnreachable, useAuthStore } from '../store/auth.store';
import { isKnownUnreachable, reportNetworkFailure } from '../offline/network-monitor';
import { useUiStore } from '../store/ui.store';
import * as secureStore from '../lib/secure-store';

declare module 'axios' {
  interface AxiosRequestConfig {
    // Opt out of the 401-retry interceptor below. Set on /auth/login (a wrong
    // password must surface as INVALID_CREDENTIALS, not trigger a silent
    // refresh-and-retry using a stale stored refresh token) and on
    // /auth/refresh itself (a failed refresh must not try to refresh again).
    _skipAuthRetry?: boolean;
  }
  interface InternalAxiosRequestConfig {
    _skipAuthRetry?: boolean;
    _isRetry?: boolean;
  }
}

// Without a timeout, a stalled connection (e.g. PC unreachable mid-request)
// leaves callers awaiting indefinitely with no way to distinguish "still
// working" from "never coming back".
export const apiClient = axios.create({ timeout: 15_000 });

// Every endpoint answers { data, error }: the data, or the error thrown.
export function unwrap<T>(res: { data: T | null; error: ApiError | null }): T {
  if (res.error || res.data === null) {
    throw res.error ?? new Error('Empty API response');
  }
  return res.data;
}

// The API's own error code (« INVALID_CREDENTIALS »…) from a refused request,
// else axios's (« ERR_NETWORK »…). Mel, 2026-11-04: the login read axios's
// code only, so a wrong password showed « Une erreur est survenue ».
export function apiErrorCode(err: unknown): string | undefined {
  const fromApi = (err as { response?: { data?: { error?: { code?: unknown } } } })?.response?.data?.error?.code;
  if (typeof fromApi === 'string') return fromApi;
  const own = (err as { code?: unknown })?.code;
  return typeof own === 'string' ? own : undefined;
}

apiClient.interceptors.request.use((config) => {
  // The PC is known to be out of reach: fail at once (the caller falls back
  // to the phone's data or queues the write) instead of waiting 15 s.
  if (isKnownUnreachable()) {
    throw new AxiosError('PC unreachable', AxiosError.ERR_NETWORK, config);
  }
  // Resolved per-request (not baked in at axios.create() time) so a PC base
  // URL change in Settings takes effect on the very next call without an
  // app restart.
  const pcBaseUrl = useUiStore.getState().pcBaseUrl;
  config.baseURL = pcBaseUrl ? `${pcBaseUrl}/api/v1` : undefined;

  // Signals the API to include the raw refreshToken in JSON response bodies
  // (mobile has no httpOnly cookie to rely on, unlike the web client — see
  // apps/api/src/lib/client-type.ts).
  config.headers['X-Client-Type'] = 'mobile';

  const { accessToken } = useAuthStore.getState();
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

// Single-flight refresh: concurrent 401s must share one refresh call. Without
// this, each would race its own /auth/refresh; the rotation fix makes exactly
// one of those win, and every loser would wrongly clear the session even
// though the token was in fact refreshed by the winner.
let refreshPromise: Promise<{ accessToken: string; refreshToken: string }> | null = null;

function refreshTokens(): Promise<{ accessToken: string; refreshToken: string }> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const storedRefreshToken = await secureStore.getRefreshToken();
      if (!storedRefreshToken) {
        throw new Error('No stored refresh token');
      }

      const refreshRes = await apiClient.post<{
        data: { accessToken: string; refreshToken: string } | null;
        error: unknown;
      }>('/auth/refresh', { refreshToken: storedRefreshToken }, { _skipAuthRetry: true });

      if (!refreshRes.data.data) {
        throw new Error('Refresh returned no data');
      }
      return refreshRes.data.data;
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig | undefined;

    if (!error.response) reportNetworkFailure();
    const isUnauthorized = error.response?.status === 401;
    const alreadyRetried = originalRequest?._isRetry;
    const skipAuthRetry = originalRequest?._skipAuthRetry;

    if (!isUnauthorized || alreadyRetried || skipAuthRetry || !originalRequest) {
      throw error;
    }

    try {
      const { accessToken, refreshToken } = await refreshTokens();
      // Only the token changes on refresh — `user` is left as-is rather than
      // requiring a non-null assertion here (refresh doesn't return a user
      // object, matching Story 1.2's /auth/refresh contract).
      useAuthStore.setState({ accessToken, signedIn: true });
      await secureStore.setRefreshToken(refreshToken);

      originalRequest._isRetry = true;
      originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      return apiClient(originalRequest);
    } catch (refreshError) {
      // The PC out of reach is not a refused session: keep it.
      if (isUnreachable(refreshError)) throw refreshError;
      useAuthStore.getState().clearSession();
      await secureStore.clearRefreshToken();
      // No explicit navigation here (no router import in this module, unlike
      // the web client) — Stack.Protected in app/_layout.tsx reacts to
      // auth.store clearing and redirects to (auth)/login automatically on
      // the next render, since the guard is derived from the store itself.
      throw refreshError;
    }
  },
);
