# Set up Inkling

You will end up with a private dashboard for your own Instagram account, on your phone's Home Screen. It takes about 1.5 hours and is free to start.

**You need:** an Instagram account, your phone and a computer. No coding.

Meta and Cloudflare rename menus often. If a label doesn't match, pick the closest one.

You never share your token with anyone.

## 1. Install Node and git

1. Install the current LTS of Node (22.12 or newer) from https://nodejs.org and git from https://git-scm.com. On Windows, run every command in this guide in **Git Bash** (installed with Git for Windows). Then open a terminal and run:
   ```bash
   node -v
   git --version
   ```

You should see `v22.12.0` or higher, then a git version.

If it prints an older version or "not found", see [Node is older than 22.12](TROUBLESHOOTING.md#node-is-older-than-2212).

## 2. Get the code

1. Run:
   ```bash
   git clone https://github.com/personalisaacw/inkling.git
   cd inkling
   npm install
   ```
2. Optional: try it with fake data. No Meta or Cloudflare account needed.
   ```bash
   npm run demo
   ```
   Open http://localhost:8787, and press Ctrl+C to stop.

If you ran the demo, you should see fake posts and a "Demo data" badge.

## 3. Make Instagram Professional

1. In the Instagram app, go to **Settings** > **Account type and tools** > **Switch to professional account**. Creator and Business both work.
2. Go to **Settings** > **Account privacy** and turn off **Private account**.

You should see a category label or Professional dashboard on your profile, and no lock icon.

## 4. Create your Meta app and token

You need a Facebook account, only to log in to Meta.

1. Go to https://developers.facebook.com, log in and register as a developer. Enter the confirmation code Meta sends you.
2. Create a business portfolio when asked, or at https://business.facebook.com. It is a free container, and Meta requires the app to be owned by one.
3. In the developer dashboard, select **My Apps** > **Create App**.
4. Pick the use case **Manage messaging & content on Instagram**, and choose your business portfolio as the owner.
5. In the App Dashboard, select **Use cases** > **Manage messaging & content on Instagram** > **Customize** > **API setup with Unified login**.
6. Select **Create new configuration** > **Edit permissions**. Turn on `instagram_basic`, `instagram_manage_insights` and `instagram_manage_comments`.
7. Choose the longest token expiry offered, then select **Use this configuration**.
8. Select **App roles** > **Roles** > **Add People** > **Instagram Tester**, and enter your Instagram username.
9. On **instagram.com** (not the app), go to **Settings** > **Website permissions** > **Apps and websites** > **Tester invites** and accept.
10. Back on the API setup page, select **Generate token** and approve the permissions.

> [!WARNING]
> The token is shown once, and it is like a password. Copy it into a password manager now. It starts with `EAA`.

<details>
<summary>Why add instagram_manage_insights by hand? Do I need App Review or a Facebook Page?</summary>

`instagram_manage_insights` is not in Meta's default list, and without it the insights calls fail. For your own account you do not need App Review, business verification or a Facebook Page. Standard Access is enough. If Meta asks for a Redirect URL, see [Meta insists on a Redirect URL](TROUBLESHOOTING.md#meta-insists-on-a-redirect-url). Your Instagram does not need to be linked to a Facebook Page, and you will not post on Facebook. Meta's other default permissions can stay on. Meta's **App Secret** is never needed.

</details>

Now check the token. The probe never prints it.

11. In your terminal, in the `inkling` folder, run this, then paste the token and press Enter. Nothing shows on screen while you paste.
    ```bash
    read -s IG_ACCESS_TOKEN && export IG_ACCESS_TOKEN
    ```
12. Run `npm run probe`.

You should see lines starting with `OK` and a final line like `7 of 7 calls succeeded` (fewer lines if you have no posts yet). One of the two `account views` lines may say `FAIL`; that is fine.

<details>
<summary>Something says FAIL?</summary>

- `FAIL accounts`: see [Token rejected](TROUBLESHOOTING.md#fail-accounts-token-rejected).
- "No Instagram account is assigned to this token.": see [No Instagram account is assigned](TROUBLESHOOTING.md#no-instagram-account-is-assigned-to-this-token).
- Any other `FAIL`: see [Reading the probe report](TROUBLESHOOTING.md#reading-the-probe-report).
- No Git Bash on Windows: put `IG_ACCESS_TOKEN=<your token>` in a `.dev.vars` file in the `inkling` folder. The probe reads it.

</details>

## 5. Deploy to Cloudflare

1. Sign up (free) at https://dash.cloudflare.com/sign-up.
2. In your terminal, in the `inkling` folder, run `npx wrangler login` and approve the login in the browser.
3. Create the database:
   ```bash
   npx wrangler d1 create ig-dashboard
   ```
4. Copy the `database_id` it prints.
5. Copy `.env.example` to `.env` and replace `YOUR_D1_DATABASE_ID` with that ID. `.env` is gitignored.

> [!NOTE]
> Do not skip the `database_id` step. `wrangler.jsonc` holds a placeholder, and deploys fail until `.env` has your ID. Leave `database_name` as `ig-dashboard`. You can change `name` at the top, which sets your address.

6. Create the tables: run `npm run db:migrate:remote`. If it asks to apply migrations, type `y` and press Enter.
7. Store the token. Paste it and press Enter.
   ```bash
   npx wrangler secret put IG_ACCESS_TOKEN
   ```
8. Run `npm run deploy`. Say yes if wrangler offers to create the Worker. If it asks you to pick a workers.dev subdomain, choose any name.

You should see the deploy print your address, `https://<name>.<your-subdomain>.workers.dev`, where `<name>` is `inkling` unless you changed it. Copy this address; you need it in section 6. Opening it shows no data yet. That's expected until section 6 is done.

If the deploy says the database cannot be found, see [Database cannot be found](TROUBLESHOOTING.md#database-cannot-be-found-or-you-do-not-have-access).

## 6. Lock it down with Cloudflare Access

Access is a login gate in front of your data. Until you finish this step, the app refuses API requests on purpose.

1. In the Cloudflare dashboard, select **Zero Trust** > **Access** > **Applications** > **Add an application** > **Self-hosted**. Pick a team name if asked (free plan).
2. Enter your workers.dev hostname (the address from section 5, without `https://`) and add two paths to the same application: `/api/*` and `/signin`.
3. Add a policy: action **Allow**, rule **Emails** equal to your own email (for example `you@example.com`), and nothing else.
4. Select **Access** > **Applications** > your app > **Overview**, and copy the **Audience (AUD) tag**.
5. In Zero Trust, select **Settings** and copy your team domain, like `yourteam.cloudflareaccess.com`.
6. Store the tag. Paste it and press Enter.
   ```bash
   npx wrangler secret put CF_ACCESS_AUD
   ```
7. Store the team domain. Paste it and press Enter.
   ```bash
   npx wrangler secret put CF_ACCESS_TEAM_DOMAIN
   ```
8. Set `SITE_URL=` in `.env` to your workers.dev address (it gives link previews an image), then deploy again: run `npm run deploy`.
9. In the Worker's **Settings** > **Domains & Routes**, turn off **Preview URLs**, so there is no second, unprotected address.
10. Open your workers.dev address in a private window.

You should see "Sign in to see your posts". Select **Sign in**, enter the email code Access sends, and you land on your posts and the last capture time.

Your posts are only visible after you sign in.

If you see a 503 or 401 instead, see [503 access_not_configured](TROUBLESHOOTING.md#503-access_not_configured) or [401 unauthorized](TROUBLESHOOTING.md#401-unauthorized). To check from the terminal, see [Check Access from the terminal](REFERENCE.md#check-access-from-the-terminal).

## 7. Add it to your phone

1. On your iPhone, open your workers.dev address in **Safari**.
2. Select **Sign in** and log in through Access.
3. Select **Share** > **Add to Home Screen**.

You should see an Inkling icon that opens the dashboard full-screen.

If it later shows a blank or old screen, see [The phone shows a blank or old screen](TROUBLESHOOTING.md#the-phone-shows-a-blank-or-old-screen).

## Done

- [ ] Instagram is Professional and public.
- [ ] `npm run probe` shows `OK` lines.
- [ ] You can sign in and see your posts, and Inkling is on your Home Screen.
- [ ] Within a minute or two the home page shows the last capture (the deploy sets up the every-minute schedule).

## When your token stops working

Tokens expire or get revoked. The home page then says "Capture error" with a message about the token. There is no automatic refresh.

1. Generate a new token (step 10 in section 4), and check it with `npm run probe`.
2. Run `npx wrangler secret put IG_ACCESS_TOKEN` and paste the new token.

You should see the status go back to healthy within a minute or two.

## Other docs

- [TROUBLESHOOTING.md](TROUBLESHOOTING.md): if a step fails.
- [REFERENCE.md](REFERENCE.md): extras: testing the follower split, free-plan limits, all commands, developer notes, glossary (new words like Worker, D1 and token are explained in the glossary).

Neither is needed to get set up.
