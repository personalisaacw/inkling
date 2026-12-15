# Visual references: Views over time, pace, gaps

These are the owner-approved references for `../../2026-12-09-views-over-time-pace-gaps-design.md`. Build to match them.

- All screenshots: 390×844, dark mode, made-up data, taken from `demo-v3.html`.
- To open the demo, open `demo-v3.html` from this folder in a browser. It loads ECharts from the repo's `node_modules`, so `npm install` must have run.
- Use the "Demo options" panel to switch between gap states and data scenarios.
- **Where the demo and the design disagree, the design wins.** Known differences are listed at the end.

| File | Shows |
|---|---|
| `01-post-page-overview.png` | The whole post page, Overview tab: tabs, stats with % deltas, Views over time, What's driving it |
| `02-chart-all-1h-idle.png` | All view, 1h, idle readout: views at age + "× your usual" pill + drag hint, legend under the chart |
| `03-chart-all-1h-drag.png` | All view while dragging: age · clock time, exact views, ~split, usual; guide line + knobs |
| `04-chart-all-15m.png` / `-6h` / `-12h` / `-48h` | Line density per window (Instagram-like: about 15–24 real points, straight segments, 3px, round joins) |
| `05-chart-split-1h-idle.png` | Follower vs Non-follower view, idle: "% of views from non-followers"; 6h/12h/48h disabled |
| `06-chart-split-1h-drag.png` | Follower vs Non-follower view while dragging; periwinkle follower line |
| `07-gap-live-with-hint.png` | Gap happening now: line ends with a dot, striped "No data yet" band, one-time hint with Got it |
| `08-gap-live-hint-dismissed.png` | The same after Got it (the hint never returns for this account) |
| `09-gap-past.png` | Gap has passed: band stays, dotted bridge joins the captures either side |
| `10-gap-past-drag-inside.png` | Dragging inside a past gap: "No captures here" readout |
| `11-info-sheet-chart.png` | (i) sheet for the chart: definitions + "Show as table" |
| `12-info-sheet-driving.png` | (i) sheet for What's driving it |
| `13-chart-all-slower-than-usual.png` | Below-usual case: neutral ↓ pill |
| `14-audience-coming-soon.png` | Audience tab placeholder with follower progress |

## Where the demo differs from the design (follow the design)

- **Gap edges.** The gap readout and bridge use the downsampled step edges (21–27 min). The design spans the **real** captures either side (22–27): §5.1, Resampling.
- **Follower knob colour.** While dragging, the follower line's knob renders dark. It should be `--series-follower`.
- **Usual line.** The demo applies light smoothing to "Your usual". The design draws it with straight segments (§5.4).
- **Projected split stretches** are not in the demo. The design draws them dashed, and the readout adds "Projected from the h:mm PM update" (§9.1).
- **Home chart** is not in the demo. It's the All view from `02`/`03` without the chips or the time switch, with the window picked automatically (§5.8).
- **Light mode** is not in the demo. Use the light tokens, with follower `#6D83D9` (§4.6).
- **The bottom nav bar** in the demo is a stand-in and was hidden for these screenshots. Keep the app's existing nav.
- **Pace in "What's driving it".** The demo computes pace at the end of the data. The design's edge cases are in §5.3.
- **The demo options panel** (dashed orange box) is demo-only.
