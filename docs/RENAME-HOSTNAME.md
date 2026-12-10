# Rename the Worker hostname to inkling

Written 2026-12-07 while the name was undecided; picked up 2026-12-10 once Inkling was final, so `<name>` below is `inkling`.

**Status: done 2026-12-10.** All five steps below are complete and the change is merged to `main` (commit `68d40a7`). Live at https://inkling.isaacw.workers.dev. Checks after deploy:
- The home page returns 200.
- `/api/*` and `/signin` redirect signed-out visitors to Access for `inkling.isaacw.workers.dev`.
- `og:image` and `twitter:image` point at the new host and load.
- The old `ig-dashboard.isaacw.workers.dev` returns 404 (error 1042).
- The `ig-dashboard` Worker no longer exists, so the schedule runs once.
- Signing in from the re-added Home Screen app works.

In the same pass, the GitHub repo became `personalisaacw/inkling`, and the package name and the local demo D1 (`inkling-demo`) were renamed.

Kept on purpose: the live D1 database stays `ig-dashboard`, because D1 can't be renamed, nobody sees the name, and the binding uses the id. The local folder stays `gram dash`, because renaming it would break the worktrees and the Claude memory path.

The sections below are the plan as written, with `<name>` = `inkling`.

## Goal

Move from `ig-dashboard.isaacw.workers.dev` to `<name>.isaacw.workers.dev`, for free, by renaming the Worker. The name considered on 2026-12-07 was `inkling`.

## Findings (checked 2026-12-07, reuse these, don't redo them)

- A Workers URL is `<worker-name>.<account-subdomain>.workers.dev`. Both parts can be changed for free:
  - **Worker name**: `"name"` in `wrangler.jsonc` (was `ig-dashboard`). This is the option chosen.
  - **Account subdomain** (`isaacw`): Dashboard → Workers & Pages → subdomain → Change. This changes every Worker on the account. It must be unique across all of Cloudflare, so the name you want may be taken. Combined with the Worker name it could give e.g. `app.<name>.workers.dev`. Not chosen, but still available.
- **Free third-party subdomains (is-a.dev and similar) don't work.** Workers only accept custom domains whose DNS is managed in your own Cloudflare account, and a CNAME to workers.dev is rejected. eu.org gives a real domain but approval takes weeks to months.
- **Cheapest URL with no `workers.dev`:** your own domain. At-cost through Cloudflare Registrar (about $10/yr for `.com`), then attach it to the Worker as a Custom Domain on the free plan. If you buy a domain, skip the rename and do this instead: the Access app and `siteUrl` steps below still apply.
- **Only one place in the code has the hostname:** `siteUrl` in `src/brand/brand.ts`. `tests/web/brandHead.test.ts`, `tests/e2e/redesign-brand.spec.ts` and `scripts/brand/vite.ts` all read it from `brand.ts`, so they follow the change automatically.
- **The Worker never checks its own hostname.** It reads only `CF_ACCESS_AUD`, `CF_ACCESS_TEAM_DOMAIN`, `IG_ACCESS_TOKEN`, `IG_USER_ID`, `ALLOW_UNAUTHENTICATED`, `DEMO_MODE`, `DB` and `ASSETS`. Changing the hostname won't break it.
- **Danger: running two Workers.** If you change only `"name"` in `wrangler.jsonc` and deploy, Cloudflare creates a *second* Worker. It has none of the secrets, and the old one keeps running its every-minute schedule, so captures run twice. Rename in the dashboard first, or delete the old Worker afterwards.
- `docs/SETUP.md` mentions the `ig-dashboard.<your-subdomain>.workers.dev` URL (around line 133).

## Change list

| Keep | Change | Add | Remove |
|---|---|---|---|
| The live D1 database name `ig-dashboard`: renaming it isn't needed, it's bound by id. The secrets, the schedule and the Access sign-in token check (same Access app, so the same AUD) also stay. | Worker `"name"` → `<name>`. `siteUrl` → `https://<name>.isaacw.workers.dev`, then run `npm run brand`. The URL line in `docs/SETUP.md`. Also done in the same pass: package name → `inkling`, local demo D1 `ig-dashboard-demo` → `inkling-demo`, and "Gram Dash" → "Inkling" in README, PRODUCT.md and SETUP.md. | Nothing | The old `ig-dashboard.isaacw.workers.dev` URL. It stops working, with no redirect. |

## Steps (in this order)

1. **Owner, Cloudflare dashboard:** Workers & Pages → `ig-dashboard` → Settings → rename to `<name>`. This keeps the secrets, the schedule and the D1 binding.
   - If the dashboard won't rename it: deploy the new name, add the 4 secrets again (`IG_ACCESS_TOKEN`, `IG_USER_ID`, `CF_ACCESS_AUD`, `CF_ACCESS_TEAM_DOMAIN`), then **delete `ig-dashboard`** so the schedule doesn't run twice.
2. **Owner, Zero Trust → Access:** edit the *existing* app and change its hostname to `<name>.isaacw.workers.dev`. Keep both paths, `/api/*` and `/signin`. Don't create a new app (that would change the AUD).
3. **Repo, on a branch:** change `wrangler.jsonc` `"name"`, `src/brand/brand.ts` `siteUrl`, run `npm run brand`, update `docs/SETUP.md`. Run the unit and e2e tests.
4. **Deploy:** `npm run deploy`. Then the read-only checks:
   - `https://<name>.isaacw.workers.dev/` loads.
   - `/api/*` without signing in is blocked.
   - The `og:image` URL points at the new host.
   - The old URL no longer serves the app.
5. **Owner, phone:** remove the Home Screen app and add it again from the new URL.

## Do together with the naming and logo work

The redesign may also change `brand.name`, the icons and the preview image. Do this rename in the same pass, so `siteUrl` and the `og:image` previews are only regenerated once.
