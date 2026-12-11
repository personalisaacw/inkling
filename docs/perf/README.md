# Performance measurement

Never run these against the live site. Only the local seeded demo.

## Run the demo

```
E2E_PORT=8799 npm run demo:ci      # builds, migrates, seeds, serves on http://localhost:8799
curl http://localhost:8799/api/health
```

(8787 and 8798 are commonly used by other sessions; pick a free port.)

## Measure

```
RUNS=5 node scripts/perf/measure.mjs http://localhost:8799 <label> --out docs/perf/<label>.json
node scripts/perf/screens.mjs http://localhost:8799 <outDir>     # screenshots
```

`RUNS` (default 5) is the number of repeats; every number is the median over the runs.

## Profiles

- **Phone** = 390x844, 3x DPR, 4x CPU slowdown, 20 Mbps / 60 ms RTT.
- **Desktop** = 1440x900, no throttling.
- Local seeded demo, Chromium. Median of 5 runs.

## Output keys

- `phone-cold`, `phone-warm`, `desktop-cold`, `desktop-warm`: Home load. Cold = empty cache, cache disabled. Warm = second open after one full load (service worker and HTTP cache warm). Fields:
  - `usable`: ms from navigation start until the first tracked post card is in the DOM.
  - `bytes`: encoded bytes transferred.
  - `fcp`, `lcp`: first and largest contentful paint, ms. LCP includes the deliberate staggered entrance, so it is later than `usable` by design.
  - `tbt`: total blocking time, ms (sum of long-task time over 50 ms).
  - `longest`: longest single long task, ms.
- `phone-interactions`, `desktop-interactions`: per moment `toPosts`, `openPost`, `toGrowth`, `toHome`, `toPosts2`, `openTrackedPostFromHome`, `scrollPosts`:
  - `ms`: click until the destination is ready (settle wait excluded; absent for scroll).
  - `frames`: animation frames counted during the moment.
  - `janky`: frames longer than 25 ms (a "frozen frame"; the target is zero on the phone profile).
  - `worst`: longest frame, ms.
  - `tbt`: blocking time during the moment, ms.
  - `loaf`: the three longest long-animation-frame entries (`duration`, and `sourceURL`, `sourceFunctionName`, `invoker` of the longest script in each), taken from the median-worst run.

## Caveats

- `ms` includes Playwright's click actionability checks (a roughly constant offset), and ends when a destination-only marker is present after the URL path changed (Posts list, Growth heading plus chart, Home tracking panel, post-page chart).
- `openTrackedPostFromHome` runs in a second browser context per run (fresh Home, idle 2 s).
- The `janky` and `worst` windows include the settle wait after the destination is ready.

## Files

- `before.json`: baseline at commit `babed07`.
- Before screenshots: `docs/superpowers/specs/assets/2026-12-11-perf/before/`.
- `before-recount.json`: the same baseline code re-measured with the fixed frame counter (use this for frozen-frame counts; `before.json` is kept as history).
- `after.json`: final numbers on this branch. Summary of both in `RESULTS.md`.
- `scripts/perf/growth-ready.mjs`: tap Home to Growth, ms to the page heading and to the chart canvas, plus any script or API requests after the tap.
