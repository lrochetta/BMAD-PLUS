---
name: audit-page
description: Live URL or HTML page audit for verbosity, CTA/link density, strong proofs, and AI-slop clichés, with wired handoffs to Ghostwriter, Atelier, and SEO.
---

# Live Page CRO & Copy Audit (`audit-page`)

Read [growth-strategist.md](../growth-strategist.md) and [growth-contract.md](../shared/growth-contract.md). Load `.agents/growth-context.md` and confirm the target URL and conversion goal from `intake.yaml`.

## Procedure

1. **Deterministic Tier 0 Extraction (`$0`):**
   - Run `bmad-plus growth audit-page <url_or_html> --json` (validates against `schemas/page-diagnose.schema.json`).
   - Collect exact `observed` measurements:
     - **Verbosity:** word count, sentence count, average sentence length, and bloated sections.
     - **Density:** total CTA count, above-the-fold CTA presence, primary CTA labels, outbound/nav link count, and form field count.
     - **AI-Slop & Cliché Scan:** deterministic `ghostwriter-audit` findings + landing-page generic phrasing matches with exact excerpts.
     - **Strong Proofs:** named customers, quantified outcomes, verifiable third-party badges vs missing proof categories.
2. **Conversion & Clarity Diagnosis:**
   - Pair `observed` DOM/text findings with `inferred` conversion friction hypotheses (e.g., competing primary CTAs above the fold, vague hero promise without target ICP, or unsubstantiated superlatives).
   - If the user's own page is audited and Tier 1 (`ga4` / `plausible` / `gsc`) is connected, incorporate `observed` bounce/CTR/conversion baselines; otherwise mark traffic and conversion metrics `unverified`.
3. **Verdict & Cross-Pack Handoff Routing:**
   - Assign `verdict`: `pass`, `needs-copy-edit`, `needs-design-rework`, or `needs-full-overhaul`.
   - Trigger explicit handoffs in `handoffs`:
     - **`pack-ghostwriter` (`ghostwriter-edit` / `ghostwriter-humanize`):** when `ai_slop.finding_count > 0` or verbosity exceeds clarity thresholds. Pass flagged excerpts, protected factual claims, and target reader action.
     - **`pack-design` (`design-review` / `redesign`):** when above-the-fold hierarchy, CTA density, form UX, or mobile layout blocks conversion. Pass `page-diagnose` metrics and URL snapshot.
     - **`pack-seo` (`/seo content` / `/seo technical`):** when title/meta/H1 structure, schema markup, or GEO liftability gaps appear.
     - **`pack-shield`:** when tracking pixels lack CMP consent or financial/health/AI claims lack mandatory disclosures.

## Delivery

- Validated `page-diagnose.schema.json` JSON output
- Prioritized CRO fix list (P0 blockers -> P1 friction -> P2 polish), tagged `observed` / `inferred` / `unverified`
- Explicit handoff payload(s) for `pack-ghostwriter`, `pack-design`, `pack-seo`, and/or `pack-shield`.
