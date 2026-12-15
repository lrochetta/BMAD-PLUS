---
name: landscape
description: Competitive landscape analysis across 3 to 5 competitors enforcing the multi-month >= 5 low-review weakness rule and Wayback unfilled-gap verification.
---

# Competitive Landscape & Gap Verification (`landscape`)

Read [growth-strategist.md](../growth-strategist.md) and [growth-contract.md](../shared/growth-contract.md). Load `.agents/growth-context.md` and `intake.yaml`.

## Rules Enforced

- Compare **3 to 5** direct or adjacent competitors (`competitor_domains`).
- **Multi-month `>= 5` review weakness rule:** A complaint only qualifies as a structural competitor weakness when backed by **`>= 5` independent low-star reviews spanning multiple distinct months** (citing dates and public review sources). Fewer than 5 reviews or single-day clusters stay tagged `anecdotal` / `inferred`.
- **Wayback unfilled-gap check:** Verify historical positioning and shipped changelogs before labeling a gap actionable.

## Procedure

1. **Tier 0 Competitive Matrix (`$0`):**
   - Run `bmad-plus growth recon <domain> --json` for the user's domain and each of the 3-5 competitors.
   - Compare ICP positioning (`h1`, `meta_description`), pricing anchors, acquisition stack (`ads_pixels`, `analytics`, `crm_chat`), and content velocity (`bmad-plus growth velocity`).
2. **Evidence-Bounded Review Weakness Mining:**
   - Collect public customer review themes from supplied or verifiable review sources.
   - Group complaints by root cause (onboarding, reliability, support SLA, pricing/lock-in, missing integration).
   - Filter strictly by the `>= 5` multi-month threshold: record review count, month span, and source references (`reported` by reviewers, `observed` on public review pages).
3. **Wayback & Changelog Unfilled-Gap Verification:**
   - For each candidate weakness or positioning gap, run `bmad-plus growth history <competitor> --json` and inspect current pricing/product/changelog pages.
   - Classify each gap as:
     - `unfilled` (persisted across snapshots with no shipped remediation)
     - `partially-addressed` (mitigated for higher tiers or newer plans)
     - `closed` (competitor already shipped the fix)
4. **Tier 2 & SEO Gap Handoff (Optional, Budget-Capped):**
   - If keyword/AI-visibility comparison is requested and Tier 2 adapters are authorized, run `bmad-plus growth adapter-plan` first and stay within `budget_cap_usd` (default `$5.00`).
   - Hand off keyword and content gap clustering to `pack-seo` (`/seo gap <user_domain> <competitors...>`).

## Delivery

- 3-5 competitor Tier 0 comparison matrix (`observed` vs `reported` vs `unverified`)
- Validated structural weakness register (only `>= 5` multi-month items promoted; anecdotal items separated)
- Wayback-verified unfilled gap opportunities tailored to `user_domain` and `stage`.
