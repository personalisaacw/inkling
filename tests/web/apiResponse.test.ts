import { describe, expect, it } from 'vitest';
import { classifyFailure, classifyResponse } from '../../src/web/apiResponse';

describe('classifyResponse', () => {
  it('an opaque redirect (Access login page) means the session expired', () => {
    expect(classifyResponse({ type: 'opaqueredirect', status: 0, ok: false })).toBe('session_expired');
  });
  it('401 means the session expired', () => {
    expect(classifyResponse({ type: 'basic', status: 401, ok: false })).toBe('session_expired');
  });
  it('other failures are plain HTTP errors, successes are ok', () => {
    expect(classifyResponse({ type: 'basic', status: 503, ok: false })).toBe('http_error');
    expect(classifyResponse({ type: 'basic', status: 404, ok: false })).toBe('http_error');
    expect(classifyResponse({ type: 'basic', status: 200, ok: true })).toBe('ok');
  });
});

describe('classifyFailure', () => {
  it('a thrown fetch (network error) is unreachable, not session expired', () => {
    expect(classifyFailure(new TypeError('Failed to fetch'))).toBe('unreachable');
  });
});
