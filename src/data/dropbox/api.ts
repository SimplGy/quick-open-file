import { getAccessToken } from './auth';
import type { Account } from '../types/dropbox';
import type { FullFile } from '../types/file';
import { cacheLoadedFile } from '../loaded-files';
import { fileMetadataFromHeader } from './file-metadata';

const API_BASE_URL = 'https://api.dropboxapi.com/2';
const CONTENT_BASE_URL = 'https://content.dropboxapi.com/2';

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

/** Download-style route: the arg travels as JSON in `Dropbox-API-Arg`, the response body is the raw content. */
function download(route: string, arg: unknown, token: string): Promise<Response> {
  return fetch(`${CONTENT_BASE_URL}/${route}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Dropbox-API-Arg': JSON.stringify(arg),
    },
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

/**
 * Read a file's contents as text — `files/download` on the content host.
 * The file is addressed by its Dropbox id (`path: "id:..."`), so a rename or
 * move on Dropbox's side doesn't matter.
 */
export async function downloadFile(fileId: string): Promise<FullFile> {
  const arg = { path: fileId };
  let response = await download('files/download', arg, await getAccessToken());
  let body = await response.text();
  if (response.status === 401 && STALE_TOKEN_ERRORS.some((tag) => body.includes(tag))) {
    response = await download('files/download', arg, await getAccessToken(true));
    body = await response.text();
  }
  if (!response.ok) {
    throw new Error(`Dropbox API files/download failed (${response.status}): ${body}`);
  }
  const meta = fileMetadataFromHeader(response.headers.get('Dropbox-API-Result'), Date.now());
  if (!meta) {
    throw new Error('Dropbox API files/download returned no usable file metadata');
  }
  const file: FullFile = { meta, text: body };
  cacheLoadedFile(file);
  return file;
}
