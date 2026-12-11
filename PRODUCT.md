# Product: Inkling

## Register
Product UI (Operate mode): a private analytics tool, not a marketing surface.

## Users
One person: the account owner, an Instagram creator. Two situations:
1. **Phone (iPhone Safari / installed PWA), right after posting.** Glanceable. One question: "is this post taking off?" Needs minutes since posting, views, velocity, estimated non-follower share, and whether capture is healthy, in under three seconds.
2. **Laptop, later.** Deeper analysis: scan posts, open one for minute-by-minute charts (post detail, built separately).

Later, friends the owner sets up, who may not be data-savvy: every data screen must make sense without explanation.

## Purpose
Capture what happens in the first hour after each post (minute by minute) plus growth over time, on infrastructure that runs without the laptop. The dashboard is the read side of that.

## What it must do
- Home: live card for a post under 60 minutes old (otherwise the latest post), account overview (a slim followers tile that opens Growth, recent follower vs non-follower views), capture health.
- Posts list: scan every post, its reach, status and any capture gaps.
- Growth: how the follower count is trending, in plain words, and the posts that came before jumps.
- Be honest about data quality: estimates are labelled "Estimated", gaps are shown, errors say what failed.
- Demo mode (local only) with a "Simulate new post" action.

## Constraints
- Private. Never public. Behind Cloudflare Access.
- Installable PWA. App shell cached, API never cached.
- Light and dark via the system setting.

## Tone
Quiet, precise, data-dense. A well-made instrument, not a SaaS template. No celebration, no growth-hack energy.

## Anti-references
Generic SaaS dashboards with a row of identical stat cards, gradient text, emoji icons, centred hero blocks, Instagram's own pink-orange gradient (the accent is one flat Instagram magenta, never the gradient).

## Success
Open on a phone, know in three seconds whether the new post is outperforming, and trust the number.
