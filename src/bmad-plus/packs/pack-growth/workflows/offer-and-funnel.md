---
name: offer-and-funnel
description: Diagnose value equation, pricing and packaging tiers, paywall triggers, and signup or onboarding friction with strict Go-Inside human gating.
---

# Offer, Pricing & Funnel Diagnosis (`offer-and-funnel`)

Read [growth-strategist.md](../growth-strategist.md) and [growth-contract.md](../shared/growth-contract.md). Load `.agents/growth-context.md` and `intake.yaml`.

## Procedure

1. **Surface Offer & Value Equation Analysis (`observed` + `reported`):**
   - Inspect target and user landing/pricing pages (`bmad-plus growth recon` + `audit-page`).
   - Deconstruct the offer across four levers:
     - **Target outcome clarity:** specific promise and ICP fit.
     - **Proof & perceived likelihood:** case studies, guarantees, trial terms, compliance badges.
     - **Time-to-value:** setup promise, self-serve vs sales-assisted delay.
     - **Friction & perceived effort:** required data migration, team buy-in, or contract lock-in.
2. **Pricing, Packaging & Paywall Architecture:**
   - Map tier axes (seats, usage, features, compliance/SSO gates), billing intervals (monthly vs annual anchor), free-tier/freemium boundaries, and upgrade/paywall triggers (`observed` on public pricing pages; historical shifts checked via `bmad-plus growth history`).
   - Identify packaging mismatches relative to `stage` (`pre-launch`, `early-revenue`, `scaling`) and sector norms (`../sectors/`).
3. **Funnel & Onboarding Friction Inspection:**
   - Inspect public signup/checkout entry steps (`form_fields_count`, credit-card-upfront vs reverse-trial, SSO options, sales-call gating).
   - **Go-Inside Human Gate:** If deeper inspection requires creating an account, starting a trial, or booking a demo:
     - Verify `go_inside_consent === "confirmed-real-identity"` in `intake.yaml`.
     - Use ONLY the user's real identity and `user_domain` email; respect the explicit spend cap; stop immediately if CAPTCHA, MFA, or payment verification appears so the human handles it directly.
   - Connect Tier 1 analytics (`ga4` / `plausible`) if available for `observed` funnel drop-offs; otherwise mark step conversion rates `unverified`.
4. **Cross-Pack Handoffs:**
   - Route pricing-page copy/guarantee rewrites to `pack-ghostwriter`.
   - Route pricing-table layout, checkout UX, and mobile onboarding screens to `pack-design`.
   - Route regulated pricing transparency, auto-renewal, or refund-policy checks (EU/FR consumer/B2B rules) to `pack-shield`.

## Delivery

- Value equation & pricing architecture breakdown (`observed` / `inferred` / `reported` / `unverified`)
- Prioritized offer & onboarding friction hypotheses with measurable validation tests.
