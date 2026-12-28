import { getCurrentAccount, type Account } from './api';
import { appKey, completeLogin, isConnected } from './auth';

export type ConnectionState =
  | { status: 'no-app-key' }
  | { status: 'signed-out' }
  | { status: 'connected'; account: Account }
  | { status: 'error'; message: string };

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Headless resolution of what the app should show right now:
 * finishes a pending OAuth callback, then reports connected / signed-out / error
 * as plain data. The UI layer only maps this onto elements.
 */
export async function resolveConnection(): Promise<ConnectionState> {
  try {
    await completeLogin();
  } catch (error) {
    return { status: 'error', message: errorMessage(error) };
  }

  if (!isConnected()) {
    return appKey() ? { status: 'signed-out' } : { status: 'no-app-key' };
  }

  try {
    return { status: 'connected', account: await getCurrentAccount() };
  } catch (error) {
    return { status: 'error', message: errorMessage(error) };
  }
}
