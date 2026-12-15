---
name: pack-growth
description: "Tsofe, Growth strategist. Use for evidence-tagged teardowns, live page audits, landscape gaps, offer/funnel CRO, GTM plans, council, and Launch Radar."
---

# Growth Intelligence & Strategy (`pack-growth`)

Read the [persona](growth-strategist.md) (**Tsofe / צופה**) and the [growth governance contract](shared/growth-contract.md) before running any teardown, audit, landscape study, or council.

Before asking onboarding questions, check whether `.agents/growth-context.md` exists in the project and reuse its declared domain, stage, markets, ICP, runnable channels, connected Tier 1/2 sources, and budget cap. Run or resume [intake.yaml](intake.yaml) via `bmad-plus-intake` whenever a brief is missing or stale.

## Command & Workflow Routing

| User request / cues | Workflow | Purpose |
|---|---|---|
| `/growth teardown <target>`, "reverse-engineer growth", "causal timeline", "analyse la croissance de" | [Teardown](workflows/teardown.md) | 7-stage causal growth teardown & chronological moves log via `bmad-plus growth recon\|history\|velocity\|report` |
| `/growth audit-page <url>`, "audit landing page", "verbosity & AI-slop", "audite cette page" | [Audit Page](workflows/audit-page.md) | Live verbosity, CTA/link density, proof & AI-slop audit via `bmad-plus growth audit-page` |
| `/growth landscape <domain>`, "competitor gaps", "review weaknesses", "paysage concurrentiel" | [Landscape](workflows/landscape.md) | 3-5 competitors, multi-month `>= 5` low-review weakness rule, and Wayback unfilled-gap check |
| `/growth offer <target>`, "pricing & packaging", "paywall", "onboarding friction", "offre et tunnel" | [Offer & Funnel](workflows/offer-and-funnel.md) | Value equation, pricing/packaging tiers, paywall triggers, and signup/onboarding friction diagnosis |
| `/growth gtm`, "GTM plan", "growth loops", "plan de lancement", "canaux d'acquisition" | [GTM Plan](workflows/gtm-plan.md) | Stage-filtered (`pre-launch` / `early-revenue` / `scaling`) channel plan and compounding growth loops |
| `/growth council`, "strategic council", "stress-test strategy", "conseil stratégique" | [Council](workflows/council.md) | 6 clean-room strategic archetypes + mandatory designated dissenter orchestrated via `bmad-plus-swarm` |
| `/growth watch <target>`, "monthly diff", "Launch Radar", "veille concurrentielle" | [Watch](workflows/watch.md) | Snapshot diff via `bmad-plus growth diff` + Launch Radar (`>= 2` correlated signals -> `pack-teach` loop) |

## Cross-Pack Handoffs

| Target Pack / Skill | Trigger & Payload Handed Over |
|---|---|
| `pack-seo` | Technical crawl, programmatic SEO clustering (`/seo reverse`, `/seo reverse-geo`, `/seo money-pages`, `/seo free-tool`, `/seo gap`) triggered from `teardown`, `audit-page`, or `gtm-plan` |
| `pack-ghostwriter` | Page copy failing AI-slop, verbosity, or clarity gates in `audit-page` -> rewrite/humanize via `ghostwriter-edit` / `ghostwriter-humanize` with protected claims |
| `pack-design` | Structural layout, visual hierarchy, accessibility, or responsive CRO issues found in `audit-page` or `offer-and-funnel` -> `design-review` / `redesign` |
| `pack-osint` | Public corporate registry, leadership, or company due-diligence enrichment requested beyond technical site recon (governed by Shadow's lawful-basis gate) |
| `pack-shield` | Regulated claims, GDPR/ePrivacy tracking pixels, AI Act disclosures, or financial/health claims flagged in `sectors/regulated-finance-health.md` or `audit-page` |
| `pack-teach` | Repeatable monitoring or competitor-check sequence confirmed in `watch` (Launch Radar `>= 2` correlated signals) -> compiled as a bounded `pack-teach` procedure |
| `bmad-plus-swarm` | Orchestrates the 6 archetypes + 1 dissenter in `council` with explicit simulation disclosure and structured JSON tally |
| `bmad-plus-challenge` | Stress-tests the final `gtm-plan` or `offer-and-funnel` recommendation before execution when dependencies or assumptions remain open |
| `pack-memory` | Records validated growth decisions, market lessons, and reusable competitive patterns in `.agents/memory/` via Zecher |

## Key Artifacts & Sector Playbooks

- **CLI engine**: `bmad-plus growth <recon|audit-page|history|velocity|diff|adapter-plan|report> ... --json`
- **Schemas** (`schemas/`): `growth-recon.schema.json`, `page-diagnose.schema.json`, `moves-log.schema.json`, `intel-adapter.schema.json`
- **Sector playbooks** (`sectors/`): `saas-plg.md`, `ecommerce-dtc.md`, `b2b-services.md`, `local-services.md`, `regulated-finance-health.md`, `marketplaces.md`, `education-media.md`
