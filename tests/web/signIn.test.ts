import { describe, expect, it } from 'vitest';
import { signInHref } from '../../src/web/signIn';

describe('signInHref', () => {
  it('encodes path and query into next', () => {
    expect(signInHref({ pathname: '/posts/1', search: '?v=2' })).toBe('/signin?next=%2Fposts%2F1%3Fv%3D2');
  });
  it('handles the root', () => {
    expect(signInHref({ pathname: '/', search: '' })).toBe('/signin?next=%2F');
  });
});
