# Needs live testing

Some features can't be checked on the owner's account because Instagram only returns certain data in certain conditions. They are built against fixtures and Meta's documented examples, and they are designed to fail quietly. This file lists what still needs checking on a real account that meets the condition, and how to check it.

**Any feature that adds such a path adds an entry here** (and links it from its spec). When an item has been checked, mark it ✅ with the date, the account size and what was seen. Don't delete it.

---

## Accounts with 100 or more followers

Instagram returns `follows_and_unfollows`, `follower_count` and `online_followers` only for Business or Creator accounts with at least 100 followers. The owner's account had about 58 followers on 2026-12-11, so none of the items below have been seen working.

### Growth tab: rebuilt follower history (spec `docs/superpowers/specs/2026-12-11-growth-tab-design.md`, sections 6.2 and 11)

Status: ⬜ not checked

What to check, on a newly connected account with 100+ followers:

1. **The probe.** Run `npm run probe`. The `follows_and_unfollows` line should be `OK` and show breakdown values `FOLLOWER` and `NON_FOLLOWER`.
   - Also check a zero-activity day: a day with no follows and no unfollows should parse as 0 and 0 (Meta omits zero-value breakdown entries), and must not stop the rebuild.
   - If it fails or shows no breakdown, note the exact response here. The parser in the rebuild job assumes the shape in the spec, and the fixture may need replacing with a real one.
2. **The job runs and finishes.** Within about 10 ticks of connecting, check the account's rebuild state:

   `npx wrangler d1 execute <db> --remote --command "SELECT follower_rebuild FROM account"`

   It should go from `running:<date>` to `done`, not `unavailable`.
3. **The rebuilt rows exist and are plausible.** Check them with:

   `SELECT COUNT(*), MIN(hour), MAX(hour) FROM follower_hour WHERE source='rebuilt'`

   This should cover up to 90 days before the first recorded hour. Then compare a few rebuilt day totals against Instagram's own Followers chart in the app. They should be within a few followers, because "close, not exact" is the promise.
4. **The joint between rebuilt and recorded is smooth.** On the Growth page (Month or 3 months), the dashed rebuilt line should meet the solid recorded line without a step. A step larger than a few followers means the follows/unfollows mapping is reversed or off by a day (Pacific day boundaries).
5. **Copy and states.**
   - The legend "Dashed: rebuilt from Instagram's daily counts" appears.
   - The More sheet shows the "Rebuilt days" paragraph with the right start date.
   - The comparison chip is available straight away rather than "Learning…".
6. **The failure path.** Where the metric is refused (`unsupported_metric` or `permission`), the state becomes `unavailable`. An account below 100 followers is skipped: the rebuild leaves its state untouched and tries again later. Nothing on the page breaks, and no capture is paused.

### Swipe navigation (spec `docs/superpowers/specs/2026-12-12-swipe-navigation-design.md`)

Status: ⬜ not checked

Check these on an iPhone, installed to the Home Screen:

1. **Low Power Mode settle.** With Low Power Mode on, swipe between tabs and back from a post. The settle should look as smooth as with it off. If it stutters, set `SETTLE_ENGINE` to `'waapi'` in `shellController.ts` (tab slides only; `docs/perf/swipe-results.md`) and compare.
2. **Status-bar tap.** Tap the status bar on each tab: it scrolls that tab to the top.
3. **Edge back.** In the standalone app, an edge swipe goes back through the app's own animation, not Safari's. In Safari itself, check that the two do not fight.
4. **Hitch meter.** Open `?swipe-meter=1` and swipe around. Hitch ms/s should stay near 0.
5. **Long press.** A long press on blank page space opens the style gallery with no text-selection loupe or callout (relies on a `selectstart` `preventDefault`, verified in Chromium only).
6. **Glass during a back-swipe.** With the glass surface style, the page looks the same during a back-swipe as before it (reveal-clip approach; the glass backdrop is not hidden).
7. **Hold feedback.** The instant press feedback feels right and does not make a swipe or a scroll start feel heavy.
8. **Fast first swipe to Growth.** It may briefly show the skeleton. Decide whether that is acceptable.

### Ideas not built yet (record here if they get built)
- Showing follows and unfollows separately (Growth tab, Later list).
- `online_followers` ("when your followers are online").
