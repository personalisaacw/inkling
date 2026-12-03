// Pure helpers for scripts/probe.ts (unit-tested in tests/shared/probe.test.ts). No network.
import { redactToken, scrubSecrets } from '../src/worker/ig/client';

export const PROBE_BASE = 'https://graph.facebook.com/v27.0';

export interface ProbeResult {
  name: string;
  ok: boolean;
  detail: string;
}

const isObject = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const sortedKeys = (v: unknown): string => (isObject(v) ? Object.keys(v).sort().join(', ') : '');

/** Safe one-line summary of a Graph response: never includes tokens, captions, comment text or usernames other than the account's own. */
export function summarise(name: string, status: number, body: unknown, token?: string): ProbeResult {
  if (!isObject(body)) return { name, ok: false, detail: `non-JSON response (HTTP ${status})` };
  if (isObject(body.error)) {
    const e = body.error;
    const code = e.error_subcode !== undefined ? `${e.code}/${e.error_subcode}` : `${e.code}`;
    const message = scrubSecrets(redactToken(String(e.message ?? ''), token ?? ''))
      .replace(/\d{10,}/g, '[id]')
      .slice(0, 200);
    return { name, ok: false, detail: `error ${code}: ${message}` };
  }
  if (status >= 400) return { name, ok: false, detail: `HTTP ${status}` };
  if (Array.isArray(body.data)) {
    const first = body.data[0];
    if (isObject(first) && typeof first.name === 'string') {
      let detail = `metrics: ${body.data.map((d: any) => d?.name).join(', ')}`;
      const results = first.total_value?.breakdowns?.[0]?.results;
      if (Array.isArray(results)) {
        detail += `; breakdown values: ${results.map((r: any) => (Array.isArray(r?.dimension_values) ? r.dimension_values.join('/') : '')).join(', ')}`;
      }
      return { name, ok: true, detail };
    }
    return { name, ok: true, detail: `${body.data.length} item(s); keys: ${sortedKeys(first)}` };
  }
  return { name, ok: true, detail: `keys: ${sortedKeys(body)}` };
}

export function formatReport(results: ProbeResult[]): string {
  const lines = results.map((r) => `${r.ok ? 'OK  ' : 'FAIL'} ${r.name}: ${r.detail}`);
  const passed = results.filter((r) => r.ok).length;
  lines.push(`${passed} of ${results.length} calls succeeded`);
  return lines.join('\n');
}

/** Numeric values (with only their final key (paths can contain account IDs)) found in a usage header such as x-app-usage. Nothing else is kept. */
export function usageNumbers(headerValue: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(headerValue);
  } catch {
    return '(not JSON)';
  }
  const out: string[] = [];
  const walk = (v: unknown, key: string) => {
    if (typeof v === 'number') out.push(`${key}=${v}`);
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (isObject(v)) for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(parsed, '');
  return out.join(', ');
}
