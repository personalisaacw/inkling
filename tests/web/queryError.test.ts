import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SessionExpiredError } from '../../src/web/apiResponse';
import { QueryError } from '../../src/web/components/QueryError';

const render = (error: Error) => renderToStaticMarkup(createElement(QueryError, { error, onRetry: () => {} }));

describe('QueryError', () => {
  it('shows the signed-out state as neutral, not an error alert', () => {
    const html = render(new SessionExpiredError());
    expect(html).toContain('Sign in to see your posts');
    expect(html).not.toContain('text-bad');
    expect(html).not.toContain('role="alert"');
  });
  it('keeps the generic failure as an error alert', () => {
    const html = render(new Error('boom'));
    expect(html).toContain('role="alert"');
    expect(html).toContain('text-bad');
  });
});
