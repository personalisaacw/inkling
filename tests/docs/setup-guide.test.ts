import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
// Returns null for a missing file so one absent doc gives a clear failure instead of a crash.
const readOrNull = (rel: string): string | null => (existsSync(path.join(root, rel)) ? read(rel) : null);

const DOC_FILES = ["README.md", "docs/SETUP.md", "docs/TROUBLESHOOTING.md", "docs/REFERENCE.md"];
const setup = readOrNull("docs/SETUP.md") ?? "";
const troubleshooting = readOrNull("docs/TROUBLESHOOTING.md");
const reference = readOrNull("docs/REFERENCE.md");
// Only the docs that exist; the "doc files exist" test reports the missing ones.
const docs: Record<string, string> = {};
for (const f of DOC_FILES) {
  const t = readOrNull(f);
  if (t !== null) docs[f] = t;
}

// GitHub heading slug: lowercase, drop anything but letters, digits, spaces and "-", then spaces become "-".
function githubSlug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/ /g, "-");
}

function headingSlugs(text: string): string[] {
  const slugs: string[] = [];
  let fenced = false;
  for (const line of text.split("\n")) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const m = !fenced && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) slugs.push(githubSlug(m[1]));
  }
  return slugs;
}

// The D1 recovery commands in TROUBLESHOOTING.md, run through the wrangler wrapper. They hold no private values.
const D1_COMMANDS = [
  'npm run wrangler -- d1 execute ig-dashboard --remote --command "UPDATE account SET backoff_until = NULL, backoff_step = 0, fail_streak = 0"',
  'npm run wrangler -- d1 execute ig-dashboard --remote --command "UPDATE account SET ig_user_id = NULL, username = NULL, views_breakdown = NULL"',
  'npm run wrangler -- d1 execute ig-dashboard --remote --command "UPDATE account SET views_breakdown = NULL"',
];

// SHA-256 of lowercased private values; the plaintext is deliberately not in the repo. To add one: node -e "console.log(require('crypto').createHash('sha256').update('<value>'.toLowerCase()).digest('hex'))"
const BANNED = [
  { sha256: 'f832e3db7137c72271c985cf8a8b48c480afa612a58063f20b5aeecc7b32cec7', length: 8 },
  { sha256: 'ca6ae795f9262e04750d15cfd0a435e950ab3b34b58c4a6956a2d3acb674a25b', length: 18 },
  { sha256: '64a765bbeec49491429ed8022fa97fedd6713a2596befafcf1e94dad850f6824', length: 15 },
  { sha256: '9c3f7a7834c30f7a1d1fdd4ca8bd8b9ccbe54f316c983aee473de3a03541a663', length: 9 },
  { sha256: '23c40e7606875096d84504284361af1745181480f7aff4b11f3431ace9c504dc', length: 15 },
  { sha256: '1fd6227a465211891ddf2da7cd8b8f143097d5ebefa804e65afe3724ee127a20', length: 5 },
  { sha256: "0162a378787c577309498650ecc55fcb9481b7143613215f29c4e7f9eff246a1", length: 36 },
];

function findBanned(text: string, banned: { sha256: string; length: number }[]): { index: number; length: number }[] {
  const lower = text.toLowerCase();
  const found: { index: number; length: number }[] = [];
  for (const { sha256, length } of banned) {
    for (let i = 0; i + length <= lower.length; i++) {
      const h = createHash("sha256").update(lower.slice(i, i + length)).digest("hex");
      if (h === sha256) found.push({ index: i, length });
    }
  }
  return found;
}

const CLONE_URL = "github.com/personalisaacw/inkling";
const ALLOWED_SECRETS = ["IG_ACCESS_TOKEN", "IG_USER_ID", "CF_ACCESS_AUD", "CF_ACCESS_TEAM_DOMAIN"];

describe("setup guide", () => {
  it("every npm script the docs name exists", () => {
    const scripts = Object.keys(JSON.parse(read("package.json")).scripts);
    let count = 0;
    for (const [file, text] of Object.entries(docs)) {
      for (const m of text.matchAll(/npm run ([\w:-]+)/g)) {
        count++;
        expect(scripts, `${file}: npm run ${m[1]}`).toContain(m[1]);
      }
    }
    expect(count).toBeGreaterThan(0);
  });

  it("every repo path the docs name exists", () => {
    const pathRe = /^(?:(?:src|scripts|migrations|docs|tests)\/[\w./-]+|wrangler\.jsonc|package\.json|\.dev\.vars)$/;
    let count = 0;
    for (const [file, text] of Object.entries(docs)) {
      for (const m of text.matchAll(/`([^`\n]+)`/g)) {
        const p = m[1];
        if (!pathRe.test(p) || p.includes("*") || p === ".dev.vars") continue;
        count++;
        expect(existsSync(path.join(root, p)), `${file}: ${p}`).toBe(true);
      }
    }
    expect(count).toBeGreaterThan(0);
  });

  it("secrets named match the Worker env", () => {
    const matches = Object.values(docs).flatMap((t) => [...t.matchAll(/wrangler secret put ([A-Z][A-Z0-9_]*)/g)]);
    expect(matches.length).toBeGreaterThan(0);
    for (const m of matches) {
      expect(ALLOWED_SECRETS).toContain(m[1]);
    }
  });

  it("findBanned finds a hashed canary and nothing else", () => {
    const canary = [{ sha256: "59956a7568dda7e7d5af6bcb5b02367343b6e8f7deec2ea496983c9007a24a37", length: 12 }];
    expect(findBanned("xx Canary-Value yy", canary)).toEqual([{ index: 3, length: 12 }]);
    expect(findBanned("xx nothing here yy", canary)).toEqual([]);
  });

  it("no private values", () => {
    const scanFiles: Record<string, string> = { ...docs };
    for (const f of ["wrangler.jsonc", "src/brand/brand.ts"]) {
      const t = readOrNull(f);
      if (t !== null) scanFiles[f] = t;
    }
    for (const [file, text] of Object.entries(scanFiles)) {
      // The public clone URL is the one allowed place the username appears; blank it out, keeping offsets.
      const scanned = text.split(CLONE_URL).join(" ".repeat(CLONE_URL.length));
      const hits = findBanned(scanned, BANNED);
      expect(hits.map((h) => h.index), `${file} has a banned value at these character offsets`).toEqual([]);
      expect(text.split(CLONE_URL).join("").includes("personalisaacw"), `${file} has personalisaacw outside the clone URL`).toBe(false);
    }
  });

  it("beginner essentials are present", () => {
    for (const needle of [
      "22.12",
      "node -v",
      "git --version",
      "git clone https://github.com/personalisaacw/inkling.git",
      "business portfolio",
      "Instagram Tester",
      "instagram_manage_insights",
      "You should see",
      "database_id",
      "TROUBLESHOOTING.md",
      "REFERENCE.md",
    ]) {
      expect(setup, `missing "${needle}"`).toContain(needle);
    }
    expect(setup).not.toContain("00000000-0000-0000-0000-000000000000");
  });

  it("all doc files exist", () => {
    for (const f of DOC_FILES) {
      expect(existsSync(path.join(root, f)), `${f} does not exist`).toBe(true);
    }
  });

  it("githubSlug follows GitHub's rules", () => {
    expect(githubSlug("5. Deploy to Cloudflare")).toBe("5-deploy-to-cloudflare");
    expect(githubSlug('"No Instagram account is assigned to this token."')).toBe("no-instagram-account-is-assigned-to-this-token");
    expect(githubSlug("When your token stops working")).toBe("when-your-token-stops-working");
  });

  it("relative links between docs point to a real file and heading", () => {
    let count = 0;
    for (const [file, text] of Object.entries(docs)) {
      for (const m of text.matchAll(/\]\(([^)#\s:]*)(#[^)\s]*)?\)/g)) {
        const [, target, anchor] = m;
        if (target && !target.endsWith(".md")) continue;
        if (!target && !anchor) continue;
        count++;
        const rel = target ? path.posix.join(path.posix.dirname(file), target) : file;
        const dest = readOrNull(rel);
        expect(dest, `${file}: link to ${rel} but it does not exist`).not.toBeNull();
        if (anchor && dest !== null) {
          expect(headingSlugs(dest), `${file}: ${rel}${anchor} has no matching heading`).toContain(anchor.slice(1));
        }
      }
    }
    expect(count).toBeGreaterThan(0);
  });

  it("SETUP.md stays short and plain", () => {
    expect(setup.replace(/\n$/, "").split("\n").length, "SETUP.md line count").toBeLessThanOrEqual(180);
    expect(setup).toContain("](TROUBLESHOOTING.md#");
    for (const [file, text] of Object.entries(docs)) {
      if (file === "README.md") continue;
      expect(text, `${file} has "label may differ"`).not.toContain("label may differ");
      expect(text, `${file} has an em dash`).not.toContain("\u2014");
      expect(text, `${file}: every </summary> needs a blank line after it`).not.toMatch(/<\/summary>\n(?!\n)/);
    }
    expect(setup.match(/\[!WARNING\]/g)?.length ?? 0, "[!WARNING] count in SETUP.md").toBeLessThanOrEqual(1);
  });

  it("TROUBLESHOOTING.md keeps the three D1 commands exactly", () => {
    expect(troubleshooting, "docs/TROUBLESHOOTING.md does not exist").not.toBeNull();
    for (const cmd of D1_COMMANDS) {
      expect(troubleshooting ?? "", `missing: ${cmd}`).toContain(cmd);
    }
  });

  it("REFERENCE.md has the spike and the tuning knob", () => {
    expect(reference, "docs/REFERENCE.md does not exist").not.toBeNull();
    expect(reference ?? "").toContain("npm run spike");
    expect(reference ?? "").toContain("BREAKOUT_MULTIPLIER");
  });
});
