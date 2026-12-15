import { createRequire } from "node:module";
import path from "node:path";
import { parseDevVars } from "./spike-lib";

export const PLACEHOLDER = "YOUR_D1_DATABASE_ID";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Ok<T> = { ok: true } & T;
type Fail = { ok: false; message: string };

export function resolveDatabaseId(
  env: Record<string, string | undefined>,
  dotenvText: string | null,
): Ok<{ id: string }> | Fail {
  const fromEnv = env.D1_DATABASE_ID?.trim();
  const raw = fromEnv || (dotenvText ? parseDevVars(dotenvText).D1_DATABASE_ID : undefined);
  const id = raw?.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  if (!id) {
    return {
      ok: false,
      message:
        "D1_DATABASE_ID is not set. Put D1_DATABASE_ID=<id printed by `npx wrangler d1 create ig-dashboard`> in .env (copy .env.example). See docs/SETUP.md.",
    };
  }
  if (id === PLACEHOLDER) {
    return { ok: false, message: `D1_DATABASE_ID in .env is still the placeholder ${PLACEHOLDER}. Put your real database id there. See docs/SETUP.md.` };
  }
  if (!UUID.test(id)) {
    return { ok: false, message: `D1_DATABASE_ID in .env is not a database id (expected 8-4-4-4-12 hex digits). See docs/SETUP.md.` };
  }
  return { ok: true, id };
}

export function fillConfig(configText: string, id: string): Ok<{ text: string }> | Fail {
  const count = configText.split(PLACEHOLDER).length - 1;
  if (count !== 1) {
    return { ok: false, message: `Expected ${PLACEHOLDER} exactly once in wrangler.jsonc, found ${count}.` };
  }
  return { ok: true, text: configText.replace(PLACEHOLDER, () => id) };
}

// wrangler's `exports` hides bin/wrangler.js, so find it from package.json.
export function wranglerBin(): string {
  const pkg = createRequire(import.meta.url).resolve("wrangler/package.json");
  return path.join(path.dirname(pkg), "bin/wrangler.js");
}

export function exitCodeOf(status: number | null): number {
  return status ?? 1;
}
