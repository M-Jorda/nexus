import { apiClient, unwrap } from './client';

interface AuthUser {
  id: string;
  email: string;
}

type LoginResult =
  | { accessToken: string; refreshToken: string; user: AuthUser }
  | { requiresTOTP: true; challengeToken: string };

interface ApiError {
  code: string;
  message: string;
  statusCode: number;
}

export async function login(email: string, password: string): Promise<LoginResult> {
  const res = await apiClient.post<{ data: LoginResult | null; error: ApiError | null }>(
    '/auth/login',
    { email, password },
    { _skipAuthRetry: true },
  );
  return unwrap(res.data);
}

// Mel, 2026-11-04 (NEXUS Alpha): an account from an invitation code, signed in at once.
export async function register(body: {
  inviteCode: string;
  email: string;
  password: string;
  firstName: string;
}): Promise<{ accessToken: string; refreshToken: string; user: AuthUser }> {
  const res = await apiClient.post<{
    data: { accessToken: string; refreshToken: string; user: AuthUser } | null;
    error: ApiError | null;
  }>('/auth/register', body, { _skipAuthRetry: true });
  return unwrap(res.data);
}

// Mel, 2026-11-04 — « peut-on se déconnecter de son compte ? »: the server
// forgets this account's refresh tokens.
export async function logout(): Promise<void> {
  await apiClient.post('/auth/logout', {}, { _skipAuthRetry: true, timeout: 8_000 });
}

export async function refresh(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
  const res = await apiClient.post<{
    data: { accessToken: string; refreshToken: string } | null;
    error: ApiError | null;
  }>('/auth/refresh', { refreshToken }, { _skipAuthRetry: true });
  return unwrap(res.data);
}
