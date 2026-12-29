import { describe, expect, it } from 'vitest';
import { errorMessage } from './error';

describe('errorMessage()', () => {
  it('returns the message of an Error', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom');
  });

  it('returns the message of Error subclasses', () => {
    class AuthRevokedError extends Error {}
    expect(errorMessage(new AuthRevokedError('Dropbox access was revoked'))).toBe('Dropbox access was revoked');
  });

  it('falls back to String() for non-Error values', () => {
    expect(errorMessage('plain string')).toBe('plain string');
    expect(errorMessage(42)).toBe('42');
    expect(errorMessage(null)).toBe('null');
    expect(errorMessage(undefined)).toBe('undefined');
    expect(errorMessage({ code: 1 })).toBe('[object Object]');
  });
});
