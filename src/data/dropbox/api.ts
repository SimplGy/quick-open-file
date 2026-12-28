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

/** Dropbox error tags that mean "this access token is stale", as opposed to a scope/permission problem. */
const STALE_TOKEN_ERRORS = ['expired_access_token', 'invalid_access_token'];

/** Calls a Dropbox RPC endpoint (JSON in, JSON out) with the current bearer token. */
export async function rpc<TResult>(route: string, args?: unknown): Promise<TResult> {
  let response = await post(route, args, await getAccessToken());
  let body = await response.text();
  if (response.status === 401 && STALE_TOKEN_ERRORS.some((tag) => body.includes(tag))) {
    // The access token is stale — refresh once and retry. Other 401s (missing_scope, ...)
    // are not token expiry and must not trigger a refresh.
    response = await post(route, args, await getAccessToken(true));
    body = await response.text();
  }
  if (!response.ok) {
    throw new Error(`Dropbox API ${route} failed (${response.status}): ${body}`);
  }
  return JSON.parse(body) as TResult;
}

/** Proof of connection: the account this app is currently authorized for. */
export function getCurrentAccount(): Promise<Account> {
  return rpc<Account>('users/get_current_account');
}
