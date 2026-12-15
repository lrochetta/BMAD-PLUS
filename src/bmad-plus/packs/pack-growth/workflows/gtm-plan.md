---
name: gtm-plan
description: Build a stage-filtered go-to-market plan and compounding growth loops calibrated to team capacity, sector constraints, and verified evidence.
---

# Stage-Filtered GTM Plan & Growth Loops (`gtm-plan`)

Read [growth-strategist.md](../growth-strategist.md) and [growth-contract.md](../shared/growth-contract.md). Load `.agents/growth-context.md` and `intake.yaml`, plus the relevant playbook in `../sectors/`.

## Stage Filtering Rules

Never prescribe enterprise or multi-channel scaling plays to an early team:
- **`pre-launch`:** Focus on ICP validation, founder-led outreach, waitlist/design-partner offer, core landing-page clarity, and 1 high-intent wedge (never broad paid acquisition or multi-market SEO sprawl).
- **`early-revenue`:** Focus on repeatable conversion on 1-2 `runnable_channels`, onboarding activation, customer proof capture, high-intent money pages / free-tool wedge, and fast feedback loops.
- **`scaling`:** Focus on compounding programmatic/editorial SEO + GEO, multi-loop retention/referral mechanics, segmented paid acquisition (only with validated LTV:CAC from Tier 1/internal data), and expansion packaging.

## Procedure

1. **Synthesize Verified Inputs:**
   - Pull prior `teardown`, `audit-page`, `landscape`, and `offer-and-funnel` artifacts if present; verify every referenced metric carries its provenance tag (`observed`, `inferred`, `reported`, `unverified`).
   - Respect `team_capacity`, `markets`, `excluded_plays`, and `budget_cap_usd`.
2. **Select 1-2 Primary Channels & Design Compounding Growth Loops:**
   - Map each selected loop (`input -> action -> compounding output -> reinvestment`):
     - Search/GEO loop (`pack-seo` `/seo money-pages`, `/seo free-tool`, `/seo reverse-geo`)
     - Engineering-as-marketing / interactive utility loop
     - Product-led sharing / team-invite loop
     - Outbound / partner / community proof loop
3. **Define Sequenced Execution & Measurement Plan:**
   - Break work into 30/60/90-day milestones with explicit Tier 1 KPIs (`gsc`, `ga4`, `plausible`, `bing`) and kill/pivot criteria.
4. **Stress-Test & Cross-Pack Handoffs:**
   - Invoke `bmad-plus-challenge` when core GTM dependencies (pricing model, channel CAC, or positioning) remain `unverified` or high-risk.
   - Route search/GEO execution to `pack-seo`, landing/email assets to `pack-ghostwriter` + `pack-design`, and regulated campaign checks to `pack-shield`.
   - Record strategic commitments in `.agents/memory/decisions.md` via `pack-memory` (Zecher).

## Delivery

- Stage-filtered GTM plan & growth loop specification
- 30/60/90-day action backlog bound to `team_capacity` and explicit Tier 1 success metrics.
