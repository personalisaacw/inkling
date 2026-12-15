// Runs wrangler against your real Cloudflare account, filling the D1 id from .env.
// Usage: tsx scripts/wrangler-remote.ts <wrangler args...>
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { exitCodeOf, fillConfig, resolveDatabaseId } from "./wrangler-remote-lib";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const dotenv = existsSync(".env") ? readFileSync(".env", "utf8") : null;
const id = resolveDatabaseId(process.env, dotenv);
if (!id.ok) fail(id.message);
const filled = fillConfig(readFileSync("wrangler.jsonc", "utf8"), id.id);
if (!filled.ok) fail(filled.message);

writeFileSync("wrangler.deploy.jsonc", filled.text);
const { status } = spawnSync("npx", ["wrangler", ...process.argv.slice(2), "--config", "wrangler.deploy.jsonc"], {
  stdio: "inherit",
});
process.exit(exitCodeOf(status));
