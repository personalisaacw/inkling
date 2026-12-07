import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SessionExpiredError } from '../../src/web/apiResponse';

vi.mock('../../src/web/api', () => ({
  useRefresh: () => ({ isPending: false, isError: true, error: new SessionExpiredError(), data: undefined, mutate: () => {} }),
  useNow: () => 0,
}));

import { RefreshButton } from '../../src/web/components/RefreshButton';

describe('RefreshButton', () => {
  it('shows the signed-out state as neutral text, not red', () => {
    const html = renderToStaticMarkup(createElement(RefreshButton));
    expect(html).toContain('Signed out.');
    expect(html).toContain('Sign in');
    expect(html).not.toContain('text-bad');
  });
});
