import { vi } from 'vitest';

export const AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize';
export const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
export const API_BASE_URL = 'https://api.dropboxapi.com/2';

const SCOPE = 'account_info.read files.content.read files.metadata.read';

/** 200 from POST /oauth2/token for grant_type=authorization_code (+ token_access_type=offline). */
export const authorizationCodeSuccess = (overrides: Record<string, unknown> = {}) => ({
  access_token: 'sl.ACCESS-1',
  token_type: 'bearer',
  expires_in: 14400,
  refresh_token: 'REFRESH-1',
  scope: SCOPE,
  uid: 'uid-1',
  account_id: 'dbid:A1',
  ...overrides,
});

/** 200 from POST /oauth2/token for grant_type=authorization_code WITHOUT a refresh token (online access). */
export const authorizationCodeNoRefresh = () => ({
  access_token: 'sl.ACCESS-1',
  token_type: 'bearer',
  expires_in: 14400,
  scope: SCOPE,
  uid: 'uid-1',
  account_id: 'dbid:A1',
});

/** 200 from POST /oauth2/token for grant_type=refresh_token (no refresh_token in response = no rotation). */
export const refreshSuccess = (overrides: Record<string, unknown> = {}) => ({
  access_token: 'sl.ACCESS-2',
  token_type: 'bearer',
  expires_in: 14400,
  ...overrides,
});

/** 200 from POST /2/users/get_current_account. */
export const accountSuccess = (overrides: Record<string, unknown> = {}) => ({
  account_id: 'dbid:A1',
  name: {
    given_name: 'Eric',
    surname: 'Miller',
    familiar_name: 'Eric',
    display_name: 'Eric Miller',
    abbreviated_name: 'EM',
  },
  email: 'eric@example.com',
  email_verified: true,
  ...overrides,
});

/** 400 bodies from POST /oauth2/token (form-encoded OAuth errors). */
export const tokenErrors = {
  invalidGrantCode: { error: 'invalid_grant', error_description: "code doesn't exist or has expired" },
  invalidGrantRefresh: { error: 'invalid_grant', error_description: 'refresh token is invalid or revoked' },
  invalidRequest: { error: 'invalid_request', error_description: 'redirect_uri mismatch' },
  invalidClient: { error: 'invalid_client', error_description: 'Invalid client_id' },
};

/** Errors Dropbox sends back to redirect_uri as query params (no page, no token). */
export const redirectErrors = {
  accessDenied: {
    error: 'access_denied',
    error_description: 'The user chose not to allow the app to access their Dropbox account.',
  },
  invalidRequest: { error: 'invalid_request', error_description: 'your session is expired, please sign in again' },
};

/** Error bodies from POST /2/* RPC endpoints. */
export const apiErrors = {
  expiredAccessToken: { error_summary: 'expired_access_token/', error: { '.tag': 'expired_access_token' } },
  invalidAccessToken: { error_summary: 'invalid_access_token/', error: { '.tag': 'invalid_access_token' } },
  missingScope: {
    error_summary: 'missing_scope/..',
    error: { '.tag': 'missing_scope', required_scope: 'files.metadata.read' },
  },
  internalServerError: { error_summary: 'internal_server_error/', error: { '.tag': 'internal_server_error' } },
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const fileMetadata = (overrides: Record<string, unknown> = {}) => ({
  id: 'id:a4ayc_80_OEAAAAAAAAAXw',
  name: 'todo.txt',
  path_lower: '/notes/todo.txt',
  path_display: '/notes/todo.txt',
  client_modified: '2026-01-01T00:00:00Z',
  server_modified: '2026-01-02T00:00:00Z',
  rev: '0123456789abcdef',
  size: 42,
  ...overrides,
});

export const downloadResponse = (text: string, metadata: Record<string, unknown> = fileMetadata(), status = 200) =>
  new Response(text, { status, headers: { 'Dropbox-API-Result': JSON.stringify(metadata) } });

export interface RecordedCall {
  url: string;
  method: string;
  contentType: string | null;
  authorization: string | null;
  /** The `Dropbox-API-Arg` header for download-style routes (files/download). */
  dropboxApiArg: string | null;
  /** Parsed form body for application/x-www-form-urlencoded requests (token endpoint). */
  form: URLSearchParams | null;
  rawBody: string | null;
}

export type DropboxHandler = (
  url: string,
  init: RequestInit | undefined,
  call: RecordedCall,
) => Response | Promise<Response>;

/** Stubs global fetch with a recorder; `handler` plays the Dropbox side. */
export function mockDropboxFetch(handler: DropboxHandler) {
  const calls: RecordedCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const rawBody = init?.body ? String(init.body) : null;
    const call: RecordedCall = {
      url,
      method: init?.method ?? 'GET',
      contentType: headers['Content-Type'] ?? null,
      authorization: headers.Authorization ?? null,
      dropboxApiArg: headers['Dropbox-API-Arg'] ?? null,
      form: rawBody && String(headers['Content-Type']).includes('application/x-www-form-urlencoded')
        ? new URLSearchParams(rawBody)
        : null,
      rawBody,
    };
    calls.push(call);
    return handler(url, init, call);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}
