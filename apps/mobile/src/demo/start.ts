import { EDITION } from '../features';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';
import { seedDemo } from './seed';

// Mel, 2026-11-07 — the web demo: no account, no server; a lived-in sample
// account written in memory (seed.ts). False in every other edition.
export async function startDemo(): Promise<boolean> {
  if (EDITION !== 'demo') return false;
  await seedDemo().catch((err) => console.error('Demo seed failed', err));
  // A server « set up but away » (never reached: network-monitor.ts): the
  // app behaves as on a phone far from its PC.
  useUiStore.setState({ pcBaseUrl: 'https://demo.invalid' });
  useAuthStore.setState({ signedIn: true, user: { id: 'demo', email: 'demo@nexus.app' } });
  return true;
}
