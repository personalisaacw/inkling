import { describe, expect, it } from 'vitest';
import { PROBE_BASE, formatReport, summarise, usageNumbers } from '../../scripts/probe-lib';

describe('summarise', () => {
  it('summarises a data array by count and sorted keys of the first item', () => {
    expect(summarise('accounts', 200, { data: [{ id: '1', username: 'me' }] })).toEqual({
      name: 'accounts',
      ok: true,
      detail: '1 item(s); keys: id, username',
    });
  });

  it('turns an error object into a failure with a scrubbed message', () => {
    const r = summarise('x', 400, {
      error: { code: 190, error_subcode: 463, message: 'Error validating access token: access_token=SECRET123 expired' },
    });
    expect(r.ok).toBe(false);
    expect(r.detail.startsWith('error 190/463:')).toBe(true);
    expect(r.detail).toContain('access_token=[redacted]');
    expect(r.detail).not.toContain('SECRET123');
  });

  it('omits the subcode when absent and cuts the message to 200 characters', () => {
    const r = summarise('x', 400, { error: { code: 100, message: 'a'.repeat(500) } });
    expect(r.detail).toBe(`error 100: ${'a'.repeat(200)}`);
  });

  it('lists metric names for media insights', () => {
    const r = summarise('media insights', 200, {
      data: [
        { name: 'views', values: [{ value: 5 }] },
        { name: 'reach', values: [{ value: 4 }] },
      ],
    });
    expect(r.detail).toBe('metrics: views, reach');
  });

  it('adds breakdown values for account insights', () => {
    const r = summarise('account views', 200, {
      data: [
        {
          name: 'views',
          total_value: {
            value: 9,
            breakdowns: [
              {
                dimension_keys: ['follower_type'],
                results: [
                  { dimension_values: ['FOLLOWER'], value: 4 },
                  { dimension_values: ['NON_FOLLOWER'], value: 5 },
                ],
              },
            ],
          },
        },
      ],
    });
    expect(r.detail).toBe('metrics: views; breakdown values: FOLLOWER, NON_FOLLOWER');
  });

  it('never includes comment text or other usernames', () => {
    const r = summarise('comments', 200, {
      data: [{ id: '1', text: 'private words', username: 'someone', like_count: 2, timestamp: 't' }],
    });
    expect(r.detail).toBe('1 item(s); keys: id, like_count, text, timestamp, username');
    expect(r.detail).not.toContain('private words');
    expect(r.detail).not.toContain('someone');
  });

  it('summarises an object without data by its keys', () => {
    expect(summarise('profile', 200, { username: 'me', id: '1' }).detail).toBe('keys: id, username');
  });

  it('does not throw when dimension_values is not an array', () => {
    const r = summarise('account views', 200, {
      data: [{ name: 'views', total_value: { breakdowns: [{ results: [{ dimension_values: 'FOLLOWER', value: 1 }, {}] }] } }],
    });
    expect(r.ok).toBe(true);
    expect(r.detail).toBe('metrics: views; breakdown values: , ');
  });

  it('removes a bare EAA token and the probe token from error details', () => {
    const r = summarise('x', 400, { error: { code: 190, message: 'Malformed access token EAAabcdefghijklmnopqrstuvwxyz123' } });
    expect(r.detail).not.toContain('abcdefghijklmnopqrstuvwxyz');
    const r2 = summarise('x', 400, { error: { code: 1, message: 'bad TOKabc/+= and TOKabc%2F%2B%3D' } }, 'TOKabc/+=');
    expect(r2.detail).not.toContain('TOKabc');
  });

  it('replaces long digit runs in error details with [id]', () => {
    const r = summarise('x', 400, { error: { code: 100, message: "Object with ID '17841400000000000' does not exist" } });
    expect(r.detail).toContain('[id]');
    expect(r.detail).not.toContain('17841400000000000');
  });

  it('treats an error status without an error key as a failure', () => {
    expect(summarise('x', 500, { data: [] })).toEqual({ name: 'x', ok: false, detail: 'HTTP 500' });
    expect(summarise('x', 400, { id: '1' })).toEqual({ name: 'x', ok: false, detail: 'HTTP 400' });
    expect(summarise('x', 200, { id: '1' }).ok).toBe(true);
  });

  it('flags a non-object body', () => {
    expect(summarise('x', 502, null)).toEqual({ name: 'x', ok: false, detail: 'non-JSON response (HTTP 502)' });
  });
});

describe('formatReport', () => {
  it('prints one line per result and a total', () => {
    const out = formatReport([
      { name: 'accounts', ok: true, detail: '1 item(s); keys: id' },
      { name: 'profile', ok: false, detail: 'error 10: nope' },
    ]).split('\n');
    expect(out[0].startsWith('OK  ')).toBe(true);
    expect(out[1].startsWith('FAIL')).toBe(true);
    expect(out[out.length - 1]).toBe('1 of 2 calls succeeded');
  });
});

describe('PROBE_BASE', () => {
  it('targets the Facebook Graph host', () => {
    expect(PROBE_BASE).toBe('https://graph.facebook.com/v27.0');
  });
});

describe('usageNumbers', () => {
  it('keeps only numeric values with their final key', () => {
    expect(usageNumbers('{"call_count":3,"total_time":1,"note":"x"}')).toBe('call_count=3, total_time=1');
    const keyed = usageNumbers('{"17841400000000000":[{"call_count":3,"total_time":2}]}');
    expect(keyed).toBe('call_count=3, total_time=2');
    expect(keyed).not.toContain('17841400000000000');
    expect(usageNumbers('not json')).toBe('(not JSON)');
  });
});
