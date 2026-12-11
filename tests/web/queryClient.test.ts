import { describe, expect, it } from 'vitest';
import { SessionExpiredError } from '../../src/web/apiResponse';
import { queryClient } from '../../src/web/queryClient';

describe('queryClient default retry', () => {
  const retry = queryClient.getDefaultOptions().queries?.retry as (count: number, err: Error) => boolean;
  it('retries an ordinary failure once', () => {
    expect(typeof retry).toBe('function');
    expect(retry(0, new Error('offline'))).toBe(true);
    expect(retry(1, new Error('offline'))).toBe(false);
  });
  it('never retries a lapsed session', () => {
    expect(retry(0, new SessionExpiredError())).toBe(false);
  });
});
