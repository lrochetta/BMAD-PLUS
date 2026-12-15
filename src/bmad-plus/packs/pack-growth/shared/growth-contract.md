# Growth Intelligence Governance Contract (`pack-growth`)

Every workflow, schema, and deliverable produced by `pack-growth` (**Tsofe**) MUST enforce these rules without exception.

---

## 1. Clean-Room & Evidence Integrity

- **Original BMAD+ implementation only:** Never copy external prose, frameworks, prompt templates, or promotional vendor recommendations.
- **Zero fabricated metrics:** Never invent or extrapolate traffic figures, ARR/MRR estimates, search volumes, keyword difficulties, backlink counts, or AI citation rates. When an underlying Tier 1 or Tier 2 metric is unavailable, record the field as `null` or omit numeric estimates and tag the claim `unverified`.

---

## 2. Epistemic Labeling

Every non-trivial claim, timeline move, metric, weakness, or recommendation MUST carry one exact provenance tag:

| Tag | Meaning & Required Backing |
|---|---|
| `observed` | Directly captured from live HTML, HTTP headers, DNS/CRT records, sitemap XML, Wayback CDX snapshots, connected Tier 1 owner accounts, or deterministic DOM/CSS/text checks (`bmad-plus growth recon\|audit-page\|history\|velocity\|diff`). |
| `inferred` | Derived logically from indirect `observed` signals—must explicitly state the inference chain and limits (e.g., a retargeting pixel in `<head>` proves tracking capability, NOT active ad spend; a sitemap publishing spike shows content velocity, NOT search rankings). |
| `reported` | Stated by the target company, team interviews, pricing copy, changelogs, podcasts, or unverified self-published case studies. |
| `unverified` | Requires an unconnected Tier 1/Tier 2 adapter, blocked endpoint, or behind-auth inspection. Never upgrade `unverified` or `inferred` to `observed` without direct capture. |

---

## 3. Tiered Data Model, `$5` Budget Cap & Pre-Call Quote Rule

- **Tier 0 (`$0` native, always run first):** Local `pack-seo` crawl/parse + `bmad-plus growth recon|audit-page|history|velocity|diff` (SSRF-safe HTTP fetch, DNS/MX/TXT/SPF/DMARC, CRT subdomain enumeration, sitemap monthly velocity, Wayback CDX history, MarTech fingerprinting, CTA/link/word-count density, and `ghostwriter-audit` AI-slop checks).
- **Tier 1 (Credential-gated owner properties):** Google Search Console (`gsc`), Google Analytics 4 (`ga4`), `plausible`, `bing` — read-only access to the user's explicitly authenticated properties.
- **Tier 2 (Pluggable competitive & AI-visibility MCP/API adapters, budget-capped):**
  - Allowed adapter IDs: `openseo`, `dataforseo`, `ahrefs`, `semrush`, `ai-visibility`.
  - **Default hard cap:** `budgetCapUsd = 5.0` per run (configurable via intake or `--budget-cap`).
  - **Mandatory pre-call quote rule:** Before invoking ANY Tier 2 request, run `bmad-plus growth adapter-plan` (or equivalent planner) to output the exact planned call count, endpoints, and estimated USD/credit cost.
  - **Hard refusal above cap:** If `estimatedCostUsd > budgetCapUsd`, refuse execution unless `--approve-budget` or explicit recorded human approval is provided.

---

## 4. Go-Inside Human Gate

Inspecting behind an authentication wall (signing up for a competitor free trial, booking a live sales demo, or entering a paid tier) is **disabled by default** and governed strictly:

1. **Explicit human confirmation:** The user must explicitly approve the Go-Inside action and its exact scope in `intake.yaml` (`confirmed-real-identity`) or in-session confirmation.
2. **Real identity & user domain only:** Use ONLY the user's real name and company/user domain email (`user_domain`). Never generate fake names, disposable emails, or misleading personas.
3. **Explicit spend cap:** Never enter payment instruments or incur charges without an explicit human-approved spend ceiling.
4. **No gate/CAPTCHA bypass:** Never automate, solve, or bypass CAPTCHAs, MFA/OTP, phone verification, or anti-bot gates. Stop and let the human operator complete authentication directly.

---

## 5. Multi-Month `>= 5` Review Weakness Threshold & Wayback Verification

In competitive landscape analysis (`workflows/landscape.md`):

- **Threshold rule:** A product, support, onboarding, or pricing complaint only qualifies as a structural **competitor weakness** if supported by **`>= 5` independent low-star reviews spanning multiple distinct months** (with dates and source links cited). Fewer than 5 reviews or single-day spikes MUST be logged as `anecdotal` / `inferred`, not structural gaps.
- **Unfilled-gap check:** Before recommending that the user build or position around an identified gap, verify via Wayback CDX (`bmad-plus growth history`) and current pricing/changelog pages whether the competitor has already shipped a fix or abandoned the segment.

---

## 6. Shared Project Context (`.agents/growth-context.md`)

Before asking intake questions, `pack-growth` checks `.agents/growth-context.md` (shared with `pack-seo`, `pack-ghostwriter`, `pack-design`, `pack-osint`, and `pack-shield`) for:

- `domain`, `product_name`, `category`, `stage` (`pre-launch | early-revenue | scaling`)
- `markets` (e.g., `[fr-FR, en-US]`), `icp`, `runnable_channels`
- `connected_sources` (`tier1`, `tier2`), `budget_cap_usd`, `excluded_plays`

Keep `.agents/growth-context.md` synchronized when intake answers update project-wide parameters (with user confirmation).

---

## 7. Cross-Pack Handoff Rules

- **`pack-seo`:** Route technical SEO crawls, schema audits, programmatic URL clustering, GEO liftability, money pages, free-tool SEO wedges, and keyword gaps (`/seo reverse*`, `/seo money-pages`, `/seo free-tool`, `/seo gap`).
- **`pack-ghostwriter`:** Hand off copy failing AI-slop, readability, or verbosity thresholds (`page-diagnose`) with exact spans and protected factual claims intact.
- **`pack-design`:** Hand off layout, visual hierarchy, mobile fold, pricing-table UX, and accessibility findings (`design-review` / `redesign`)—never invent ad-hoc CSS/UI systems inside `pack-growth`.
- **`pack-osint`:** Route corporate entity, executive background, or public registry investigations to Shadow (subject to Shadow's lawful-basis gate).
- **`pack-shield`:** Route GDPR/ePrivacy consent-banner findings, EU AI Act transparency obligations, and regulated finance/health/legal claim checks to Shield.
- **`pack-teach`:** Hand off repeatable monitoring routines confirmed by Launch Radar (`>= 2` correlated signal categories in `watch.md`) for deterministic procedure compilation.
- **`bmad-plus-swarm` & `bmad-plus-challenge`:** Run the 7-lens strategic `council` via `bmad-plus-swarm` (with simulation disclosure first, never impersonating living people) and stress-test major GTM/offer shifts via `bmad-plus-challenge`.
- **`pack-memory`:** Persist validated strategic decisions, competitor move timelines, and sector lessons via Zecher.
