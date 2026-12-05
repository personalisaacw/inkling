import { describe, expect, it } from 'vitest';
import { ApiError, postQuery } from '../../src/web/api';
import { SessionExpiredError } from '../../src/web/apiResponse';

describe('postQuery retry policy (shared by the hook and the route loader)', () => {
  const { retry } = postQuery('p1');
  it('never retries a missing post or an expired session', () => {
    expect(retry(0, new ApiError('nope', 404))).toBe(false);
    expect(retry(0, new SessionExpiredError())).toBe(false);
  });
  it('retries other failures once', () => {
    expect(retry(0, new ApiError('boom', 500))).toBe(true);
    expect(retry(1, new ApiError('boom', 500))).toBe(false);
    expect(retry(0, new Error('offline'))).toBe(true);
  });
});
