import type { Handler } from 'hono';
import { brand } from '../brand/brand';
import { verifyAccess, type AccessAuthOptions } from './auth';
import type { Env } from './env';

const BASE = 'https://x.invalid';

/** Returns `next` only when it is a same-origin path; anything else becomes `/`. */
export function safeNext(next: string | null | undefined): string {
  if (!next) return '/';
  if (next === '/') return '/';
  if (next.includes('\\')) return '/';
  if (!/^\/[^/\\]/.test(next)) return '/';
  try {
    const u = new URL(next, BASE);
    if (u.origin !== BASE) return '/';
    // Re-serialised: tab/CR/LF stripped, non-ASCII percent-encoded, so it is always a valid header value.
    const out = u.pathname + u.search + u.hash;
    // Normalisation can collapse dot segments into a leading `//`; re-apply the guard to the output.
    if (out !== '/' && (out.includes('\\') || !/^\/[^/\\]/.test(out))) return '/';
    return out;
  } catch {
    return '/';
  }
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function page(status: 401 | 503, next: string): Response {
  const name = esc(brand.name);
  const retry = esc(`/signin?next=${encodeURIComponent(next)}`);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Sign in · ${name}</title>
<style>body{font-family:system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:${brand.colours.paper.light};color:${brand.colours.ink.light}}main{max-width:24rem;padding:1.5rem}h1{margin:0 0 .5rem}a{color:inherit}@media(prefers-color-scheme:dark){body{background:${brand.colours.paper.dark};color:${brand.colours.ink.dark}}}</style>
</head>
<body>
<main>
<h1>${name}</h1>
<p>We couldn't confirm your sign-in.</p>
<p><a href="${retry}">Try again</a></p>
</main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function signinHandler(opts: AccessAuthOptions = {}): Handler<{ Bindings: Env }> {
  return async (c) => {
    const next = safeNext(c.req.query('next'));
    const { result } = await verifyAccess(c.env, c.req.header('Cf-Access-Jwt-Assertion'), opts.getKey);
    if (result === 'ok' || result === 'skip') {
      return new Response(null, { status: 302, headers: { Location: next, 'Cache-Control': 'no-store' } });
    }
    return page(result === 'unauthorized' ? 401 : 503, next);
  };
}
