import { getAccessToken } from './auth';

const API_BASE_URL = 'https://api.dropboxapi.com/2';

export interface Account {
  account_id: string;
  email: string;
  name: {
    display_name: string;
  };
}

function post(route: string, args: unknown, token: string): Promise<Response> {
  return fetch(`${API_BASE_URL}/${route}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: args === undefined ? 'null' : JSON.stringify(args),
  });
}

/** Calls a Dropbox RPC endpoint (JSON in, JSON out) with the current bearer token. */
export async function rpc<TResult>(route: string, args?: unknown): Promise<TResult> {
  let response = await post(route, args, await getAccessToken());
  if (response.status === 401) {
    // Access token was rejected (expired or revoked early) — refresh once and retry.
    response = await post(route, args, await getAccessToken(true));
  }
  if (!response.ok) {
    throw new Error(`Dropbox API ${route} failed (${response.status}): ${await response.text()}`);
  }
  return (await response.json()) as TResult;
}

/** Proof of connection: the account this app is currently authorized for. */
export function getCurrentAccount(): Promise<Account> {
  return rpc<Account>('users/get_current_account');
}
