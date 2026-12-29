import { describe, expect, it } from 'vitest';
import { base64Url, randomString, s256Challenge } from './crypto';

const encode = (text: string) => new TextEncoder().encode(text);

describe('base64Url()', () => {
  it('encodes without padding', () => {
    expect(base64Url(encode('hi'))).toBe('aGk');
    expect(base64Url(encode('todo.txt'))).toBe('dG9kby50eHQ');
  });

  it('uses - and _ instead of + and /', () => {
    expect(base64Url(new Uint8Array([0xfb, 0xff]))).toBe('-_8');
  });

  it('returns an empty string for no bytes', () => {
    expect(base64Url(new Uint8Array([]))).toBe('');
  });
});

describe('randomString()', () => {
  it('defaults to 32 bytes -> 43 base64url characters', () => {
    expect(randomString()).toHaveLength(43);
  });

  it('honours an explicit byte count', () => {
    expect(randomString(16)).toHaveLength(22);
  });

  it('only uses base64url characters and does not repeat itself', () => {
    const values = new Set(Array.from({ length: 20 }, () => randomString()));
    expect([...values].every((value) => /^[A-Za-z0-9_-]+$/.test(value))).toBe(true);
    expect(values.size).toBe(20);
  });
});

describe('s256Challenge()', () => {
  it('matches the RFC 7636 appendix B test vector', async () => {
    await expect(s256Challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).resolves.toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('produces 43 base64url characters for any verifier', async () => {
    const challenge = await s256Challenge('a'.repeat(43));
    expect(challenge).toHaveLength(43);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});
